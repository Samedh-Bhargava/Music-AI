from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

# Audiveris expects roughly 300 DPI sheet scans. On old scans and densely
# chorded pages, a larger raster (4500 px long edge) with mild sharpening
# separates noteheads better and produces fewer duplicate chord notes than a
# 3000 px raster. Images that are already large are left at their own size.
OMR_TARGET_LONG_EDGE = 4500
OMR_UPSCALE_BELOW_EDGE = 3000
OMR_MAX_UPSCALE = 3.0
LOW_DETAIL_LONG_EDGE = 1200


def preprocess_score_image(source: Path, workdir: Path) -> tuple[Path, list[str]]:
    """Create a contrast-normalized, readable raster for OMR."""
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

    warnings = []
    width, height = image.size
    longest_edge = max(width, height)
    if longest_edge < LOW_DETAIL_LONG_EDGE:
        warnings.append("The source image is low resolution; preprocessing enlarged it, but missing notation detail cannot be recovered.")
    if longest_edge and longest_edge < OMR_UPSCALE_BELOW_EDGE:
        scale = min(OMR_MAX_UPSCALE, OMR_TARGET_LONG_EDGE / longest_edge)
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
