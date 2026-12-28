import sys
import tempfile
import types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from server.instrument_fingering import (
    apply_instrument_fingering,
    assign_flute_fingering,
    assign_guitar_fingering,
    assign_violin_fingering,
    flute_fingering,
    guitar_note_position,
    guitar_open_midis,
    violin_note_position,
)
from server.instruments import (
    detect_instrument,
    note_in_range,
    playback_sound_for,
    predict_settings_for,
    resolve_instrument,
    transcription_settings,
)
from server.config import NOTE_REVIEW_THRESHOLD
from server.main import activation_word, parse_musicxml, transcribe_audio


def _line(pitches, *, start=0.0, step=0.5, duration=0.45):
    return [
        {"start": start + index * step, "end": start + index * step + duration, "pitch": pitch}
        for index, pitch in enumerate(pitches)
    ]


def _chords(pitches, *, start=0.0, step=1.0, duration=0.9):
    events = []
    for index, chord in enumerate(pitches):
        for pitch in chord:
            events.append({"start": start + index * step, "end": start + index * step + duration, "pitch": pitch})
    return events


def _score_note(pitch, **extra):
    return {"pitch": pitch, "measure": 1, "beat": 0, "duration": 1, "hand": "L", "finger": 4, **extra}


GUITAR_XML = b"""<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Guitar study</work-title></work>
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>480</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><type>quarter</type><staff>1</staff>
        <notations><technical><fingering>3</fingering></technical></notations></note>
      <note><pitch><step>D</step><alter>-1</alter><octave>3</octave></pitch><duration>480</duration><type>quarter</type><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>
"""


class InstrumentDetectionTests(unittest.TestCase):
    def test_empty_events_have_zero_confidence(self):
        result = detect_instrument([])
        self.assertEqual(result["confidence"], 0.0)
        self.assertEqual(result["instrument"], "Piano")
        self.assertFalse(result["isMix"])

    def test_piano_chords_are_guessed_as_piano(self):
        events = _chords([(36, 48, 55, 60, 64), (38, 50, 57, 62, 65), (41, 53, 60, 65, 69)], step=1.2, duration=1.1)
        result = detect_instrument(events)
        self.assertEqual(result["instrument"], "Piano")
        self.assertGreaterEqual(result["confidence"], 0.5)
        self.assertIn("Likely instrument", result["label"])

    def test_guitar_chords_are_guessed_as_guitar(self):
        events = _chords([(40, 47, 52, 56, 59, 64), (45, 52, 57, 61, 64, 69), (50, 57, 62, 66, 69, 74)], step=1.2, duration=1.1)
        result = detect_instrument(events)
        self.assertEqual(result["instrument"], "Guitar")
        self.assertFalse(result["isMix"])
        self.assertGreaterEqual(result["confidence"], 0.5)

    def test_violin_solo_uses_register_and_sustain(self):
        events = _line([67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86], step=0.6, duration=0.58)
        result = detect_instrument(events)
        self.assertEqual(result["instrument"], "Violin")
        self.assertGreaterEqual(result["confidence"], 0.5)

    def test_flute_solo_is_detected_in_the_high_register(self):
        events = _line([72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 89, 91], step=0.5, duration=0.45)
        result = detect_instrument(events)
        self.assertEqual(result["instrument"], "Flute")
        self.assertGreaterEqual(result["confidence"], 0.5)

    def test_full_mix_names_the_lead_instrument(self):
        backing = []
        for index in range(12):
            backing.extend([
                {"start": index * 0.5, "end": index * 0.5 + 0.5, "pitch": 40 + (index % 3) * 2},
                {"start": index * 0.5, "end": index * 0.5 + 0.5, "pitch": 47 + (index % 4)},
                {"start": index * 0.5, "end": index * 0.5 + 0.5, "pitch": 52 + (index % 5) * 2},
                {"start": index * 0.5, "end": index * 0.5 + 0.5, "pitch": 57 + (index % 4)},
            ])
        melody = _line([74, 76, 78, 79, 81, 83, 86, 88, 86, 83, 81, 79], step=0.5, duration=0.48)
        result = detect_instrument(backing + melody)
        self.assertTrue(result["isMix"])
        self.assertEqual(result["leadInstrument"], "Flute")
        self.assertEqual(result["instrument"], "Flute")
        self.assertGreaterEqual(result["confidence"], 0.5)

    def test_auto_resolution_uses_lead_and_explicit_instrument_wins(self):
        detection = {"instrument": "Flute", "leadInstrument": "Violin", "confidence": 0.8}
        self.assertEqual(resolve_instrument("Auto", detection), "Violin")
        self.assertEqual(resolve_instrument("", detection), "Violin")
        self.assertEqual(resolve_instrument("Piano", detection), "Piano")
        self.assertEqual(resolve_instrument("Other", detection), "Other")
        self.assertEqual(resolve_instrument("Auto", None), "Piano")
        self.assertEqual(playback_sound_for("Violin"), "Violin")
        self.assertEqual(playback_sound_for("Other"), "Piano")


class InstrumentFingeringTests(unittest.TestCase):
    def test_guitar_positions_respect_range_tuning_and_capo(self):
        c4 = guitar_note_position(60)
        self.assertEqual((c4["string"], c4["fret"]), (2, 1))
        self.assertEqual(guitar_open_midis("drop-d")[0], 38)
        self.assertEqual(guitar_open_midis("standard", 2)[0], 42)
        capo_c4 = guitar_note_position(60, capo=2)
        self.assertEqual((capo_c4["string"], capo_c4["fret"]), (3, 3))
        self.assertIsNone(guitar_note_position(20))
        self.assertIsNone(guitar_note_position(110))

    def test_guitar_top_note_e6_is_played_at_fret_24(self):
        e6 = guitar_note_position(88)
        self.assertEqual((e6["string"], e6["fret"]), (1, 24))
        self.assertIsNone(guitar_note_position(88, max_fret=19))

    def test_guitar_clears_piano_fingers_and_sets_strings(self):
        notes = [_score_note("C4"), _score_note("D2"), _score_note("E2", string="2", fret=1, position=3)]
        updated = assign_guitar_fingering(notes)
        self.assertEqual((updated[0]["string"], updated[0]["fret"]), ("2", 1))
        self.assertEqual(updated[0]["finger"], 1)
        self.assertIn("guitar string", updated[0]["fingeringReason"])
        self.assertNotEqual(updated[0]["fingeringReason"], "piano")
        self.assertEqual(updated[1]["instrumentFingering"], "Outside the guitar range")
        self.assertEqual(updated[2]["position"], None)
        self.assertEqual((updated[2]["string"], updated[2]["fret"], updated[2]["finger"]), ("6", 0, 0))
        self.assertEqual(notes[0]["finger"], 4, "input notes must not be changed")

    def test_violin_positions_and_open_strings(self):
        g3 = violin_note_position(55)
        self.assertEqual((g3["string"], g3["finger"], g3["position"]), ("G", 0, 1))
        a4 = violin_note_position(69)
        self.assertEqual((a4["string"], a4["finger"]), ("A", 0))
        b4 = violin_note_position(71)
        self.assertEqual((b4["string"], b4["finger"]), ("A", 1))
        self.assertIsNone(violin_note_position(54))
        notes = assign_violin_fingering([_score_note("G3"), _score_note("E5"), _score_note("A0")])
        self.assertEqual(notes[0]["finger"], 0)
        self.assertIn("G string", notes[0]["instrumentFingering"])
        self.assertEqual(notes[0]["fret"], None)
        self.assertEqual(notes[2]["instrumentFingering"], "Outside the violin range")

    def test_flute_key_chart_covers_range_and_specials(self):
        c4 = flute_fingering(60)
        self.assertIn("C", c4["keys"])
        self.assertIn("L1", c4["keys"])
        d5 = flute_fingering(74)
        self.assertNotIn("L1", d5["keys"])
        self.assertIn("T", d5["keys"])
        self.assertIsNone(flute_fingering(59))
        self.assertIsNone(flute_fingering(97))
        # High-register fingerings differ from the low octave shape.
        self.assertEqual(flute_fingering(96)["keys"], ["L1", "L2", "L3", "G#", "R1"])
        self.assertNotIn("T", flute_fingering(96)["keys"])
        self.assertNotIn("Eb", flute_fingering(96)["keys"])
        self.assertEqual(flute_fingering(91)["keys"], ["L1", "L2", "L3", "Eb"])
        self.assertEqual(flute_fingering(94)["keys"], ["T", "R1"])
        self.assertEqual(flute_fingering(95)["keys"], ["T", "L1", "L3"])
        self.assertEqual(flute_fingering(89)["keys"], ["T", "L1", "L3", "R1", "Eb"])
        self.assertEqual(flute_fingering(90)["keys"], ["T", "L1", "L3", "R3", "Eb"])
        notes = assign_flute_fingering([_score_note("C4"), _score_note("C8"), _score_note("bad")])
        self.assertEqual(notes[0]["finger"], "")
        self.assertEqual(notes[0]["string"], "")
        self.assertIn("L1", notes[0]["fluteFingering"])
        self.assertEqual(notes[1]["instrumentFingering"], "Outside the flute range")
        self.assertEqual(notes[2]["fluteFingering"], [])

    def test_other_and_clear_remove_all_piano_data(self):
        notes = [_score_note("C4", fluteFingering=["L1"], string="2", fret=3, position=1)]
        cleared = apply_instrument_fingering(notes, "Other")
        self.assertEqual(cleared[0]["finger"], "")
        self.assertEqual(cleared[0]["fingeringReason"], "")
        self.assertEqual(cleared[0]["string"], "")
        self.assertIsNone(cleared[0]["fret"])
        self.assertIsNone(cleared[0]["position"])
        self.assertEqual(cleared[0]["fluteFingering"], [])
        unchanged = apply_instrument_fingering(notes, "Piano")
        self.assertEqual(unchanged[0]["finger"], 4)


class MusicXmlInstrumentTests(unittest.TestCase):
    def test_guitar_musicxml_uses_guitar_fingering_not_piano_numbers(self):
        score = parse_musicxml(GUITAR_XML, "fallback")
        self.assertEqual(score["instrument"], "Guitar")
        self.assertEqual(score["playbackSound"], "Guitar")
        notes = score["notes"]
        self.assertEqual([note["pitch"] for note in notes], ["C4", "Db3"])
        self.assertEqual((notes[0]["string"], notes[0]["fret"]), ("2", 1))
        self.assertTrue(all(note["hand"] == "R" and note["staffNumber"] == "1" for note in notes))
        self.assertTrue(all(note["fingeringReason"].startswith("guitar") for note in notes))
        self.assertNotIn("piano", " ".join(note.get("fingeringReason", "") for note in notes))

    def test_piano_musicxml_keeps_piano_fingering(self):
        score = parse_musicxml(GUITAR_XML.replace(b"<part-name>Guitar</part-name>", b"<part-name>Piano</part-name>"), "fallback")
        self.assertEqual(score["instrument"], "Piano")
        self.assertEqual(score["notes"][1]["hand"], "L")
        self.assertTrue(all(note.get("string", "") == "" for note in score["notes"]))

    def test_guitar_transpose_reads_written_pitch_as_sounding_pitch(self):
        xml = b"""<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>480</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>
      </attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>480</duration><type>quarter</type></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>480</duration><type>quarter</type></note>
    </measure>
  </part>
</score-partwise>
"""
        score = parse_musicxml(xml, "fallback")
        notes = score["notes"]
        self.assertEqual(score["instrument"], "Guitar")
        self.assertEqual([note["pitch"] for note in notes], ["C3", "E4"])
        self.assertEqual([(note["string"], note["fret"]) for note in notes], [("5", 3), ("1", 0)])

    def test_musicxml_ensemble_gives_each_part_its_own_instrument(self):
        def part(identifier, measures):
            return f'<part id="{identifier}"><measure number="1">{measures}</measure></part>'

        def note(step, octave, duration=480):
            return f'<note><pitch><step>{step}</step><octave>{octave}</octave></pitch><duration>{duration}</duration><type>quarter</type></note>'

        xml = (
            '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list>'
            '<score-part id="P1"><part-name>Violin I</part-name></score-part>'
            '<score-part id="P2"><part-name>Piano</part-name></score-part>'
            '<score-part id="P3"><part-name>Voice</part-name></score-part>'
            '</part-list>'
            + part("P1", '<attributes><divisions>480</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' + note("C", 6))
            + part("P2", '<attributes><divisions>480</divisions></attributes>' + note("C", 4) + '<note><pitch><step>D</step><alter>-1</alter><octave>3</octave></pitch><duration>480</duration><type>quarter</type><staff>2</staff></note>' + note("G", 4, 960))
            + part("P3", '<attributes><divisions>480</divisions></attributes>' + note("E", 4))
            + '</score-partwise>'
        ).encode("utf-8")
        score = parse_musicxml(xml, "fallback")
        self.assertEqual(score["instrument"], "Violin")
        self.assertEqual(
            [(part["id"], part["instrument"], part["sound"]) for part in score["parts"]],
            [("P1", "Violin", "Violin"), ("P2", "Piano", "Piano"), ("P3", "Other", "Piano")],
        )
        by_part = {}
        for note in score["notes"]:
            by_part.setdefault(note["part"], []).append(note)
        violin = by_part["P1"][0]
        self.assertEqual(violin["pitch"], "C6")
        self.assertEqual(violin["hand"], "R")
        self.assertEqual(violin["string"], "E")
        self.assertEqual(violin["finger"], 4)
        self.assertEqual(violin["position"], 1)
        self.assertIn("1st position", violin["instrumentFingering"])
        piano = by_part["P2"]
        self.assertEqual({note["hand"] for note in piano}, {"L", "R"})
        self.assertTrue(all(note["finger"] for note in piano))
        self.assertTrue(all(note.get("string", "") == "" and note.get("fret") is None for note in piano))
        other = by_part["P3"][0]
        self.assertEqual(other["hand"], "R")
        self.assertEqual(other["finger"], "")
        self.assertEqual(other.get("instrumentFingering", ""), "")
        self.assertEqual(other["fluteFingering"], [])


class AutoTranscriptionTests(unittest.TestCase):
    def test_auto_transcription_uses_detected_instrument_for_sound_and_fingering(self):
        events = []
        for index, pitch in enumerate([67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86]):
            events.append((index * 0.5, index * 0.5 + 0.48, pitch, 0.8, []))
        model_output = {
            "note": __import__("numpy").zeros((4, 88), dtype=float),
        }

        basic_pitch = types.ModuleType("basic_pitch")
        basic_pitch.ICASSP_2022_MODEL_PATH = "fake-model"
        inference = types.ModuleType("basic_pitch.inference")
        inference.Model = object
        inference.predict = lambda *args, **kwargs: (model_output, None, events)
        modules = {"basic_pitch": basic_pitch, "basic_pitch.inference": inference}
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "violin.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            with patch.dict(sys.modules, modules), patch(
                "server.main._cached_basic_pitch_model", return_value=object()
            ), patch("server.main.subprocess.run", return_value=probe):
                score, _confidence = transcribe_audio(source, "Violin test", tempo=120, meter="4/4", instrument="Auto")

        self.assertEqual(score["instrument"], "Violin")
        self.assertEqual(score["playbackSound"], "Violin")
        self.assertEqual(score["instrumentDetection"]["instrument"], "Violin")
        self.assertEqual(score["parts"], [{"id": "P1", "name": "Violin"}])
        self.assertTrue(score["notes"])
        for note in score["notes"]:
            self.assertEqual(note["hand"], "R")
            self.assertEqual(note["staffNumber"], "1")
            self.assertEqual(note["fret"], None)
            self.assertTrue(note["string"] in {"G", "D", "A", "E"} or note["instrumentFingering"] == "Outside the violin range")


def _basic_pitch_modules(events, captured=None, activation=None):
    if activation is None:
        note_activation = __import__("numpy").zeros((4, 88), dtype=float)
    else:
        note_activation = __import__("numpy").full((200, 88), float(activation))
    model_output = {"note": note_activation}
    basic_pitch = types.ModuleType("basic_pitch")
    basic_pitch.ICASSP_2022_MODEL_PATH = "fake-model"
    inference = types.ModuleType("basic_pitch.inference")
    inference.Model = object

    def fake_predict(*args, **kwargs):
        if captured is not None:
            captured.update(kwargs)
        return model_output, None, events

    inference.predict = fake_predict
    return {"basic_pitch": basic_pitch, "basic_pitch.inference": inference}


class InstrumentTranscriptionSettingsTests(unittest.TestCase):
    def test_settings_table_has_one_row_per_instrument_with_its_range(self):
        self.assertEqual(
            (transcription_settings("Piano")["minMidi"], transcription_settings("Piano")["maxMidi"]),
            (21, 108),
        )
        self.assertEqual(
            (transcription_settings("Guitar")["minMidi"], transcription_settings("Guitar")["maxMidi"]),
            (40, 88),
        )
        self.assertEqual(
            (transcription_settings("Violin")["minMidi"], transcription_settings("Violin")["maxMidi"]),
            (55, 103),
        )
        self.assertEqual(
            (transcription_settings("Flute")["minMidi"], transcription_settings("Flute")["maxMidi"]),
            (60, 96),
        )
        self.assertEqual(
            (transcription_settings("Other")["minMidi"], transcription_settings("Other")["maxMidi"]),
            (0, 127),
        )
        piano = transcription_settings("Piano")
        for name in ("Piano", "Guitar", "Violin", "Flute", "Other"):
            settings = transcription_settings(name)
            self.assertEqual(settings["onsetThreshold"], piano["onsetThreshold"])
            self.assertEqual(settings["frameThreshold"], piano["frameThreshold"])
            self.assertEqual(settings["minimumNoteLength"], piano["minimumNoteLength"])
            self.assertEqual(settings["rangeLabel"], transcription_settings(name)["rangeLabel"])
        self.assertNotEqual(transcription_settings("Flute")["rangeLabel"], transcription_settings("Piano")["rangeLabel"])

    def test_note_in_range_uses_instrument_bounds(self):
        self.assertFalse(note_in_range("Flute", 43))
        self.assertFalse(note_in_range("Flute", 59))
        self.assertTrue(note_in_range("Flute", 60))
        self.assertTrue(note_in_range("Flute", 96))
        self.assertFalse(note_in_range("Flute", 97))
        self.assertFalse(note_in_range("Guitar", 39))
        self.assertTrue(note_in_range("Guitar", 40))
        self.assertTrue(note_in_range("Guitar", 88))
        self.assertFalse(note_in_range("Guitar", 89))
        self.assertTrue(note_in_range("Other", 12))
        self.assertTrue(note_in_range("Other", 127))

    def test_predict_settings_fall_back_to_piano_when_instrument_is_auto(self):
        piano = transcription_settings("Piano")
        self.assertEqual(predict_settings_for("Auto"), piano)
        self.assertEqual(predict_settings_for(""), piano)
        self.assertEqual(predict_settings_for("auto-detect"), piano)
        self.assertEqual(predict_settings_for("Flute"), transcription_settings("Flute"))
        self.assertEqual(predict_settings_for("violin"), transcription_settings("Violin"))
        self.assertEqual(predict_settings_for("Other"), transcription_settings("Other"))

    def test_transcribe_audio_passes_the_instrument_settings_to_predict(self):
        events = [(0.0, 0.5, 72, 0.8, [])]
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "take.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            for instrument in ("Piano", "Guitar", "Violin", "Flute", "Other", "Auto"):
                captured = {}
                with patch.dict(sys.modules, _basic_pitch_modules(events, captured)), patch(
                    "server.main._cached_basic_pitch_model", return_value=object()
                ), patch("server.main.subprocess.run", return_value=probe):
                    transcribe_audio(source, "Take", tempo=120, meter="4/4", instrument=instrument)
                settings = predict_settings_for(instrument)
                self.assertEqual(captured["onset_threshold"], settings["onsetThreshold"])
                self.assertEqual(captured["frame_threshold"], settings["frameThreshold"])
                self.assertEqual(captured["minimum_note_length"], settings["minimumNoteLength"])

    def test_flute_transcription_drops_notes_below_c4_and_above_c7(self):
        events = [
            (0.0, 0.5, 43, 0.8, []),
            (0.0, 0.5, 72, 0.8, []),
            (0.5, 1.0, 76, 0.8, []),
            (1.0, 1.5, 97, 0.8, []),
            (1.5, 2.0, 96, 0.8, []),
        ]
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "flute.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            with patch.dict(sys.modules, _basic_pitch_modules(events)), patch(
                "server.main._cached_basic_pitch_model", return_value=object()
            ), patch("server.main.subprocess.run", return_value=probe):
                score, _confidence = transcribe_audio(source, "Flute test", tempo=120, meter="4/4", instrument="Flute")
        pitches = {note["pitch"] for note in score["notes"]}
        self.assertEqual(score["instrument"], "Flute")
        self.assertEqual(pitches, {"C5", "E5", "C7"})
        self.assertNotIn("G2", pitches)
        self.assertNotIn("C#7", pitches)

    def test_guitar_and_other_keep_their_own_ranges(self):
        events = [
            (0.0, 0.5, 39, 0.8, []),
            (0.0, 0.5, 40, 0.8, []),
            (0.5, 1.0, 88, 0.8, []),
            (1.0, 1.5, 89, 0.8, []),
        ]
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "guitar.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            with patch.dict(sys.modules, _basic_pitch_modules(events)), patch(
                "server.main._cached_basic_pitch_model", return_value=object()
            ), patch("server.main.subprocess.run", return_value=probe):
                guitar_score, _confidence = transcribe_audio(source, "Guitar test", tempo=120, meter="4/4", instrument="Guitar")
                other_score, _confidence = transcribe_audio(source, "Other test", tempo=120, meter="4/4", instrument="Other")
        self.assertEqual({note["pitch"] for note in guitar_score["notes"]}, {"E2", "E6"})
        self.assertEqual({note["pitch"] for note in other_score["notes"]}, {"D#2", "E2", "E6", "F6"})

    def test_auto_transcription_falls_back_to_other_when_the_guess_holds_no_note(self):
        events = [(0.0, 0.5, 43, 0.8, []), (0.5, 1.0, 48, 0.8, [])]
        detection = {"instrument": "Flute", "leadInstrument": "Flute", "confidence": 0.8, "isMix": False}
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "low.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            with patch.dict(sys.modules, _basic_pitch_modules(events)), patch(
                "server.main._cached_basic_pitch_model", return_value=object()
            ), patch("server.main.detect_instrument", return_value=detection), patch(
                "server.main.subprocess.run", return_value=probe
            ):
                score, _confidence = transcribe_audio(source, "Low auto", tempo=120, meter="4/4", instrument="Auto")
        self.assertEqual(score["instrument"], "Other")
        self.assertEqual(score["playbackSound"], "Piano")
        self.assertEqual({note["pitch"] for note in score["notes"]}, {"G2", "C3"})
        self.assertTrue(any("Auto-detect first guessed Flute" in flag for flag in score["reviewFlags"]))

    def test_tempo_estimate_uses_only_in_range_events(self):
        events = [
            (0.0, 0.2, 30, 0.8, []),
            (1.0, 1.5, 72, 0.8, []),
            (1.5, 2.0, 76, 0.8, []),
            (2.0, 2.5, 79, 0.8, []),
        ]
        captured = []

        def fake_tempo(event_dicts):
            captured.append(list(event_dicts))
            return (96, 0.9)

        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "flute-tempo.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            with patch.dict(sys.modules, _basic_pitch_modules(events)), patch(
                "server.main._cached_basic_pitch_model", return_value=object()
            ), patch("server.main.subprocess.run", return_value=probe), patch(
                "server.main.estimate_tempo", side_effect=fake_tempo
            ):
                transcribe_audio(source, "Flute tempo", tempo=None, meter="4/4", instrument="Flute")
        self.assertEqual(len(captured), 1)
        self.assertEqual([entry["start"] for entry in captured[0]], [1.0, 1.5, 2.0])

    def test_flute_transcription_explains_when_every_note_is_out_of_range(self):
        events = [(0.0, 0.5, 43, 0.8, []), (0.5, 1.0, 48, 0.8, [])]
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "low.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            with patch.dict(sys.modules, _basic_pitch_modules(events)), patch(
                "server.main._cached_basic_pitch_model", return_value=object()
            ), patch("server.main.subprocess.run", return_value=probe):
                with self.assertRaises(ValueError) as caught:
                    transcribe_audio(source, "Low test", tempo=120, meter="4/4", instrument="Flute")
        self.assertIn("No notes were detected inside the Flute range (C4 to C7).", str(caught.exception))
        self.assertIn("Choose Auto or Other", str(caught.exception))


class NoteReviewFlagTests(unittest.TestCase):
    def test_activation_word_boundaries(self):
        self.assertEqual(activation_word(0.8), "High")
        self.assertEqual(activation_word(0.75), "High")
        self.assertEqual(activation_word(0.6), "Medium")
        self.assertEqual(activation_word(0.5), "Medium")
        self.assertEqual(activation_word(0.49), "Check this")
        self.assertEqual(activation_word(0.1), "Check this")
        self.assertEqual(activation_word(None), "")

    def test_review_threshold_is_one_setting(self):
        self.assertEqual(NOTE_REVIEW_THRESHOLD, 0.45)

    def test_transcribe_audio_flags_low_activation_with_a_reason_and_sets_plain_word(self):
        events = [(0.0, 0.5, 72, 0.8, [])]
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "take.wav"
            source.write_bytes(b"wav")
            probe = SimpleNamespace(returncode=1, stdout="", stderr="")
            for activation, word, flagged in ((0.8, "High", False), (0.6, "Medium", False), (0.3, "Check this", True), (0.45, "Check this", False)):
                with patch.dict(sys.modules, _basic_pitch_modules(events, activation=activation)), patch(
                    "server.main._cached_basic_pitch_model", return_value=object()
                ), patch("server.main.subprocess.run", return_value=probe):
                    score, confidence = transcribe_audio(source, "Take", tempo=120, meter="4/4", instrument="Piano")
                self.assertEqual(confidence["word"], word)
                self.assertEqual(confidence["reviewThreshold"], NOTE_REVIEW_THRESHOLD)
                self.assertEqual(confidence["calibrated"], False)
                self.assertNotIn("calibrated probability of correctness", confidence["description"])
                self.assertIn("not a calibrated probability", confidence["description"])
                self.assertEqual(score["notes"][0]["reviewReasons"], ["Low activation"] if flagged else [])
                self.assertEqual(any("Some note activations are low" in flag for flag in score["reviewFlags"]), flagged)


if __name__ == "__main__":
    unittest.main()
