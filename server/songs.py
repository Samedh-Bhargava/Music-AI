"""Song search, chord detection, and stream helpers.

Songs are searched in the Internet Archive audio catalog. A selected track can
be played directly in the browser from its archive.org URL, or downloaded by
the local server and analyzed for chords and practice arrangements.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx

from .config import Settings

ARCHIVE_IDENTIFIER = re.compile(r"^[A-Za-z0-9._-]{1,120}$")
ARCHIVE_AUDIO_EXTENSIONS = {".mp3", ".m4a", ".ogg", ".oga", ".opus", ".wav", ".flac", ".aac"}
PITCH_CLASSES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
CHORD_TEMPLATES: list[tuple[str, str, tuple[int, ...]]] = [
    ("major", "", (0, 4, 7)),
    ("minor", "m", (0, 3, 7)),
    ("dominant 7th", "7", (0, 4, 7, 10)),
    ("minor 7th", "m7", (0, 3, 7, 10)),
    ("major 7th", "maj7", (0, 4, 7, 11)),
    ("sus4", "sus4", (0, 5, 7)),
    ("sus2", "sus2", (0, 2, 7)),
    ("diminished", "dim", (0, 3, 6)),
    ("augmented", "aug", (0, 4, 8)),
]
NOTE_BASE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def _pitch_class(pitch: str) -> int | None:
    match = re.match(r"^([A-G])([#b]?)(-?\d+)$", str(pitch or ""))
    if not match:
        return None
    value = NOTE_BASE[match[1]]
    if match[2] == "#":
        value += 1
    elif match[2] == "b":
        value -= 1
    return value % 12


def _bar_beats(score: dict[str, Any]) -> float:
    match = re.match(r"^(\d+)/(\d+)$", str(score.get("meter") or "4/4"))
    if not match:
        return 4.0
    numerator, denominator = int(match.group(1)), int(match.group(2))
    beats = numerator * 4 / max(1, denominator)
    return beats if beats > 0 else 4.0


def detect_chord(weights: dict[int, float]) -> dict[str, Any] | None:
    """Pick the best chord template for weighted pitch classes."""
    if len(weights) < 2:
        return None
    best: tuple[float, int, str, str, tuple[int, ...]] | None = None
    total = sum(weights.values()) or 1.0
    for root in range(12):
        for quality, suffix, intervals in CHORD_TEMPLATES:
            chord_tones = {(root + interval) % 12 for interval in intervals}
            if root not in weights:
                continue
            covered = sum(weights.get(pc, 0.0) for pc in chord_tones)
            outside = sum(value for pc, value in weights.items() if pc not in chord_tones)
            coverage = covered / total
            if coverage < 0.55:
                continue
            # Prefer complete triads/sevenths and avoid rare qualities unless supported.
            present = sum(1 for pc in chord_tones if weights.get(pc, 0.0) > 0)
            score = coverage * 3.0 + present * 0.45 - outside / total * 1.8
            if len(intervals) > 3:
                score -= 0.12
            if quality in {"sus2", "sus4", "diminished", "augmented"}:
                score -= 0.18
            if root in {1, 3, 6, 8, 10}:
                score -= 0.03
            if best is None or score > best[0]:
                best = (score, root, quality, suffix, intervals)
    if best is None:
        return None
    _, root, quality, suffix, intervals = best
    return {
        "name": f"{PITCH_CLASSES[root]}{suffix}",
        "root": root,
        "quality": quality,
        "intervals": list(intervals),
    }


def chord_timeline(score: dict[str, Any], step: float = 1.0) -> list[dict[str, Any]]:
    """Build a coarse chord timeline from note events."""
    notes = score.get("notes") or []
    if not isinstance(notes, list) or not notes:
        return []
    bar_beats = _bar_beats(score)
    max_measure = max(
        int(score.get("measureCount") or 1),
        max((int(note.get("measure") or 1) for note in notes), default=1),
    )
    parsed: list[tuple[int, float, float, int]] = []
    for note in notes:
        pc = _pitch_class(str(note.get("pitch") or ""))
        if pc is None:
            continue
        try:
            measure = int(note.get("measure") or 1)
            beat = max(0.0, float(note.get("beat") or 0))
            duration = max(0.05, float(note.get("duration") or 0.25))
        except (TypeError, ValueError):
            continue
        parsed.append((measure, beat, beat + duration, pc))
    if not parsed:
        return []

    raw: list[dict[str, Any]] = []
    for measure in range(1, max_measure + 1):
        measure_notes = [item for item in parsed if item[0] == measure]
        if not measure_notes:
            continue
        beat = 0.0
        while beat < bar_beats - 1e-6:
            next_beat = min(bar_beats, beat + step)
            weights: dict[int, float] = {}
            for _, start, end, pc in measure_notes:
                overlap = max(0.0, min(end, next_beat) - max(start, beat))
                if overlap > 0:
                    weights[pc] = weights.get(pc, 0.0) + overlap
            if not weights:
                # Carry notes that start before the window but still sound in it.
                for _, start, end, pc in measure_notes:
                    if start <= beat < end:
                        weights[pc] = weights.get(pc, 0.0) + 0.5
            chord = detect_chord(weights)
            if chord:
                name = chord["name"]
                if raw and raw[-1]["measure"] == measure and abs(raw[-1]["endBeat"] - beat) < 1e-4 and raw[-1]["name"] == name:
                    raw[-1]["endBeat"] = next_beat
                else:
                    raw.append({
                        "measure": measure,
                        "beat": beat,
                        "endMeasure": measure,
                        "endBeat": next_beat,
                        "name": name,
                        "root": chord["root"],
                        "quality": chord["quality"],
                    })
            beat = next_beat
    return raw


async def search_archive_songs(query: str, limit: int = 8) -> list[dict[str, Any]]:
    """Search Internet Archive for playable full-song recordings."""
    cleaned = query.strip()
    if not cleaned:
        return []
    escaped = re.sub(r'([+\-!(){}\[\]^"~*?:\\/])', r"\\\1", cleaned)
    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "SonoraScoreStudio/1.0"}) as client:
        response = await client.get(
            "https://archive.org/advancedsearch.php",
            params={
                "q": f'mediatype:(audio) AND (title:("{escaped}") OR creator:("{escaped}")) AND NOT collection:(etree)',
                "fl[]": ["identifier", "title", "creator", "year", "downloads", "description"],
                "sort[]": "downloads desc",
                "rows": limit,
                "page": 1,
                "output": "json",
            },
        )
        response.raise_for_status()
    docs = response.json().get("response", {}).get("docs", [])
    results: list[dict[str, Any]] = []
    for doc in docs:
        identifier = str(doc.get("identifier") or "")
        if not ARCHIVE_IDENTIFIER.match(identifier):
            continue
        creator = doc.get("creator", "")
        if isinstance(creator, list):
            creator = ", ".join(str(item) for item in creator)
        description = doc.get("description", "")
        if isinstance(description, list):
            description = " ".join(str(item) for item in description)
        results.append({
            "identifier": identifier,
            "title": str(doc.get("title") or "Untitled recording"),
            "artist": str(creator or "Internet Archive"),
            "year": str(doc.get("year") or "")[:4],
            "downloads": int(doc.get("downloads") or 0),
            "description": re.sub(r"<[^>]+>", " ", str(description))[:320].strip(),
            "url": f"https://archive.org/details/{identifier}",
        })
    return results


async def archive_song_tracks(identifier: str, limit: int = 30) -> dict[str, Any]:
    """Return playable audio tracks for an archive.org item."""
    if not ARCHIVE_IDENTIFIER.match(identifier):
        raise ValueError("Choose a valid Internet Archive item.")
    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "SonoraScoreStudio/1.0"}) as client:
        response = await client.get(f"https://archive.org/metadata/{identifier}")
        response.raise_for_status()
    metadata = response.json() or {}
    meta = metadata.get("metadata") or {}
    creator = meta.get("creator", "")
    if isinstance(creator, list):
        creator = ", ".join(str(item) for item in creator)
    files = metadata.get("files") or []
    tracks: list[dict[str, Any]] = []
    for item in files:
        name = str(item.get("name") or "")
        extension = Path(name).suffix.lower()
        if extension not in ARCHIVE_AUDIO_EXTENSIONS:
            continue
        if name.startswith("__") or "/" in name:
            continue
        try:
            size = int(item.get("size") or 0)
            length = float(item.get("length") or 0)
        except (TypeError, ValueError):
            size, length = 0, 0.0
        tracks.append({
            "name": name,
            "title": str(item.get("title") or Path(name).stem),
            "format": str(item.get("format") or extension.lstrip(".")),
            "size": size,
            "length": length,
            "streamUrl": f"https://archive.org/download/{quote(identifier)}/{quote(name)}",
        })
    # Prefer common browser-playable MP3 and smaller files first.
    def rank(track: dict[str, Any]) -> tuple[int, int]:
        ext = Path(track["name"]).suffix.lower()
        order = {".mp3": 0, ".m4a": 1, ".ogg": 2, ".oga": 2, ".opus": 3, ".wav": 4, ".flac": 5, ".aac": 1}
        return (order.get(ext, 9), 0 if track["size"] and track["size"] < 30 * 1024 * 1024 else 1)
    tracks.sort(key=rank)
    return {
        "identifier": identifier,
        "title": str(meta.get("title") or identifier),
        "artist": str(creator or "Internet Archive"),
        "year": str(meta.get("year") or meta.get("date") or "")[:4],
        "url": f"https://archive.org/details/{identifier}",
        "tracks": tracks[:limit],
    }


async def download_archive_track(
    identifier: str,
    filename: str,
    workdir: Path,
    settings: Settings,
    *,
    title: str = "",
    artist: str = "",
    stream_url: str = "",
) -> tuple[Path, str, str]:
    """Download one validated archive.org audio file for local analysis."""
    if not ARCHIVE_IDENTIFIER.match(identifier):
        raise ValueError("Choose a valid Internet Archive item.")
    if "/" in filename or "\\" in filename or filename.startswith("."):
        raise ValueError("Choose a valid track from the Internet Archive item.")
    extension = Path(filename).suffix.lower()
    if extension not in ARCHIVE_AUDIO_EXTENSIONS:
        raise ValueError("That Internet Archive file is not a supported audio track.")
    url = f"https://archive.org/download/{quote(identifier)}/{quote(filename)}"
    destination = workdir / f"archive-song{extension}"
    downloaded = 0
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(60, connect=15), follow_redirects=True, headers={"User-Agent": "SonoraScoreStudio/1.0"}) as client:
            async with client.stream("GET", url) as response:
                response.raise_for_status()
                content_type = response.headers.get("content-type", "")
                if content_type.startswith("text/html"):
                    raise ValueError("Internet Archive returned a web page instead of an audio file.")
                with destination.open("wb") as output:
                    async for chunk in response.aiter_bytes(chunk_size=1024 * 256):
                        downloaded += len(chunk)
                        if downloaded > settings.max_upload_bytes:
                            raise ValueError(
                                f"That track is larger than the {settings.max_upload_bytes // (1024 * 1024)} MB upload limit. Choose a shorter track."
                            )
                        output.write(chunk)
    except httpx.HTTPError as error:
        destination.unlink(missing_ok=True)
        raise ValueError(f"Could not download that track from Internet Archive: {str(error)[:180]}") from error
    if downloaded == 0 or not destination.is_file():
        destination.unlink(missing_ok=True)
        raise ValueError("Internet Archive returned an empty audio file.")
    return destination, title or Path(filename).stem, stream_url or url
