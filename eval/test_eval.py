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
