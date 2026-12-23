"""Upload inspection helpers.

These checks run before any heavy tool touches a file. They confirm that the
bytes on disk match the extension the client claimed, enforce size and
duration limits, and reject media that would be unsafe or unusable to
process.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from .config import Settings, format_duration_limit, format_size_limit
from .tooling import tool_executable

# Magic-byte signatures for the formats Sonora accepts. These are checked
# before the file is handed to ffmpeg, Audiveris or Basic Pitch.
IMAGE_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    ".png": (b"\x89PNG\r\n\x1a\n",),
    ".jpg": (b"\xff\xd8\xff",),
    ".jpeg": (b"\xff\xd8\xff",),
    ".bmp": (b"BM",),
    ".tif": (b"II*\x00", b"MM\x00*"),
    ".tiff": (b"II*\x00", b"MM\x00*"),
    ".pdf": (b"%PDF-",),
}

AUDIO_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    ".wav": (b"RIFF", b"RF64"),
    ".mp3": (b"ID3",),
    ".m4a": (b"\x00\x00\x00",),
    ".flac": (b"fLaC",),
    ".ogg": (b"OggS",),
    ".aiff": (b"FORM",),
    ".aif": (b"FORM",),
}

VIDEO_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    ".mp4": (b"ftyp",),
    ".mov": (b"ftyp",),
    ".m4v": (b"ftyp",),
    ".mkv": (b"\x1a\x45\xdf\xa3",),
    ".webm": (b"\x1a\x45\xdf\xa3",),
    ".avi": (b"RIFF",),
}


class MediaValidationError(ValueError):
    """Raised when an uploaded file breaks a documented limit or format rule."""


def _read_header(path: Path, length: int = 32) -> bytes:
    with path.open("rb") as source:
        return source.read(length)


def check_extension_allowed(extension: str, allowed: set[str]) -> None:
    """Reject an extension that is not in the allowed set."""
    if extension not in allowed:
        accepted = ", ".join(sorted(allowed))
        raise MediaValidationError(f"Unsupported file type. Accepted: {accepted}.")


def check_content_signature(path: Path, extension: str, kind: str) -> None:
    """Confirm the file bytes match the declared extension."""
    tables = {
        "image": IMAGE_SIGNATURES,
        "audio": AUDIO_SIGNATURES,
        "video": VIDEO_SIGNATURES,
    }
    signatures = tables.get(kind, {})
    expected = signatures.get(extension)
    if not expected:
        return
    header = _read_header(path, 16)
    if extension in {".mp4", ".mov", ".m4v"}:
        # ISO Base Media files start with a 4-byte box size, then "ftyp".
        # The size can be larger than 16 MB, so it is not always 00 00 00.
        matches = len(header) >= 8 and header[4:8] in expected
    elif extension == ".avi":
        matches = header.startswith(b"RIFF") and header[8:12] == b"AVI "
    else:
        matches = any(header.startswith(signature) for signature in expected)
    if not matches:
        raise MediaValidationError(
            f"The file content does not match the .{extension.lstrip('.')} file type."
        )


def check_upload_size(path: Path, settings: Settings) -> None:
    """Reject a file larger than the configured maximum."""
    size = path.stat().st_size
    if size > settings.max_upload_bytes:
        raise MediaValidationError(
            f"That file is {size / (1024 * 1024):.1f} MB. Sonora accepts files up to "
            f"{format_size_limit(settings.max_upload_bytes)}. Try a smaller or shorter file."
        )


def _ffprobe_metadata(path: Path, settings: Settings) -> dict:
    """Return ffprobe format and stream metadata for a media file."""
    try:
        result = subprocess.run(
            [
                tool_executable("ffprobe"),
                "-v",
                "error",
                "-show_entries",
                "format=duration,format_name",
                "-show_entries",
                "stream=codec_type,duration,width,height",
                "-of",
                "json",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=min(60.0, settings.ffmpeg_timeout_seconds),
            check=False,
        )
    except FileNotFoundError as error:
        raise MediaValidationError(
            "Sonora could not inspect this media file because ffprobe is unavailable. "
            "Use the Docker setup or install ffmpeg."
        ) from error
    except subprocess.TimeoutExpired as error:
        raise MediaValidationError(
            "This file took too long to inspect. Try a smaller or shorter file."
        ) from error
    if result.returncode != 0:
        raise MediaValidationError(
            "This file is not a readable media file. Choose a valid file that contains a performance."
        )
    try:
        metadata = json.loads(result.stdout)
    except (TypeError, ValueError) as error:
        raise MediaValidationError("This file's media metadata could not be read.") from error
    if not isinstance(metadata, dict):
        raise MediaValidationError("This file's media metadata could not be read.")
    return metadata


def _duration_from_metadata(metadata: dict) -> float:
    def to_float(value: object) -> float:
        try:
            number = float(value)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return 0.0
        return number if number == number and number not in (float("inf"), float("-inf")) else 0.0

    duration = to_float(metadata.get("format", {}).get("duration", 0))
    if duration <= 0:
        durations = [to_float(stream.get("duration", 0)) for stream in metadata.get("streams", [])]
        duration = max((value for value in durations if value > 0), default=0.0)
    return duration


def check_media_duration(path: Path, settings: Settings, kind: str) -> float:
    """Reject media longer than the configured maximum and return its duration."""
    metadata = _ffprobe_metadata(path, settings)
    duration = _duration_from_metadata(metadata)
    if duration <= 0:
        raise MediaValidationError("The media duration could not be determined.")
    limit = settings.max_video_duration_seconds if kind == "video" else settings.max_audio_duration_seconds
    if duration > limit:
        raise MediaValidationError(
            f"That recording is {duration / 60:.1f} minutes long. Sonora accepts recordings up to "
            f"{format_duration_limit(limit)}. Trim the recording and try again."
        )
    return duration


def check_video_streams(path: Path, settings: Settings) -> float:
    """Require a video with both a video and an audio stream."""
    metadata = _ffprobe_metadata(path, settings)
    streams = metadata.get("streams", [])
    if not any(stream.get("codec_type") == "video" for stream in streams):
        raise MediaValidationError("The uploaded file does not contain a video stream.")
    if not any(stream.get("codec_type") == "audio" for stream in streams):
        raise MediaValidationError("This video has no audio track to transcribe.")
    duration = _duration_from_metadata(metadata)
    if duration <= 0:
        raise MediaValidationError("The video duration could not be determined.")
    limit = settings.max_video_duration_seconds
    if duration > limit:
        raise MediaValidationError(
            f"That video is {duration / 60:.1f} minutes long. Sonora accepts videos up to "
            f"{format_duration_limit(limit)}. Trim the video and try again."
        )
    return duration


def check_image_dimensions(path: Path, settings: Settings) -> None:
    """Reject images whose pixel dimensions exceed the configured maximum."""
    limit = settings.max_image_dimension
    width, height = _image_dimensions(path)
    if width and height and (width > limit or height > limit):
        raise MediaValidationError(
            f"That image is {width}×{height} pixels. Sonora accepts images up to {limit}×{limit} pixels. "
            "Try a smaller scan or photo."
        )


def _image_dimensions(path: Path) -> tuple[int, int]:
    """Read image dimensions from the file header without decoding pixel data."""
    header = _read_header(path, 32)
    if header.startswith(b"\x89PNG\r\n\x1a\n") and len(header) >= 24:
        width = int.from_bytes(header[16:20], "big")
        height = int.from_bytes(header[20:24], "big")
        return width, height
    if header.startswith(b"\xff\xd8\xff"):
        return _jpeg_dimensions(path)
    if header.startswith(b"BM") and len(header) >= 26:
        width = int.from_bytes(header[18:22], "little", signed=True)
        height = int.from_bytes(header[22:26], "little", signed=True)
        return abs(width), abs(height)
    if header[:4] in (b"II*\x00", b"MM\x00*"):
        return _tiff_dimensions(path)
    return 0, 0


def _jpeg_dimensions(path: Path) -> tuple[int, int]:
    with path.open("rb") as source:
        source.seek(2)
        while True:
            marker = source.read(2)
            if len(marker) < 2 or marker[0] != 0xFF:
                return 0, 0
            code = marker[1]
            if code in (0xD8, 0xD9):
                continue
            length_bytes = source.read(2)
            if len(length_bytes) < 2:
                return 0, 0
            length = int.from_bytes(length_bytes, "big")
            if code in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                payload = source.read(5)
                if len(payload) < 5:
                    return 0, 0
                height = int.from_bytes(payload[1:3], "big")
                width = int.from_bytes(payload[3:5], "big")
                return width, height
            if length < 2:
                return 0, 0
            source.seek(length - 2, 1)


def _tiff_dimensions(path: Path) -> tuple[int, int]:
    with path.open("rb") as source:
        header = source.read(8)
        if len(header) < 8:
            return 0, 0
        little_endian = header[:2] == b"II"
        order = "little" if little_endian else "big"
        ifd_offset = int.from_bytes(header[4:8], order)
        source.seek(ifd_offset)
        count_bytes = source.read(2)
        if len(count_bytes) < 2:
            return 0, 0
        entries = int.from_bytes(count_bytes, order)
        width = height = 0
        for _ in range(min(entries, 64)):
            entry = source.read(12)
            if len(entry) < 12:
                break
            tag = int.from_bytes(entry[0:2], order)
            value = int.from_bytes(entry[8:12], order)
            if tag == 256:
                width = value
            elif tag == 257:
                height = value
        return width, height


def check_pdf_limits(path: Path, settings: Settings) -> None:
    """Reject PDFs with too many pages or oversized page dimensions."""
    page_count = _pdf_page_count(path)
    if page_count > settings.max_pdf_pages:
        raise MediaValidationError(
            f"That PDF has {page_count} pages. Sonora accepts up to {settings.max_pdf_pages} pages per upload. "
            "Upload fewer pages at a time."
        )
    width, height = _pdf_page_dimensions(path)
    limit = settings.max_pdf_dimension
    if width and height and (width > limit or height > limit):
        raise MediaValidationError(
            f"That PDF has a page of {width}×{height} points. Sonora accepts pages up to {limit}×{limit} points."
        )


def _pdf_page_count(path: Path) -> int:
    """Count PDF pages without a third-party dependency."""
    data = path.read_bytes()
    count = data.count(b"/Type/Page") + data.count(b"/Type /Page")
    # /Type /Pages nodes are containers, not pages.
    containers = data.count(b"/Type/Pages") + data.count(b"/Type /Pages")
    return max(1, count - containers)


def _pdf_page_dimensions(path: Path) -> tuple[int, int]:
    """Read the first MediaBox from a PDF, if present."""
    data = path.read_bytes()
    index = data.find(b"/MediaBox")
    if index < 0:
        return 0, 0
    tail = data[index:index + 200].decode("latin-1", errors="replace")
    numbers: list[float] = []
    current = ""
    for character in tail:
        if character.isdigit() or character in ".-":
            current += character
        else:
            if current:
                try:
                    numbers.append(float(current))
                except ValueError:
                    pass
                current = ""
    if len(numbers) >= 4:
        width = abs(numbers[2] - numbers[0])
        height = abs(numbers[3] - numbers[1])
        return int(width), int(height)
    return 0, 0
