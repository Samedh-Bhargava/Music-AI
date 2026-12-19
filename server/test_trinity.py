import unittest

from server.trinity import get_grade6_profile, list_exercises


class TrinityProfileTests(unittest.TestCase):
    def test_grade6_profile_has_required_keys(self):
        profile = get_grade6_profile()
        names = {item["name"] for item in profile["scales"]}
        self.assertIn("B-flat major", names)
        self.assertIn("D major", names)
        self.assertIn("B-flat harmonic minor", names)
        self.assertIn("B-flat melodic minor", names)
        self.assertIn("D harmonic minor", names)
        self.assertIn("D melodic minor", names)
        self.assertIn("Chromatic scale", names)
        self.assertIn("C major in thirds", names)

    def test_profile_is_a_copy(self):
        profile = get_grade6_profile()
        profile["scales"][0]["name"] = "Changed"
        fresh = get_grade6_profile()
        self.assertEqual(fresh["scales"][0]["name"], "B-flat major")

    def test_exercise_list_contains_scales_and_arpeggios(self):
        exercises = list_exercises()
        kinds = {item["kind"] for item in exercises}
        self.assertEqual(kinds, {"scale", "arpeggio"})
        self.assertGreaterEqual(len(exercises), 12)


if __name__ == "__main__":
    unittest.main()
