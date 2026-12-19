import tempfile
import unittest
from pathlib import Path

from PIL import Image

from server.score_preprocessing import preprocess_score_image


class ScorePreprocessingTests(unittest.TestCase):
    def test_upscales_low_resolution_page_and_flags_uncertainty(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "score.png"
            Image.new("RGB", (640, 480), "white").save(source)

            processed, warnings = preprocess_score_image(source, root)

            with Image.open(processed) as image:
                self.assertEqual(image.mode, "L")
                self.assertEqual(image.size, (1280, 960))
            self.assertEqual(len(warnings), 1)
            self.assertIn("low resolution", warnings[0])

    def test_rejects_an_image_that_cannot_be_decoded(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "not-an-image.png"
            source.write_bytes(b"not an image")

            with self.assertRaisesRegex(ValueError, "could not be decoded"):
                preprocess_score_image(source, Path(directory))


if __name__ == "__main__":
    unittest.main()
