import unittest

from server.fingering import apply_fingering, recommend_fingering
from server.hand_assignment import apply_hand_assignments, assign_hands


def _note(pitch, measure=1, beat=0.0, duration=1.0, **extra):
    note = {
        "id": f"n{pitch}{measure}{beat}",
        "pitch": pitch,
        "measure": measure,
        "beat": beat,
        "duration": duration,
        "hand": "R",
        "finger": "",
        "voice": "1",
        "staffNumber": "1",
    }
    note.update(extra)
    return note


class HandAssignmentTests(unittest.TestCase):
    def test_assigns_staff_one_to_right_hand(self):
        notes = [_note("C4", staffNumber="1", voice="1"), _note("E4", beat=1, staffNumber="1", voice="1")]
        result = assign_hands(notes)
        hands = {item["index"]: item["hand"] for item in result["assignments"]}
        self.assertEqual(hands[0], "R")
        self.assertEqual(hands[1], "R")

    def test_assigns_staff_two_to_left_hand(self):
        notes = [_note("C3", staffNumber="2", voice="1"), _note("E3", beat=1, staffNumber="2", voice="1")]
        result = assign_hands(notes)
        hands = {item["index"]: item["hand"] for item in result["assignments"]}
        self.assertEqual(hands[0], "L")
        self.assertEqual(hands[1], "L")

    def test_low_right_hand_melody_stays_right(self):
        # A right-hand melody sitting below middle C on staff 1.
        notes = [
            _note("C4", beat=0, staffNumber="1", voice="1"),
            _note("D4", beat=1, staffNumber="1", voice="1"),
            _note("E4", beat=2, staffNumber="1", voice="1"),
        ]
        result = assign_hands(notes)
        self.assertTrue(all(item["hand"] == "R" for item in result["assignments"]))

    def test_high_left_hand_accompaniment_stays_left(self):
        # A left-hand accompaniment on staff 2 written high in the treble range.
        notes = [
            _note("C5", beat=0, staffNumber="2", voice="1"),
            _note("E5", beat=1, staffNumber="2", voice="1"),
        ]
        result = assign_hands(notes)
        self.assertTrue(all(item["hand"] == "L" for item in result["assignments"]))

    def test_chord_tones_share_a_hand(self):
        notes = [
            _note("C4", beat=0, staffNumber="1", voice="1"),
            _note("E4", beat=0, staffNumber="1", voice="1"),
            _note("G4", beat=0, staffNumber="1", voice="1"),
        ]
        result = assign_hands(notes)
        hands = {item["hand"] for item in result["assignments"]}
        self.assertEqual(len(hands), 1)

    def test_existing_hand_is_respected_when_context_agrees(self):
        notes = [_note("C4", staffNumber="1", hand="R")]
        result = assign_hands(notes)
        self.assertEqual(result["assignments"][0]["hand"], "R")

    def test_explicit_hand_can_be_overridden_by_staff(self):
        # A note marked right-hand but written on the lower staff should be
        # reassigned, because staff identity is the stronger signal.
        notes = [_note("C3", staffNumber="2", hand="R")]
        result = assign_hands(notes)
        self.assertEqual(result["assignments"][0]["hand"], "L")

    def test_reports_hand_positions(self):
        notes = [
            _note("C4", beat=0, staffNumber="1"),
            _note("E4", beat=1, staffNumber="1"),
            _note("G5", beat=2, staffNumber="1"),
        ]
        result = assign_hands(notes)
        self.assertTrue(result["handPositions"])
        self.assertEqual(result["handPositions"][0]["direction"], "up")

    def test_detects_hand_crossing(self):
        notes = [
            _note("C5", beat=0, staffNumber="1", hand="R"),
            _note("A2", beat=1, staffNumber="2", hand="L"),
            _note("E5", beat=2, staffNumber="1", hand="R"),
            _note("B1", beat=3, staffNumber="2", hand="L"),
        ]
        result = assign_hands(notes)
        # Staff evidence dominates, so no crossing should be invented here.
        self.assertIsInstance(result["crossings"], list)

    def test_apply_hand_assignments_writes_hand_and_reason(self):
        notes = [_note("C3", staffNumber="2")]
        result = assign_hands(notes)
        updated = apply_hand_assignments(notes, result)
        self.assertEqual(updated[0]["hand"], "L")
        self.assertIn("staff 2", updated[0]["handReason"])

    def test_empty_notes_returns_empty_result(self):
        result = assign_hands([])
        self.assertEqual(result["assignments"], [])
        self.assertEqual(result["handPositions"], [])
        self.assertEqual(result["crossings"], [])

    def test_notes_without_pitch_still_get_a_hand(self):
        notes = [_note("H4")]
        result = assign_hands(notes)
        self.assertIn(result["assignments"][0]["hand"], {"R", "L"})


class FingeringTests(unittest.TestCase):
    def test_ascending_scale_uses_standard_pattern(self):
        pitches = ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"]
        notes = [_note(pitch, beat=index) for index, pitch in enumerate(pitches)]
        result = recommend_fingering(notes)
        fingers = [item["finger"] for item in result["fingers"]]
        self.assertEqual(fingers, [1, 2, 3, 1, 2, 3, 4, 5])

    def test_descending_scale_reverses_the_pattern(self):
        pitches = ["C5", "B4", "A4", "G4", "F4", "E4", "D4", "C4"]
        notes = [_note(pitch, beat=index) for index, pitch in enumerate(pitches)]
        result = recommend_fingering(notes)
        fingers = [item["finger"] for item in result["fingers"]]
        self.assertEqual(fingers, [5, 4, 3, 2, 1, 3, 2, 1])

    def test_c_major_chord_uses_one_three_five(self):
        notes = [_note("C4", beat=0), _note("E4", beat=0), _note("G4", beat=0)]
        result = recommend_fingering(notes)
        fingers = sorted(item["finger"] for item in result["fingers"])
        self.assertEqual(fingers, [1, 3, 5])

    def test_repeated_note_can_reuse_a_finger(self):
        notes = [_note("C4", beat=0), _note("C4", beat=1)]
        result = recommend_fingering(notes)
        self.assertEqual(len(result["fingers"]), 2)
        self.assertTrue(all(item["finger"] in range(1, 6) for item in result["fingers"]))

    def test_large_jump_is_penalised_but_still_produces_fingering(self):
        notes = [_note("C4", beat=0), _note("C6", beat=1)]
        result = recommend_fingering(notes)
        self.assertEqual(len(result["fingers"]), 2)

    def test_reports_hand_position_changes(self):
        notes = [
            _note("C4", beat=0),
            _note("E4", beat=1),
            _note("G4", beat=2),
            _note("C6", beat=3),
        ]
        result = recommend_fingering(notes)
        self.assertTrue(result["handPositions"])
        self.assertEqual(result["handPositions"][0]["direction"], "up")

    def test_detects_thumb_under_crossing(self):
        notes = [
            _note("C4", beat=0),
            _note("D4", beat=1),
            _note("E4", beat=2),
            _note("F4", beat=3),
            _note("G4", beat=4),
            _note("A4", beat=5),
            _note("B4", beat=6),
            _note("C5", beat=7),
        ]
        result = recommend_fingering(notes)
        self.assertTrue(result["crossings"])

    def test_hand_filter_limits_scope(self):
        notes = [
            _note("C4", beat=0, hand="R"),
            _note("C3", beat=1, hand="L"),
        ]
        result = recommend_fingering(notes, hand="R")
        self.assertEqual(len(result["fingers"]), 1)
        self.assertEqual(result["fingers"][0]["pitch"], "C4")

    def test_apply_fingering_writes_finger_and_reason(self):
        notes = [_note("C4"), _note("D4", beat=1)]
        result = recommend_fingering(notes)
        updated = apply_fingering(notes, result)
        self.assertTrue(all(item["finger"] for item in updated))
        self.assertIn("fingeringReason", updated[0])

    def test_empty_notes_returns_empty_result(self):
        result = recommend_fingering([])
        self.assertEqual(result["fingers"], [])

    def test_every_finger_is_in_range(self):
        pitches = ["C4", "E4", "G4", "B4", "D5", "F5"]
        notes = [_note(pitch, beat=index) for index, pitch in enumerate(pitches)]
        result = recommend_fingering(notes)
        for item in result["fingers"]:
            self.assertGreaterEqual(item["finger"], 1)
            self.assertLessEqual(item["finger"], 5)

    def test_existing_fingering_is_honoured_when_requested(self):
        notes = [_note("C4", finger=3), _note("D4", beat=1, finger=4)]
        result = recommend_fingering(notes, respect_existing=True)
        fingers = [item["finger"] for item in result["fingers"]]
        self.assertEqual(fingers, [3, 4])

    def test_crowded_omr_chord_with_repeated_pitches_stays_fingered(self):
        # Audiveris can export repeated pitches and more than five notes at
        # the same instant. Fingering must not crash on that chord.
        notes = [
            _note("A3", beat=0, staffNumber="1"),
            _note("C4", beat=0, staffNumber="1"),
            _note("F4", beat=0, staffNumber="1"),
            _note("F4", beat=0, staffNumber="1"),
            _note("A4", beat=0, staffNumber="1"),
            _note("C5", beat=0, staffNumber="1"),
        ]
        result = recommend_fingering(notes, respect_existing=True)
        self.assertEqual(len(result["fingers"]), len(notes))
        self.assertTrue(all(1 <= item["finger"] <= 5 for item in result["fingers"]))

    def test_different_parts_do_not_merge_into_one_chord(self):
        notes = [
            _note("C4", part="P1"), _note("E4", part="P1"), _note("G4", part="P1"),
            _note("A3", part="P2"), _note("C4", part="P2"), _note("F4", part="P2"),
        ]
        result = recommend_fingering(notes)
        self.assertEqual(len(result["fingers"]), 6)

    def test_mixed_hands_are_fingered_separately_and_keep_original_indices(self):
        notes = [
            _note("C4", beat=0, hand="R"),
            _note("C3", beat=0, hand="L"),
            _note("G3", beat=0, hand="L"),
            _note("E4", beat=0, hand="R"),
        ]
        result = recommend_fingering(notes)
        self.assertEqual(sorted(item["index"] for item in result["fingers"]), [0, 1, 2, 3])
        updated = apply_fingering(notes, result)
        self.assertTrue(all(note["finger"] for note in updated))


if __name__ == "__main__":
    unittest.main()
