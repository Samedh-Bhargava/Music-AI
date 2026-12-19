from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageOps


def preprocess_score_image(source: Path, workdir: Path) -> tuple[Path, list[str]]:
    """Create a contrast-normalized, moderately upscaled raster for OMR."""
    try:
        with Image.open(source) as opened:
            opened.load()
            image = ImageOps.autocontrast(opened.convert("L"), cutoff=(1, 1))
    except OSError as error:
        raise ValueError("The score image could not be decoded for preprocessing.") from error

    warnings = []
    width, height = image.size
    longest_edge = max(width, height)
    if longest_edge < 1200:
        warnings.append("The source image is low resolution; preprocessing enlarged it, but missing notation detail cannot be recovered.")
        scale = min(2.0, 1600 / longest_edge)
        image = image.resize(
            (max(1, round(width * scale)), max(1, round(height * scale))),
            Image.Resampling.LANCZOS,
        )

    destination = workdir / "preprocessed-score.png"
    image.save(destination, format="PNG", optimize=True)
    return destination, warnings
