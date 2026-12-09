"""Ground-truth parsing for the evaluation harness.

`parse_musicxml_truth` reads notation as completely as the format allows —
parts, staves, voices, tuplets (via time-modification), ornaments, ties —
so OMR/import scoring can measure what Sonora currently drops. This is
deliberately much richer than the production importer in `server/main.py`.
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

STEP_SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
ORNAMENT_TAGS = {
    "trill-mark": "trill",
    "mordent": "mordent",
    "inverted-mordent": "inverted-mordent",
    "turn": "turn",
    "inverted-turn": "inverted-turn",
    "tremolo": "tremolo",
    "slide": "slide",
}


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _children(element: Any, name: str) -> list[Any]:
    return [child for child in list(element) if _local(child.tag) == name]


def _child(element: Any, name: str) -> Any | None:
    for child in list(element):
        if _local(child.tag) == name:
            return child
    return None


def _text(element: Any | None, name: str, default: str = "") -> str:
    if element is None:
        return default
    child = _child(element, name)
    if child is None or child.text is None:
        return default
    return child.text.strip()


def _float(value: str, default: float = 0.0) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return number if number == number and abs(number) != float("inf") else default


def _midi(step: str, alter: float, octave: str) -> int | None:
    base = STEP_SEMITONES.get(step)
    if base is None or not octave.lstrip("-").isdigit():
        return None
    accidental = int(round(alter))
    if abs(alter - accidental) > 0.01 or accidental not in (-2, -1, 0, 1, 2):
        return None
    midi = (int(octave) + 1) * 12 + base + accidental
    return midi if 0 <= midi <= 127 else None


def _extract_musicxml_bytes(data: bytes) -> bytes:
    if data.lstrip().startswith(b"<"):
        return data
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = archive.namelist()
        container = next((n for n in names if n.lower() == "meta-inf/container.xml"), None)
        if container:
            root = ET.fromstring(archive.read(container))
            for element in root.iter():
                if _local(element.tag) == "rootfile":
                    path = element.attrib.get("full-path")
                    if path in names:
                        return archive.read(path)
        candidate = next(
            (n for n in names if n.lower().endswith((".musicxml", ".xml")) and not n.lower().startswith("meta-inf/")),
            None,
        )
        if candidate:
            return archive.read(candidate)
    raise ValueError("No MusicXML document found in the container.")


def parse_musicxml_truth(data: bytes) -> dict[str, Any]:
    """Parse a MusicXML score into fully-annotated note events."""
    root = ET.fromstring(_extract_musicxml_bytes(data))
    if _local(root.tag) != "score-partwise":
        raise ValueError("Only score-partwise MusicXML is supported for ground truth.")

    title = _text(_child(root, "work"), "work-title") or _text(root, "movement-title")
    part_names: dict[str, str] = {}
    part_list = _child(root, "part-list")
    if part_list is not None:
        for score_part in list(part_list):
            part_names[score_part.attrib.get("id", "")] = _text(score_part, "part-name")

    notes: list[dict[str, Any]] = []
    key_signature: str | None = None
    time_signature: str | None = None
    tempo: float | None = None

    for part in _children(root, "part"):
        part_id = part.attrib.get("id", "")
        divisions = 1.0
        part_key: tuple[float, str] | None = None
        part_time: str | None = None
        for measure_index, measure in enumerate(_children(part, "measure"), start=1):
            raw_number = measure.attrib.get("number", "")
            measure_number = int(raw_number) if raw_number.isdigit() and int(raw_number) > 0 else measure_index
            cursor = 0.0
            # Voice cursors: backup/forward move a shared cursor; keep per-voice
            # start tracking through the <voice> element where present.
            voice_cursor: dict[str, float] = {}
            for item in list(measure):
                kind = _local(item.tag)
                if kind == "attributes":
                    divisions = max(1.0, _float(_text(item, "divisions"), divisions))
                    key_node = _child(item, "key")
                    if key_node is not None:
                        fifths = _float(_text(key_node, "fifths"), 0)
                        mode = _text(key_node, "mode", "major").lower()
                        part_key = (fifths, mode)
                    time_node = _child(item, "time")
                    if time_node is not None:
                        beats = _text(time_node, "beats")
                        beat_type = _text(time_node, "beat-type")
                        if beats and beat_type:
                            part_time = f"{beats}/{beat_type}"
                elif kind == "direction":
                    per_minute = _child(item, "per-minute")
                    # metronome/per-minute lives deeper; search descendants.
                    for node in item.iter():
                        if _local(node.tag) == "per-minute" and node.text:
                            tempo = _float(node.text, tempo or 0) or tempo
                            break
                elif kind == "sound" and item.attrib.get("tempo"):
                    tempo = _float(item.attrib["tempo"], tempo or 0) or tempo
                elif kind in {"backup", "forward"}:
                    amount = _float(_text(item, "duration")) / divisions
                    cursor = max(0.0, cursor + (-amount if kind == "backup" else amount))
                elif kind == "note":
                    duration = max(0.0, _float(_text(item, "duration"), divisions) / divisions)
                    is_chord = _child(item, "chord") is not None
                    voice = _text(item, "voice", "1") or "1"
                    staff = _text(item, "staff", "") or None
                    if _child(item, "rest") is not None:
                        if not is_chord:
                            cursor += duration
                        continue
                    pitch_node = _child(item, "pitch")
                    if pitch_node is None:
                        if not is_chord:
                            cursor += duration
                        continue
                    midi = _midi(
                        _text(pitch_node, "step"),
                        _float(_text(pitch_node, "alter"), 0),
                        _text(pitch_node, "octave"),
                    )
                    if midi is None:
                        if not is_chord:
                            cursor += duration
                        continue
                    start = cursor
                    if is_chord and voice in voice_cursor:
                        start = voice_cursor[max(voice_cursor, key=lambda k: voice_cursor[k])] if voice_cursor else cursor
                    # Tuplet: <time-modification><actual-notes>/<normal-notes>
                    tuplet = None
                    time_mod = _child(item, "time-modification")
                    if time_mod is not None:
                        actual = _text(time_mod, "actual-notes")
                        normal = _text(time_mod, "normal-notes")
                        if actual:
                            tuplet = f"{actual}:{normal or '?'}" if normal else actual
                    ornament = None
                    grace = _child(item, "grace") is not None
                    for node in item.iter():
                        local = _local(node.tag)
                        if local in ORNAMENT_TAGS:
                            ornament = ORNAMENT_TAGS[local]
                            break
                    if grace and ornament is None:
                        grace_node = _child(item, "grace")
                        slash = grace_node is not None and grace_node.attrib.get("slash") == "yes"
                        ornament = "acciaccatura" if slash else "appoggiatura"
                    tied_types = [
                        _local(n.tag) for n in item.iter() if _local(n.tag) in {"tie", "tied"}
                    ]
                    notes.append(
                        {
                            "pitch": midi,
                            "measure": measure_number,
                            "beat": round(start, 4),
                            "duration": round(duration, 4),
                            "staff": staff,
                            "voice": voice,
                            "part": part_id,
                            "partName": part_names.get(part_id, ""),
                            "tuplet": tuplet,
                            "ornament": ornament,
                            "grace": grace,
                            "tie": bool(tied_types),
                        }
                    )
                    if not is_chord:
                        voice_cursor[voice] = cursor
                        cursor += duration
        if part_key is not None and key_signature is None:
            key_signature = _key_name(int(part_key[0]), part_key[1])
        if part_time is not None and time_signature is None:
            time_signature = part_time

    return {
        "title": title,
        "key": key_signature,
        "meter": time_signature,
        "tempo": tempo,
        "notes": notes,
    }


KEY_NAMES = {
    (0, "major"): "C major", (1, "major"): "G major", (2, "major"): "D major",
    (3, "major"): "A major", (4, "major"): "E major", (5, "major"): "B major",
    (6, "major"): "F# major", (7, "major"): "C# major", (-1, "major"): "F major",
    (-2, "major"): "Bb major", (-3, "major"): "Eb major", (-4, "major"): "Ab major",
    (-5, "major"): "Db major", (-6, "major"): "Gb major", (-7, "major"): "Cb major",
    (0, "minor"): "A minor", (1, "minor"): "E minor", (2, "minor"): "B minor",
    (3, "minor"): "F# minor", (4, "minor"): "C# minor", (5, "minor"): "G# minor",
    (6, "minor"): "D# minor", (7, "minor"): "A# minor", (-1, "minor"): "D minor",
    (-2, "minor"): "G minor", (-3, "minor"): "C minor", (-4, "minor"): "F minor",
    (-5, "minor"): "Bb minor", (-6, "minor"): "Eb minor", (-7, "minor"): "Ab minor",
}


def _key_name(fifths: int, mode: str) -> str:
    return KEY_NAMES.get((fifths, mode), f"{fifths} fifths {mode}")


def parse_midi_truth(path: Path) -> list[dict[str, Any]]:
    """Read absolute-time note events from a MIDI file (mir_eval-ready)."""
    try:
        import mido  # type: ignore
    except ImportError as error:
        raise RuntimeError("mido is required to read MIDI ground truth (pip install mido).") from error

    midi = mido.MidiFile(str(path))
    events: list[dict[str, Any]] = []
    for track in midi.tracks:
        absolute = 0.0
        tempo = 500000  # microseconds per quarter note
        active: dict[tuple[int, int], float] = {}
        channel_tempo = tempo
        for message in track:
            absolute += mido.tick2second(message.time, midi.ticks_per_beat, channel_tempo)
            if message.type == "set_tempo":
                channel_tempo = message.tempo
            elif message.type == "note_on" and message.velocity > 0:
                active[(message.channel, message.note)] = absolute
            elif message.type in {"note_off", "note_on"}:
                key = (message.channel, message.note)
                if key in active:
                    start = active.pop(key)
                    events.append(
                        {
                            "pitch": int(message.note),
                            "start": round(start, 4),
                            "end": round(absolute, 4),
                            "velocity": int(message.velocity),
                        }
                    )
        for (channel, pitch), start in active.items():
            events.append({"pitch": pitch, "start": round(start, 4), "end": round(absolute, 4), "velocity": 80})
    events.sort(key=lambda e: (e["start"], e["pitch"]))
    return events
