"""Unit tests for the evaluation harness (no heavy engines required)."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from eval.groundtruth import parse_musicxml_truth
from eval.run_eval import aggregate, score_musicxml_case
from eval.metrics import (
    match_score_events,
    match_time_events,
    ornament_recall,
    rhythm_accuracy_score,
    staff_preservation,
    start_alignment_ms,
    tuplet_recall,
)

CASES = Path(__file__).resolve().parent / "cases"


def _truth(name: str):
    return parse_musicxml_truth((CASES / f"{name}.musicxml").read_bytes())


class MetricsTests(unittest.TestCase):
    def test_perfect_prediction_scores_one(self):
        reference = [
            {"pitch": 60, "start": 0.0, "end": 0.5},
            {"pitch": 64, "start": 0.5, "end": 1.0},
        ]
        result = match_time_events(reference, list(reference), require_offset=True)
        self.assertEqual(result.f1, 1.0)

    def test_wrong_pitch_is_not_a_match(self):
        reference = [{"pitch": 60, "start": 0.0, "end": 0.5}]
        predicted = [{"pitch": 61, "start": 0.0, "end": 0.5}]
        result = match_time_events(reference, predicted)
        self.assertEqual(result.tp, 0)
        self.assertEqual(result.fp, 1)
        self.assertEqual(result.fn, 1)

    def test_late_onset_outside_window_is_not_a_match(self):
        reference = [{"pitch": 60, "start": 0.0, "end": 0.5}]
        predicted = [{"pitch": 60, "start": 0.2, "end": 0.7}]
        result = match_time_events(reference, predicted)
        self.assertEqual(result.tp, 0)

    def test_offset_matching_is_stricter(self):
        reference = [{"pitch": 60, "start": 0.0, "end": 0.5}]
        predicted = [{"pitch": 60, "start": 0.0, "end": 0.9}]
        self.assertEqual(match_time_events(reference, predicted, require_offset=False).tp, 1)
        self.assertEqual(match_time_events(reference, predicted, require_offset=True).tp, 0)

    def test_rhythm_score_counts_exact_measures(self):
        reference = [
            {"pitch": 60, "measure": 1, "beat": 0, "duration": 1},
            {"pitch": 62, "measure": 1, "beat": 1, "duration": 1},
            {"pitch": 64, "measure": 2, "beat": 0, "duration": 2},
        ]
        predicted = [
            {"pitch": 60, "measure": 1, "beat": 0, "duration": 1},
            {"pitch": 62, "measure": 1, "beat": 1, "duration": 1},
            {"pitch": 65, "measure": 2, "beat": 0, "duration": 2},
        ]
        score = rhythm_accuracy_score(reference, predicted)
        self.assertAlmostEqual(score["score"], 0.5)

    def test_tuplet_and_ornament_recall(self):
        reference = [
            {"pitch": 60, "measure": 1, "beat": 0, "duration": 0.3333, "tuplet": "3:2"},
            {"pitch": 62, "measure": 1, "beat": 1, "duration": 1, "ornament": "trill"},
        ]
        predicted = [{"pitch": 60, "measure": 1, "beat": 0, "duration": 0.3333, "tuplet": None}]
        tuplet = tuplet_recall(reference, predicted)
        self.assertEqual(tuplet["reference"], 1)
        self.assertEqual(tuplet["recall"], 0.0)
        ornament = ornament_recall(reference, predicted)
        self.assertEqual(ornament["recall"], 0.0)

    def test_start_alignment_reports_mean_and_max_error_in_milliseconds(self):
        reference = [
            {"pitch": 60, "start": 0.0, "end": 0.5},
            {"pitch": 64, "start": 0.5, "end": 1.0},
        ]
        predicted = [
            {"pitch": 60, "start": 0.01, "end": 0.5},
            {"pitch": 64, "start": 0.52, "end": 1.0},
        ]
        result = match_time_events(reference, predicted)
        alignment = start_alignment_ms(reference, predicted, result.matched_pairs)
        self.assertAlmostEqual(alignment["mean_ms"], 15.0, places=2)
        self.assertAlmostEqual(alignment["max_ms"], 20.0, places=2)
        self.assertEqual(start_alignment_ms(reference, predicted, []), {"mean_ms": None, "max_ms": None})

    def test_staff_preservation_uses_hand_fallback(self):
        reference = [{"pitch": 60, "measure": 1, "beat": 0, "duration": 1, "staff": "2"}]
        predicted = [{"pitch": 60, "measure": 1, "beat": 0, "duration": 1, "hand": "L"}]
        result = match_score_events(reference, predicted)
        self.assertEqual(staff_preservation(reference, predicted, result.matched_pairs), 1.0)


class GroundTruthTests(unittest.TestCase):
    def test_two_voice_case_has_both_voices(self):
        truth = _truth("two-voice")
        voices = {note["voice"] for note in truth["notes"]}
        self.assertEqual(voices, {"1", "2"})

    def test_ornament_case_marks_trill_and_graces(self):
        truth = _truth("ornaments")
        ornaments = [note["ornament"] for note in truth["notes"]]
        self.assertIn("trill", ornaments)
        self.assertIn("mordent", ornaments)
        self.assertIn("acciaccatura", ornaments)

    def test_triplet_case_marks_tuplets(self):
        truth = _truth("triplets")
        marked = [note for note in truth["notes"] if note["tuplet"]]
        self.assertEqual(len(marked), 6)

    def test_key_change_case_ends_in_flat_key(self):
        truth = _truth("key-change")
        self.assertEqual(truth["key"], "Bb major")


class ProductionImportTests(unittest.TestCase):
    def test_import_preserves_two_voice_identity(self):
        result = score_musicxml_case(
            {
                "name": "two-voice",
                "kind": "musicxml",
                "input": "two-voice.musicxml",
                "ground_truth": "two-voice.musicxml",
            },
            CASES,
        )

        self.assertEqual(result["voicePreservation"], 1.0)
        self.assertEqual(result["partsPreservation"], 1.0)
        self.assertEqual(result["scoreMatch"]["f1"], 1.0)


class AggregateTests(unittest.TestCase):
    def test_audio_key_match_excludes_non_audio_cases(self):
        result = aggregate([
            {"kind": "audio", "status": "ok", "keyMatch": True},
            {"kind": "audio", "status": "ok", "keyMatch": False},
            {"kind": "musicxml", "status": "ok", "keyMatch": True},
        ])

        self.assertEqual(result["meanAudioKeyMatch"], 0.5)

    def test_auto_timing_metrics_roll_up_from_audio_cases(self):
        result = aggregate([
            {
                "kind": "audio",
                "status": "ok",
                "meterMatch": True,
                "noteStartAlignment": {"mean_ms": 10.0, "max_ms": 20.0},
                "autoTiming": {
                    "tempoErrorBpm": 2.0,
                    "tempoWithin5Percent": True,
                    "meterMatch": True,
                    "firstBeatOffsetMs": 12.0,
                    "onset": {"f1": 0.9},
                    "offset": {"f1": 0.8},
                    "noteStartAlignment": {"mean_ms": 15.0, "max_ms": 30.0},
                    "rhythm": {"score": 0.5},
                },
            },
            {
                "kind": "audio",
                "status": "ok",
                "meterMatch": False,
                "noteStartAlignment": {"mean_ms": 30.0, "max_ms": 40.0},
                "autoTiming": {
                    "tempoErrorBpm": 6.0,
                    "tempoWithin5Percent": False,
                    "meterMatch": False,
                    "firstBeatOffsetMs": 24.0,
                    "onset": {"f1": 0.5},
                    "offset": {"f1": 0.4},
                    "noteStartAlignment": {"mean_ms": 25.0, "max_ms": 50.0},
                    "rhythm": {"score": 1.0},
                },
            },
        ])

        self.assertEqual(result["meanAutoTimingOnsetF1"], 0.7)
        self.assertEqual(result["meanAutoTimingOffsetF1"], 0.6)
        self.assertEqual(result["meanAutoTimingRhythmScore"], 0.75)
        self.assertEqual(result["meanTempoErrorBpm"], 4.0)
        self.assertEqual(result["tempoWithin5PercentRate"], 0.5)
        self.assertEqual(result["meterMatchRate"], 0.5)
        self.assertEqual(result["autoMeterMatchRate"], 0.5)
        self.assertEqual(result["meanNoteStartErrorMs"], 20.0)
        self.assertEqual(result["meanAutoNoteStartErrorMs"], 20.0)
        self.assertEqual(result["meanFirstBeatOffsetMs"], 18.0)


class SheetPageCaseTests(unittest.TestCase):
    def test_manifest_has_public_domain_sheet_cases_with_files(self):
        manifest = json.loads((CASES / "manifest.json").read_text(encoding="utf-8"))
        score_cases = {case["name"]: case for case in manifest["cases"] if case.get("kind") == "score"}
        for name in ("ode-to-joy", "ode-to-joy-photo", "ode-to-joy-dim", "ode-to-joy-lowres", "twinkle-star", "twinkle-star-photo"):
            self.assertIn(name, score_cases)
            case = score_cases[name]
            self.assertIn("public-domain", case["categories"])
            self.assertTrue((CASES / case["input"]).is_file(), case["input"])
            self.assertTrue((CASES / case["ground_truth"]).is_file(), case["ground_truth"])
        for name in ("ode-to-joy", "twinkle-star"):
            self.assertEqual(len(_truth(name)["notes"]) > 20, True)

    def test_clean_page_name_strips_variants(self):
        from eval.generate_page import clean_page_name
        self.assertEqual(clean_page_name("ode-to-joy.png"), "ode-to-joy.png")
        self.assertEqual(clean_page_name("ode-to-joy-photo.png"), "ode-to-joy.png")
        self.assertEqual(clean_page_name("ode-to-joy-dim.png"), "ode-to-joy.png")
        self.assertEqual(clean_page_name("ode-to-joy-lowres.png"), "ode-to-joy.png")


class PageRendererTests(unittest.TestCase):
    def test_line_notes_move_to_a_natural_space_and_accidentals_follow_spelling(self):
        from eval.generate_page import SMUFL_FLAT, SMUFL_SHARP, _accidental_glyph, _render_pitch, _staff_offset
        self.assertEqual(_render_pitch(64, "C major"), 65)  # E4 on a line moves to F4
        self.assertEqual(_render_pitch(65, "C major"), 65)  # F4 already in a space
        self.assertEqual(_staff_offset(65, "C major") % 2, 1)
        self.assertEqual(_staff_offset(_render_pitch(67, "C major"), "C major") % 2, 1)
        self.assertEqual(_staff_offset(_render_pitch(72, "C major"), "C major") % 2, 1)
        self.assertEqual(_accidental_glyph("C major", 65), "")
        self.assertEqual(_accidental_glyph("C major", 66), SMUFL_SHARP)
        self.assertEqual(_accidental_glyph("Bb major", 61), SMUFL_FLAT)

    def test_dim_and_lowres_variants_change_the_image(self):
        import tempfile
        from PIL import Image
        from eval.generate_page import degrade_dim, degrade_lowres, render_page
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            clean = root / "clean.png"
            render_page(_truth("twinkle-star"), clean)
            dim = degrade_dim(clean, root / "dim.png")
            lowres = degrade_lowres(clean, root / "lowres.png")
            with Image.open(clean) as image:
                clean_range = image.convert("L").getextrema()
            with Image.open(dim) as image:
                dim_range = image.convert("L").getextrema()
            self.assertLess(dim_range[1] - dim_range[0], clean_range[1] - clean_range[0])
            self.assertGreater(dim_range[0], clean_range[0])
            with Image.open(lowres) as image:
                self.assertEqual(max(image.size), 900)


class InstrumentCaseTests(unittest.TestCase):
    def test_manifest_has_instrument_tagged_audio_cases_for_flute_violin_and_guitar(self):
        manifest = json.loads((CASES / "manifest.json").read_text(encoding="utf-8"))
        tagged = {}
        for case in manifest["cases"]:
            if case.get("kind") != "audio":
                continue
            self.assertTrue(case.get("instrument"))
            if case["instrument"] != "Piano":
                tagged.setdefault(case["instrument"], []).append(case)
        for instrument in ("Flute", "Violin", "Guitar"):
            self.assertIn(instrument, tagged)
            for case in tagged[instrument]:
                self.assertTrue((CASES / case["input"]).exists(), case["input"])
                self.assertTrue((CASES / case["ground_truth"]).exists(), case["ground_truth"])


if __name__ == "__main__":
    unittest.main()
