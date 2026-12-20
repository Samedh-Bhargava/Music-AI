import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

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
                self.assertEqual(image.size, (1920, 1440))
            self.assertEqual(len(warnings), 1)
            self.assertIn("low resolution", warnings[0])

    def test_upscales_a_normal_scan_to_audiveris_resolution(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "scan.jpg"
            Image.new("RGB", (1280, 1700), "white").save(source)

            processed, warnings = preprocess_score_image(source, root)

            with Image.open(processed) as image:
                self.assertEqual(max(image.size), 4500)
                self.assertEqual(image.size, (3388, 4500))
            self.assertEqual(warnings, [])

    def test_transparent_png_becomes_white_paper_not_black_ink(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "transparent.png"
            image = Image.new("RGBA", (1600, 1200), (0, 0, 0, 0))
            ImageDraw.Draw(image).line((100, 600, 1500, 600), fill=(0, 0, 0, 255), width=10)
            image.save(source)

            processed, _warnings = preprocess_score_image(source, root)

            with Image.open(processed) as result:
                self.assertEqual(result.getpixel((10, 10)), 255)
                # The 1600x1200 source is scaled to 4500x3375; y=600 becomes y=1688.
                self.assertLess(result.getpixel((2250, 1688)), 50)

    def test_applies_jpeg_exif_orientation_before_scaling(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "phone.jpg"
            exif = Image.Exif()
            exif[274] = 6  # Rotate 90 degrees clockwise when displayed.
            Image.new("RGB", (800, 600), "white").save(source, exif=exif)

            processed, warnings = preprocess_score_image(source, root)

            with Image.open(processed) as image:
                self.assertEqual(image.size, (1800, 2400))
            self.assertEqual(len(warnings), 1)

    def test_rejects_an_image_that_cannot_be_decoded(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "not-an-image.png"
            source.write_bytes(b"not an image")

            with self.assertRaisesRegex(ValueError, "could not be decoded"):
                preprocess_score_image(source, Path(directory))


if __name__ == "__main__":
    unittest.main()
