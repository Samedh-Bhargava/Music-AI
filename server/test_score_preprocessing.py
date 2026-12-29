import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

from server.score_preprocessing import estimate_skew, preprocess_score_image, profile_summary


class ScorePreprocessingTests(unittest.TestCase):
    def test_upscales_low_resolution_page_and_flags_uncertainty(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "score.png"
            Image.new("RGB", (640, 480), "white").save(source)

            details = {}
            processed, warnings = preprocess_score_image(source, root, details=details)

            with Image.open(processed) as image:
                self.assertEqual(image.mode, "L")
                # A low-resolution upload uses the five-times enlargement profile.
                self.assertEqual(image.size, (3200, 2400))
            self.assertEqual(len(warnings), 1)
            self.assertIn("low resolution", warnings[0])
            self.assertEqual(details["profile"], "lowres")
            self.assertTrue(details["contrastStretched"])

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

            details = {}
            processed, warnings = preprocess_score_image(source, root, details=details)

            with Image.open(processed) as image:
                self.assertEqual(image.size, (3000, 4000))
            self.assertEqual(len(warnings), 1)
            self.assertEqual(details["profile"], "lowres")

    def test_estimates_and_removes_skew_on_a_tilted_page(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            clean = Image.new("L", (1800, 1000), 255)
            draw = ImageDraw.Draw(clean)
            for line in range(5):
                draw.line((180, 460 + line * 26, 1620, 460 + line * 26), fill=0, width=5)
            tilted = clean.rotate(2.5, resample=Image.Resampling.BILINEAR, fillcolor=255)
            angle, strength = estimate_skew(tilted)
            self.assertAlmostEqual(angle, -2.5, delta=0.4)
            self.assertGreater(strength, 0.05)
            self.assertEqual(estimate_skew(clean)[0], 0.0)

            source = root / "tilted.png"
            tilted.save(source)
            details = {}
            processed, _warnings = preprocess_score_image(source, root, details=details)
            self.assertEqual(details["profile"], "photo")
            self.assertTrue(details["deskewed"])
            self.assertAlmostEqual(details["skewAngle"], -2.5, delta=0.4)
            self.assertIn("deskewed by 2.5 degrees", profile_summary(details))
            with Image.open(processed) as image:
                self.assertEqual(image.mode, "L")
                self.assertGreater(image.width, 0)

    def test_clean_scan_keeps_default_profile_without_a_review_note(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "scan.png"
            image = Image.new("RGB", (2000, 1300), "white")
            draw = ImageDraw.Draw(image)
            for line in range(5):
                draw.line((120, 600 + line * 22, 1880, 600 + line * 22), fill="black", width=4)
            image.save(source)
            details = {}
            processed, _warnings = preprocess_score_image(source, root, details=details)
            self.assertEqual(details["profile"], "default")
            self.assertIsNone(profile_summary(details))
            with Image.open(processed) as result:
                # A clean page keeps the original pipeline: enlarged to 4500 px.
                self.assertEqual(result.size, (4500, 2925))

    def test_rejects_an_image_that_cannot_be_decoded(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "not-an-image.png"
            source.write_bytes(b"not an image")

            with self.assertRaisesRegex(ValueError, "could not be decoded"):
                preprocess_score_image(source, Path(directory))


if __name__ == "__main__":
    unittest.main()
