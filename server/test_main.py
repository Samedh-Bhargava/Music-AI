import asyncio
import io
import json
import tempfile
import zipfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import numpy as np
from fastapi.testclient import TestClient

from server.main import (
    _activation_for_note,
    _extract_musicxml,
    _midi_pitch,
    _validate_score_signature,
    app,
    extract_video_audio,
    parse_musicxml,
    recognize_score,
)
from server.music_fidelity import estimate_key, estimate_meter, estimate_tempo, quantize_note, spell_midi_pitch


MUSICXML = b"""<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Test score</work-title></work>
  <identification><creator type="composer">Test composer</creator></identification>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>480</divisions>
        <key><fifths>2</fifths><mode>major</mode></key>
        <time><beats>3</beats><beat-type>4</beat-type></time>
      </attributes>
      <direction><direction-type><dynamics><p/></dynamics></direction-type></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><type>quarter</type><staff>1</staff></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>480</duration><type>quarter</type><staff>1</staff></note>
      <note><pitch><step>D</step><alter>-1</alter><octave>3</octave></pitch><duration>960</duration><staff>2</staff><notations><technical><fingering>2</fingering></technical></notations></note>
    </measure>
  </part>
</score-partwise>
"""


class MusicXmlTests(unittest.TestCase):
    def test_reads_notes_metadata_chords_and_staff(self):
        score = parse_musicxml(MUSICXML, "fallback")

        self.assertEqual(score["title"], "Test score")
        self.assertEqual(score["composer"], "Test composer")
        self.assertEqual(score["instrument"], "Piano")
        self.assertEqual(score["key"], "D major")
        self.assertEqual(score["meter"], "3/4")
        self.assertEqual([note["pitch"] for note in score["notes"]], ["C4", "E4", "Db3"])
        self.assertEqual([note["beat"] for note in score["notes"]], [0, 0, 1])
        self.assertEqual(score["notes"][0]["dynamic"], "p")
        self.assertEqual(score["notes"][2]["hand"], "L")
        self.assertEqual(score["notes"][2]["finger"], "2")

    def test_reads_compressed_musicxml_container(self):
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr(
                "META-INF/container.xml",
                '<container><rootfiles><rootfile full-path="scores/main.musicxml"/></rootfiles></container>',
            )
            archive.writestr("scores/main.musicxml", MUSICXML)

        self.assertEqual(_extract_musicxml(output.getvalue()), MUSICXML)
        self.assertEqual(parse_musicxml(output.getvalue(), "fallback")["title"], "Test score")

    def test_rejects_non_score_xml(self):
        with self.assertRaisesRegex(ValueError, "partwise"):
            parse_musicxml(b"<not-a-score />", "test")

    def test_removes_repeated_audiveris_noteheads_when_requested(self):
        chord_note = (
            b"<note><chord/><pitch><step>E</step><octave>4</octave></pitch>"
            b"<duration>480</duration><type>quarter</type><staff>1</staff></note>"
        )
        xml = MUSICXML.replace(chord_note, chord_note + chord_note, 1)

        preserved = parse_musicxml(xml, "fallback")
        deduped = parse_musicxml(xml, "fallback", dedupe_omr_notes=True)

        self.assertEqual(len(preserved["notes"]), 4)
        self.assertEqual([note["pitch"] for note in deduped["notes"]], ["C4", "E4", "Db3"])
        self.assertTrue(any("repeated noteheads" in flag for flag in deduped["reviewFlags"]))

    def test_clips_omr_overflows_and_drops_overfull_single_note_voice(self):
        xml = b"""<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>F</step><octave>5</octave></pitch><duration>6</duration><voice>1</voice><staff>1</staff></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>18</duration></backup>
      <forward><duration>14</duration><voice>2</voice></forward>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>8</duration><voice>2</voice><staff>1</staff><type>half</type></note>
    </measure>
  </part>
</score-partwise>
"""
        score = parse_musicxml(xml, "fallback", dedupe_omr_notes=True)

        self.assertEqual(len(score["notes"]), 4)
        self.assertEqual(score["notes"][-1]["pitch"], "D5")
        self.assertEqual(score["notes"][-1]["duration"], 0.5)
        self.assertTrue(all(note["voice"] == "1" for note in score["notes"]))
        self.assertTrue(any("adjusted to fit" in flag for flag in score["reviewFlags"]))

    def test_removes_a_spurious_omr_dot_from_a_beamed_pair(self):
        xml = b"""<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>8</duration><voice>1</voice><staff>1</staff><type>half</type></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff><type>eighth</type></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>3</duration><voice>1</voice><staff>1</staff><type>eighth</type><dot/></note>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><staff>1</staff><type>quarter</type></note>
    </measure>
  </part>
</score-partwise>
"""
        score = parse_musicxml(xml, "fallback", dedupe_omr_notes=True)

        self.assertEqual(
            [(note["pitch"], note["beat"], note["duration"]) for note in score["notes"]],
            [("A4", 0, 2.0), ("A4", 2, 0.5), ("G4", 2.5, 0.5), ("F4", 3, 1.0)],
        )
        self.assertTrue(any("adjusted to fit" in flag for flag in score["reviewFlags"]))

    def test_keeps_a_single_secondary_voice_that_fits_the_measure(self):
        xml = b"""<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><staff>1</staff></note>
      <backup><duration>16</duration></backup>
      <forward><duration>8</duration><voice>2</voice></forward>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>8</duration><voice>2</voice><staff>1</staff><type>half</type></note>
    </measure>
  </part>
</score-partwise>
"""
        score = parse_musicxml(xml, "fallback", dedupe_omr_notes=True)

        self.assertEqual(len(score["notes"]), 2)
        self.assertEqual([note["voice"] for note in score["notes"]], ["1", "2"])
        self.assertNotIn("reviewFlags", score)

    def test_converts_musicxml_pitches(self):
        self.assertEqual(_midi_pitch("C", 0, "4"), ("C4", 60))
        self.assertEqual(_midi_pitch("D", -1, "3"), ("Db3", 49))
        self.assertIsNone(_midi_pitch("E", 0.5, "4"))

    def test_preserves_scores_larger_than_the_previous_note_limit(self):
        extra_chord_notes = (
            b"<note><chord/><pitch><step>G</step><octave>4</octave></pitch>"
            b"<duration>480</duration><type>quarter</type></note>"
        ) * 5000
        score = parse_musicxml(MUSICXML.replace(b"</measure>", extra_chord_notes + b"</measure>"), "fallback")

        self.assertEqual(len(score["notes"]), 5003)

    def test_preserves_exported_empty_trailing_measures(self):
        xml = MUSICXML.replace(
            b"</measure>",
            b"</measure><measure number=\"30\"><rest/><duration>960</duration></measure>",
            1,
        )

        score = parse_musicxml(xml, "fallback")

        self.assertEqual(score["measureCount"], 30)

    def test_preserves_custom_time_signatures(self):
        xml = MUSICXML.replace(
            b"<beats>3</beats><beat-type>4</beat-type>",
            b"<beats>17</beats><beat-type>16</beat-type>",
        )

        score = parse_musicxml(xml, "fallback")

        self.assertEqual(score["meter"], "17/16")

    def test_reads_notes_and_late_measures_from_every_instrument_part(self):
        xml = MUSICXML.replace(
            b"</part>",
            b"<measure number=\"13\"><attributes><divisions>960</divisions></attributes>"
            b"<note><pitch><step>G</step><octave>5</octave></pitch><duration>480</duration></note></measure></part>"
            b"<part id=\"P2\"><measure number=\"14\"><attributes><divisions>240</divisions></attributes>"
            b"<note><pitch><step>A</step><octave>4</octave></pitch><duration>120</duration></note></measure></part>",
            1,
        )

        score = parse_musicxml(xml, "fallback")

        self.assertEqual(score["measureCount"], 14)
        self.assertIn(("G5", 13, 0.5), [(note["pitch"], note["measure"], note["duration"]) for note in score["notes"]])
        self.assertIn(("A4", 14, 0.5), [(note["pitch"], note["measure"], note["duration"]) for note in score["notes"]])

    def test_preserves_tuplets_voices_ties_ornaments_and_timing_maps(self):
        xml = MUSICXML.replace(
            b"<note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><type>quarter</type><staff>1</staff></note>",
            b"<note><pitch><step>C</step><octave>4</octave></pitch><duration>320</duration><type>eighth</type>"
            b"<voice>3</voice><staff>1</staff><time-modification><actual-notes>3</actual-notes>"
            b"<normal-notes>2</normal-notes></time-modification><notations><tied type=\"start\"/>"
            b"<ornaments><trill-mark/></ornaments></notations></note>",
        )

        score = parse_musicxml(xml, "fallback")

        note = score["notes"][0]
        self.assertEqual(score["schemaVersion"], 2)
        self.assertEqual((note["part"], note["voice"], note["staffNumber"]), ("P1", "3", "1"))
        self.assertEqual(note["tuplet"], "3:2")
        self.assertEqual(note["ornament"], "trill")
        self.assertEqual(note["ties"], ["start"])
        self.assertTrue(note["tie"])
        self.assertEqual(score["keys"][0]["key"], "D major")
        self.assertEqual(score["meters"][0]["meter"], "3/4")
        self.assertEqual(score["parts"][0]["name"], "Piano")


class MusicFidelityTests(unittest.TestCase):
    def test_quantizer_preserves_triplet_positions_and_duration(self):
        start, duration, tuplet = quantize_note(1 / 3, 2 / 3)

        self.assertAlmostEqual(start, 1 / 3, places=5)
        self.assertAlmostEqual(duration, 1 / 3, places=5)
        self.assertEqual(tuplet, "3:2")

    def test_quantizer_keeps_binary_subdivisions_unmarked(self):
        start, duration, tuplet = quantize_note(0.375, 0.5)

        self.assertEqual((start, duration, tuplet), (0.5, 0.125, None))

    def test_quantizer_does_not_move_end_of_bar_event_into_previous_measure(self):
        start, _duration, _tuplet = quantize_note(3.9375, 4.1875)

        self.assertEqual(start, 4.0)

    def test_key_estimation_and_spelling_follow_flat_key(self):
        events = [
            {"pitch": pitch, "start": index, "end": index + 1}
            for index, pitch in enumerate((60, 62, 64, 65, 67, 69, 71, 72, 67, 64, 60))
        ]

        key, confidence = estimate_key(events)

        self.assertEqual(key, "C major")
        self.assertGreater(confidence, 0)
        self.assertEqual(spell_midi_pitch(70, "Bb major"), "Bb4")
        self.assertEqual(spell_midi_pitch(68, "F minor"), "Ab4")
        self.assertEqual(spell_midi_pitch(66, "F# major"), "F#4")
        self.assertEqual(spell_midi_pitch(59, "Cb major"), "Cb4")

    def test_tempo_estimation_from_onsets(self):
        # Regular onsets every 0.5 seconds = 120 BPM
        events = [
            {"start": i * 0.5, "end": i * 0.5 + 0.25, "strength": 1.0}
            for i in range(16)
        ]
        tempo, confidence = estimate_tempo(events)

        self.assertEqual(tempo, 120)
        self.assertGreater(confidence, 0)

    def test_meter_estimation_returns_valid_meter(self):
        # 4/4: strong-weak-medium-weak repeating
        events = []
        for bar in range(4):
            for beat, strength in enumerate([1.0, 0.4, 0.7, 0.4]):
                events.append(
                    {"start": bar * 2 + beat * 0.5, "end": bar * 2 + beat * 0.5 + 0.3, "strength": strength}
                )
        tempo, _ = estimate_tempo(events)
        meter, confidence = estimate_meter(events, tempo)

        self.assertIn(meter, {"2/4", "3/4", "4/4", "6/8"})
        self.assertGreater(confidence, 0)


class AudiverisTests(unittest.TestCase):
    def test_runs_full_transcription_and_parses_export(self):
        def finish_transcription(command, **_kwargs):
            output = Path(command[command.index("-output") + 1])
            (output / "recognized.musicxml").write_bytes(MUSICXML)
            return SimpleNamespace(returncode=0, stdout="", stderr="")

        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "score.png"
            source.touch()
            with patch("server.main._audiveris_command", return_value="audiveris"), patch(
                "server.main.preprocess_score_image", return_value=(source, ["low resolution"])
            ), patch(
                "server.main.subprocess.run", side_effect=finish_transcription
            ) as run:
                score = recognize_score(source, "fallback")

        command = run.call_args.args[0]
        self.assertIn("-transcribe", command)
        self.assertEqual(score["title"], "Test score")
        self.assertEqual(score["reviewFlags"], ["low resolution"])

    def test_records_preprocess_profile_and_adds_a_review_note(self):
        def finish_transcription(command, **_kwargs):
            output = Path(command[command.index("-output") + 1])
            (output / "recognized.musicxml").write_bytes(MUSICXML)
            return SimpleNamespace(returncode=0, stdout="", stderr="")

        def fake_preprocess(source, _workdir, details=None):
            if details is not None:
                details.update({"profile": "photo", "skewAngle": -2.5, "deskewed": True})
            return source, []

        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "score.png"
            source.touch()
            with patch("server.main._audiveris_command", return_value="audiveris"), patch(
                "server.main.preprocess_score_image", side_effect=fake_preprocess
            ), patch("server.main.subprocess.run", side_effect=finish_transcription):
                score = recognize_score(source, "fallback")

        self.assertEqual(score["preprocessProfile"], "photo")
        self.assertIn("Photo preprocessing ran on this page: deskewed by 2.5 degrees", " ".join(score["reviewFlags"]))

    def test_includes_audiveris_log_when_no_musicxml_is_exported(self):
        def finish_without_export(command, **_kwargs):
            output = Path(command[command.index("-output") + 1])
            (output / "recognition.log").write_text(
                "\n".join((
                    "INFO Audiveris started",
                    "WARN Too few black pixels: 0.00% of whole image. This sheet is almost blank.",
                    "INFO Created scores: []",
                    "INFO Sheet source flagged as invalid.",
                    "INFO Could not export since transcription did not complete successfully.",
                )),
                encoding="utf-8",
            )
            return SimpleNamespace(returncode=0, stdout="", stderr="")

        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "score.png"
            source.touch()
            with patch("server.main._audiveris_command", return_value="audiveris"), patch(
                "server.main.preprocess_score_image", return_value=(source, [])
            ), patch(
                "server.main.subprocess.run", side_effect=finish_without_export
            ):
                with self.assertRaisesRegex(ValueError, "Could not export since transcription") as context:
                    recognize_score(source, "fallback")
        self.assertIn("Too few black pixels", str(context.exception))
        self.assertIn("Created scores: []", str(context.exception))


class UploadValidationTests(unittest.TestCase):
    def test_rejects_non_pdf_renamed_as_pdf(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "not-a-pdf.pdf"
            path.write_bytes(b"this is a prank image")
            with self.assertRaisesRegex(ValueError, "does not match"):
                _validate_score_signature(path, ".pdf")

    def test_extracts_audio_from_valid_video(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "performance.mp4"
            source.touch()
            probe = SimpleNamespace(
                returncode=0,
                stdout=json.dumps({
                    "format": {"duration": "30.0"},
                    "streams": [{"codec_type": "video"}, {"codec_type": "audio"}],
                }),
                stderr="",
            )

            def run_process(command, **_kwargs):
                if Path(command[0]).name.lower().startswith("ffprobe"):
                    return probe
                Path(command[-1]).write_bytes(b"wav audio")
                return SimpleNamespace(returncode=0, stdout="", stderr="")

            with patch("server.main.subprocess.run", side_effect=run_process) as run:
                audio = extract_video_audio(source)

            self.assertTrue(audio.is_file())
            self.assertEqual(audio.read_bytes(), b"wav audio")
            self.assertEqual(run.call_count, 2)

    def test_rejects_video_without_audio(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "silent.mp4"
            source.touch()
            probe = SimpleNamespace(
                returncode=0,
                stdout=json.dumps({"format": {"duration": "30.0"}, "streams": [{"codec_type": "video"}]}),
                stderr="",
            )
            with patch("server.main.subprocess.run", return_value=probe):
                with self.assertRaisesRegex(ValueError, "no audio track"):
                    extract_video_audio(source)


class VideoApiTests(unittest.TestCase):
    def test_video_upload_is_transcribed_and_marked_as_video_source(self):
        score = {
            "title": "Performance",
            "instrument": "Piano",
            "tempo": 120,
            "meter": "4/4",
            "key": "C major",
            "measureCount": 1,
            "notes": [{"pitch": "C4", "measure": 1, "beat": 0, "duration": 1, "hand": "R"}],
        }
        with patch("server.main.extract_video_audio", return_value=Path("extracted.wav")) as extract, patch(
            "server.main.transcribe_audio", return_value=(score, {"score": 0.9})
        ) as transcribe, patch("server.main.check_video_streams", return_value=1.0), patch(
            "server.main.check_content_signature"
        ):
            with TestClient(app) as client:
                response = client.post(
                    "/api/analyze/video",
                    files={"file": ("performance.mp4", b"video bytes", "video/mp4")},
                    data={"tempo": "120", "meter": "4/4", "instrument": "Piano"},
                )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["source"]["kind"], "video")
        extract.assert_called_once()
        transcribe.assert_called_once()

    def test_rejects_analysis_when_another_job_is_using_the_model(self):
        with patch("server.main._analysis_semaphore", asyncio.Semaphore(0)):
            with TestClient(app) as client:
                response = client.post(
                    "/api/analyze/audio",
                    files={"file": ("piece.wav", b"audio bytes", "audio/wav")},
                )

        self.assertEqual(response.status_code, 429)
        self.assertIn("another", response.json()["detail"].lower())


class YouTubeAuthorizationTests(unittest.TestCase):
    def test_youtube_download_requires_authorization_confirmation(self):
        with TestClient(app) as client:
            response = client.post(
                "/api/youtube/download",
                data={"url": "https://www.youtube.com/watch?v=dQw4w9WgXc", "authorized": "false"},
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("authorized", response.json()["detail"].lower())

    def test_youtube_transcription_requires_authorization_confirmation(self):
        with TestClient(app) as client:
            response = client.post(
                "/api/youtube/transcribe",
                data={"url": "https://www.youtube.com/watch?v=dQw4w9WgXc", "authorized": "false"},
            )

        self.assertEqual(response.status_code, 422)
        self.assertIn("authorized", response.json()["detail"].lower())


class ApiAuthenticationTests(unittest.TestCase):
    def test_analysis_catalog_requires_signed_in_user_when_enabled(self):
        with patch.dict("server.main.os.environ", {"SONORA_REQUIRE_AUTH": "true"}, clear=True):
            with TestClient(app) as client:
                response = client.get("/api/search", params={"q": "piano"})

        self.assertEqual(response.status_code, 401)

    def test_valid_supabase_session_can_use_protected_catalog(self):
        class SupabaseUserClient:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_args):
                return None

            async def get(self, _url, headers):
                self.headers = headers
                return SimpleNamespace(status_code=200)

        with patch.dict("server.main.os.environ", {"SONORA_REQUIRE_AUTH": "true"}, clear=True), patch(
            "server.main.httpx.AsyncClient", return_value=SupabaseUserClient()
        ), patch("server.main._search_musicbrainz", new_callable=AsyncMock, return_value=[]), patch(
            "server.main._search_archive", new_callable=AsyncMock, return_value=[]
        ):
            with TestClient(app) as client:
                response = client.get(
                    "/api/search",
                    params={"q": "piano"},
                    headers={"Authorization": "Bearer valid-session"},
                )

        self.assertEqual(response.status_code, 200)


class ActivationTests(unittest.TestCase):
    def test_scores_the_note_activation_in_its_pitch_and_time_window(self):
        activations = np.zeros((100, 88), dtype=np.float32)
        activations[40:50, 60 - 21] = 0.8
        score = _activation_for_note({"note": activations}, 60, 40 * 256 / 22050, 50 * 256 / 22050)
        self.assertEqual(score, 0.8)

    def test_activation_returns_none_for_out_of_range_pitch(self):
        self.assertIsNone(_activation_for_note({"note": np.zeros((10, 88))}, 110, 0, 0.1))


class NotationMetadataTests(unittest.TestCase):
    def test_musicxml_note_carries_articulations_and_fermata(self):
        musicxml = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>1</duration>
        <type>quarter</type>
        <articulations><staccato/></articulations>
        <notations><fermata>normal</fermata></notations>
      </note>
    </measure>
  </part>
</score-partwise>"""
        project = parse_musicxml(musicxml.encode("utf-8"), "Test")
        self.assertEqual(project["notes"][0]["articulations"], ["staccato"])
        self.assertTrue(project["notes"][0]["fermata"])
        self.assertIsNone(project["notes"][0]["velocity"])

    def test_musicxml_note_carries_pedal_and_tie(self):
        musicxml = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note>
        <pitch><step>E</step><octave>4</octave></pitch>
        <duration>1</duration>
        <type>quarter</type>
        <tie type="start"/>
        <notations><pedal type="sustain"/></notations>
      </note>
    </measure>
  </part>
</score-partwise>"""
        project = parse_musicxml(musicxml.encode("utf-8"), "Test")
        self.assertTrue(project["notes"][0]["tie"])
        self.assertEqual(project["notes"][0]["ties"], ["start"])
        self.assertEqual(project["notes"][0]["pedal"], "sustain")

    def test_notation_meta_parse_articulation(self):
        from server.notation_meta import parse_note_articulations
        from defusedxml import ElementTree as ET
        root = ET.fromstring("<note><staccato/><accent/><staccatissimo/></note>")
        self.assertEqual(set(parse_note_articulations(root)), {"staccato", "accent", "staccatissimo"})


if __name__ == "__main__":
    unittest.main()
