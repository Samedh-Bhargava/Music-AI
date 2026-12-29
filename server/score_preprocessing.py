from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageFilter, ImageOps

# Audiveris expects roughly 300 DPI sheet scans. On old scans and densely
# chorded pages, a larger raster (4500 px long edge) with mild sharpening
# separates noteheads better and produces fewer duplicate chord notes than a
# 3000 px raster. Images that are already large are left at their own size.
OMR_TARGET_LONG_EDGE = 4500
OMR_UPSCALE_BELOW_EDGE = 3000
OMR_MAX_UPSCALE = 3.0
LOW_DETAIL_LONG_EDGE = 1200

# Measured preprocessing profiles for the evaluation page set. A tilted phone
# photo is deskewed before recognition; a low-resolution upload is enlarged up
# to five times and contrast stretched. Clean scans and washed-out pages keep
# the original pipeline, because contrast and threshold changes did not raise
# the score on the dim page case.
LOW_RES_PROFILE_EDGE = 1600
LOW_RES_MAX_UPSCALE = 5.0
SKEW_MIN_ANGLE = 0.3
SKEW_MIN_STRENGTH = 0.05
SKEW_MAX_ANGLE = 5.0
SKEW_STEP = 0.25
SKEW_SAMPLE_WIDTH = 640


def estimate_skew(image: Image.Image) -> tuple[float, float]:
    """Estimate the rotation that flattens staff lines.

    Returns ``(angle, strength)``. ``angle`` is the degrees to rotate the
    image with PIL to level the page (negative when the photo is tilted
    counter-clockwise). ``strength`` compares row-projection variance at that
    angle with the variance of the unrotated image, so flat pages stay near
    zero and are left alone.
    """
    gray = ImageOps.autocontrast(image.convert("L"))
    scale = SKEW_SAMPLE_WIDTH / max(1, gray.width)
    small = gray.resize(
        (SKEW_SAMPLE_WIDTH, max(1, round(gray.height * scale))),
        Image.Resampling.BILINEAR,
    )
    pixels = np.asarray(small, dtype=np.float32)
    ink = np.clip((180.0 - pixels) / 180.0, 0.0, 1.0)
    ink_image = Image.fromarray((ink * 255).astype(np.uint8))

    def row_energy(angle: float) -> float:
        rotated = ink_image.rotate(
            angle,
            resample=Image.Resampling.BILINEAR,
            expand=False,
            fillcolor=0,
        )
        rows = np.asarray(rotated, dtype=np.float32).sum(axis=1)
        rows = rows - rows.mean()
        return float(np.dot(rows, rows))

    best_angle = 0.0
    best_score = -1.0
    angle = -SKEW_MAX_ANGLE
    while angle <= SKEW_MAX_ANGLE + 1e-6:
        score = row_energy(float(angle))
        if score > best_score:
            best_angle, best_score = float(angle), score
        angle += SKEW_STEP
    zero_score = row_energy(0.0)
    strength = (best_score - zero_score) / (zero_score + 1e-6)
    return round(best_angle, 2), round(strength, 4)


def _stretch_contrast(image: Image.Image) -> Image.Image:
    """Map the darkest and lightest 1 percent of pixels to full range."""
    pixels = np.asarray(image, dtype=np.float32)
    low, high = np.percentile(pixels, (1, 99))
    if high - low > 1:
        pixels = np.clip((pixels - low) / (high - low) * 255.0, 0.0, 255.0)
        return Image.fromarray(pixels.astype(np.uint8), mode="L")
    return image


def profile_summary(details: dict[str, Any]) -> str | None:
    """One-line review note for a preprocessing profile that changed the page."""
    profile = str(details.get("profile") or "default")
    if profile == "default":
        return None
    if profile == "photo":
        angle = abs(float(details.get("skewAngle") or 0.0))
        return f"Photo preprocessing ran on this page: deskewed by {angle:.1f} degrees before recognition."
    if profile == "lowres":
        return (
            "Low-resolution preprocessing ran on this page: the image was enlarged and "
            "its contrast was stretched before recognition."
        )
    return (
        "Photo and low-resolution preprocessing ran on this page: the image was deskewed, "
        "enlarged, and contrast stretched before recognition."
    )


def preprocess_score_image(
    source: Path, workdir: Path, details: dict[str, Any] | None = None
) -> tuple[Path, list[str]]:
    """Create a readable raster for OMR and record which profile ran."""
    try:
        with Image.open(source) as opened:
            opened.load()
            image = ImageOps.exif_transpose(opened)
            # Transparent pixels become white paper, not black ink, after the
            # grayscale conversion. Many exported PNG score files use alpha.
            if "A" in image.getbands() or "transparency" in image.info:
                rgba = image.convert("RGBA")
                background = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
                image = Image.alpha_composite(background, rgba)
            # Keep the full tonal range. Percentile clipping removed faint
            # beam and stem pixels and changed rhythm on old scans.
            image = ImageOps.autocontrast(image.convert("L"))
    except OSError as error:
        raise ValueError("The score image could not be decoded for preprocessing.") from error

    warnings: list[str] = []
    width, height = image.size
    longest_edge = max(width, height)
    if longest_edge < LOW_DETAIL_LONG_EDGE:
        warnings.append("The source image is low resolution; preprocessing enlarged it, but missing notation detail cannot be recovered.")

    low_resolution = longest_edge < LOW_RES_PROFILE_EDGE
    skew_angle, skew_strength = estimate_skew(image)
    deskewed = abs(skew_angle) >= SKEW_MIN_ANGLE and skew_strength >= SKEW_MIN_STRENGTH
    if deskewed:
        image = image.rotate(
            skew_angle,
            resample=Image.Resampling.BICUBIC,
            expand=True,
            fillcolor=255,
        )
    if low_resolution:
        image = _stretch_contrast(image)
    if deskewed and low_resolution:
        profile = "photo-lowres"
    elif deskewed:
        profile = "photo"
    elif low_resolution:
        profile = "lowres"
    else:
        profile = "default"
    if details is not None:
        details.update({
            "profile": profile,
            "skewAngle": skew_angle if deskewed else 0.0,
            "skewStrength": skew_strength,
            "deskewed": deskewed,
            "contrastStretched": low_resolution,
            "lowResolution": low_resolution,
        })

    width, height = image.size
    longest_edge = max(width, height)
    if longest_edge and longest_edge < OMR_UPSCALE_BELOW_EDGE:
        max_upscale = LOW_RES_MAX_UPSCALE if low_resolution else OMR_MAX_UPSCALE
        scale = min(max_upscale, OMR_TARGET_LONG_EDGE / longest_edge)
        if scale > 1.0:
            image = image.resize(
                (max(1, round(width * scale)), max(1, round(height * scale))),
                Image.Resampling.LANCZOS,
            )
            # Restore crisp staff lines and noteheads after the enlargement so
            # Audiveris does not split one notehead into two.
            image = image.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=3))

    destination = workdir / "preprocessed-score.png"
    image.save(destination, format="PNG", optimize=True)
    return destination, warnings
