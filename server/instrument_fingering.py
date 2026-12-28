"""Instrument-specific fingering helpers for guitar, violin, and flute.

Piano has its own passage-level fingering engine in ``fingering.py``.
The helpers here keep guitar string/fret positions, violin string/finger
positions, and flute key charts separate so non-piano notes never receive
piano finger numbers 1-5.
"""

from __future__ import annotations

from typing import Any

GUITAR_TUNINGS: dict[str, dict[str, Any]] = {
    "standard": {"label": "Standard · E A D G B E", "strings": [40, 45, 50, 55, 59, 64]},
    "drop-d": {"label": "Drop D · D A D G B E", "strings": [38, 45, 50, 55, 59, 64]},
    "dadgad": {"label": "DADGAD · D A D G A D", "strings": [38, 45, 50, 55, 57, 62]},
    "half-step-down": {"label": "Half step down · Eb Ab Db Gb Bb Eb", "strings": [39, 44, 49, 54, 58, 63]},
    "open-g": {"label": "Open G · D G D G B D", "strings": [38, 43, 50, 55, 59, 62]},
}

VIOLIN_STRINGS = (
    {"name": "G", "number": 4, "open": 55},
    {"name": "D", "number": 3, "open": 62},
    {"name": "A", "number": 2, "open": 69},
    {"name": "E", "number": 1, "open": 76},
)

NOTE_BASE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
FLUTE_RANGE = (60, 96)  # C4 to C7, concert pitch.
VIOLIN_RANGE = (55, 103)  # G3 to G7.


def midi_from_pitch(pitch: str) -> int | None:
    text = str(pitch or "").strip()
    if len(text) < 2:
        return None
    step = text[0].upper()
    if step not in NOTE_BASE:
        return None
    index = 1
    alter = 0
    while index < len(text) and text[index] in "#b":
        alter += 1 if text[index] == "#" else -1
        index += 1
    octave_text = text[index:]
    if not octave_text or not octave_text.lstrip("-").isdigit():
        return None
    midi = (int(octave_text) + 1) * 12 + NOTE_BASE[step] + alter
    return midi if 0 <= midi <= 127 else None


def note_midi(note: dict[str, Any]) -> int | None:
    value = note.get("midi")
    if value is not None:
        try:
            midi = int(round(float(value)))
            if 0 <= midi <= 127:
                return midi
        except (TypeError, ValueError):
            pass
    return midi_from_pitch(str(note.get("pitch") or ""))


def normalize_tuning(tuning: str | None) -> str:
    key = str(tuning or "standard").strip().lower()
    return key if key in GUITAR_TUNINGS else "standard"


def guitar_open_midis(tuning: str | None = "standard", capo: int = 0) -> list[int]:
    """Return the open MIDI pitch for strings 6..1, including the capo."""
    key = normalize_tuning(tuning)
    capo_value = max(0, min(12, int(capo or 0)))
    return [value + capo_value for value in GUITAR_TUNINGS[key]["strings"]]


def guitar_note_position(midi: int, tuning: str | None = "standard", capo: int = 0, max_fret: int = 24) -> dict[str, Any] | None:
    """Choose a string and fret for one MIDI pitch. Lower frets win."""
    if midi < 0 or midi > 127:
        return None
    open_midis = guitar_open_midis(tuning, capo)
    best: tuple[float, int, int] | None = None
    for index, open_midi in enumerate(open_midis):
        fret = midi - open_midi
        if fret < 0 or fret > max_fret:
            continue
        string_number = 6 - index
        # Prefer low frets, then lower (thicker) strings when frets tie.
        score = fret + index * 0.12
        if best is None or score < best[0]:
            best = (score, string_number, fret)
    if best is None:
        return None
    _, string_number, fret = best
    return {"string": string_number, "fret": fret, "finger": 0 if fret == 0 else 1 + ((fret - 1) % 4)}


def assign_guitar_fingering(notes: list[dict[str, Any]], tuning: str | None = "standard", capo: int = 0) -> list[dict[str, Any]]:
    updated: list[dict[str, Any]] = []
    for note in notes:
        copy = dict(note)
        copy["finger"] = ""
        copy["string"] = ""
        copy["fret"] = None
        copy["position"] = None
        copy["fingeringReason"] = ""
        midi = note_midi(copy)
        if midi is not None:
            position = guitar_note_position(midi, tuning, capo)
            if position:
                copy["string"] = str(position["string"])
                copy["fret"] = position["fret"]
                copy["finger"] = position["finger"]
                copy["fingeringReason"] = f"guitar string {position['string']}, fret {position['fret']}"
                copy["instrumentFingering"] = f"String {position['string']} · fret {position['fret']}"
            else:
                copy["instrumentFingering"] = "Outside the guitar range"
        else:
            copy["instrumentFingering"] = ""
        updated.append(copy)
    return updated


def violin_note_position(midi: int) -> dict[str, Any] | None:
    """Choose a violin string, finger, and hand position for one pitch."""
    if midi < VIOLIN_RANGE[0] or midi > VIOLIN_RANGE[1]:
        return None
    first_position_fingers = (0, 1, 1, 2, 2, 3, 3, 4, 4, 4)
    first_position: list[tuple[float, dict[str, Any]]] = []
    higher: list[tuple[float, dict[str, Any]]] = []
    for index, string in enumerate(VIOLIN_STRINGS):
        offset = midi - int(string["open"])
        if offset < 0:
            continue
        if offset <= 9:
            first_position.append((
                offset + index * 0.05,
                {
                    "string": string["name"],
                    "stringNumber": string["number"],
                    "finger": first_position_fingers[offset],
                    "position": 1,
                },
            ))
        elif offset <= 27:
            position = max(2, int(round((offset - 7) / 2)) + 1)
            low_finger_note = max(0, (position - 1) * 2 - 1)
            finger = 1 + max(0, min(3, (offset - low_finger_note) // 2))
            higher.append((
                offset + index * 0.05,
                {
                    "string": string["name"],
                    "stringNumber": string["number"],
                    "finger": finger,
                    "position": position,
                },
            ))
    if first_position:
        return min(first_position, key=lambda item: item[0])[1]
    if higher:
        return min(higher, key=lambda item: item[0])[1]
    return None


def _ordinal(value: int) -> str:
    if 10 <= value % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(value % 10, "th")
    return f"{value}{suffix}"


def assign_violin_fingering(notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    updated: list[dict[str, Any]] = []
    for note in notes:
        copy = dict(note)
        copy["finger"] = ""
        copy["string"] = ""
        copy["position"] = None
        copy["fret"] = None
        copy["fingeringReason"] = ""
        midi = note_midi(copy)
        position = violin_note_position(midi) if midi is not None else None
        if position:
            copy["string"] = position["string"]
            copy["finger"] = position["finger"]
            copy["position"] = position["position"]
            copy["fingeringReason"] = f"violin {position['string']} string, {_ordinal(position['position'])} position"
            label = f"{position['string']} string · " + ("open" if position["finger"] == 0 else f"finger {position['finger']}")
            copy["instrumentFingering"] = f"{label} · {_ordinal(position['position'])} position"
        else:
            copy["instrumentFingering"] = "Outside the violin range" if midi is not None else ""
        updated.append(copy)
    return updated


FLUTE_BASE: dict[int, tuple[list[str], str]] = {
    0: (["T", "L1", "L2", "L3", "R1", "R2", "R3", "C"], "T L1 L2 L3 | R1 R2 R3 + low C"),
    1: (["T", "L1", "L2", "L3", "R1", "R2", "R3", "C#"], "T L1 L2 L3 | R1 R2 R3 + low C#"),
    2: (["T", "L1", "L2", "L3", "R1", "R2", "R3"], "T L1 L2 L3 | R1 R2 R3"),
    3: (["T", "L1", "L2", "L3", "R1", "R2", "R3", "Eb"], "T L1 L2 L3 | R1 R2 R3 + Eb"),
    4: (["T", "L1", "L2", "L3", "R1", "R2", "Eb"], "T L1 L2 L3 | R1 R2 + Eb"),
    5: (["T", "L1", "L2", "L3", "R1", "Eb"], "T L1 L2 L3 | R1 + Eb"),
    6: (["T", "L1", "L2", "L3", "R3", "Eb"], "T L1 L2 L3 | R3 + Eb"),
    7: (["T", "L1", "L2", "L3", "Eb"], "T L1 L2 L3 + Eb"),
    8: (["T", "L1", "L2", "L3", "G#", "Eb"], "T L1 L2 L3 + G# + Eb"),
    9: (["T", "L1", "L2", "Eb"], "T L1 L2 + Eb"),
    10: (["T", "L1", "R1", "Eb"], "T L1 | R1 + Eb"),
    11: (["T", "L1", "Eb"], "T L1 + Eb"),
}

FLUTE_SPECIAL: dict[int, list[str]] = {
    72: ["L1", "Eb"],               # C5
    73: ["Eb"],                     # C#5
    74: ["T", "L2", "L3", "R1", "R2", "R3"],  # D5
    75: ["T", "L2", "L3", "R1", "R2", "R3", "Eb"],  # Eb5
    84: ["L1", "Eb"],               # C6
    85: ["Eb"],                     # C#6
    86: ["T", "L2", "L3", "R1", "R2", "R3"],  # D6
    87: ["T", "L1", "L2", "L3", "G#", "R1", "R2", "R3", "Eb"],  # Eb6
    88: ["T", "L1", "L2", "R1", "R2", "Eb"],  # E6
    89: ["T", "L1", "L3", "R1", "Eb"],  # F6
    90: ["T", "L1", "L3", "R3", "Eb"],  # F#6
    91: ["L1", "L2", "L3", "Eb"],  # G6, thumb off
    92: ["L2", "L3", "G#", "Eb"],  # G#6, thumb off
    93: ["T", "L2", "R1", "Eb"],  # A6
    94: ["T", "R1"],  # Bb6
    95: ["T", "L1", "L3"],  # B6
    96: ["L1", "L2", "L3", "G#", "R1"],  # C7, thumb off, no Eb
}

PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def _flute_label(tokens: list[str]) -> str:
    left = [token for token in tokens if token in {"L1", "L2", "L3"}]
    right = [token for token in tokens if token in {"R1", "R2", "R3"}]
    extra = [token for token in tokens if token not in {"T", "L1", "L2", "L3", "R1", "R2", "R3"}]
    parts: list[str] = []
    upper = (("T " if "T" in tokens else "") + " ".join(left)).strip()
    if upper:
        parts.append(upper)
    if right:
        parts.append(" ".join(right))
    label = " | ".join(parts) if left or right else ""
    if extra:
        joined = " + ".join("low " + token if token in {"C", "C#"} else token for token in extra)
        label = f"{label} + {joined}" if label else joined
    return label


def flute_fingering(midi: int) -> dict[str, Any] | None:
    """Return key tokens and a short label for one flute note (C4-C7)."""
    if midi < FLUTE_RANGE[0] or midi > FLUTE_RANGE[1]:
        return None
    if midi in FLUTE_SPECIAL:
        tokens = list(FLUTE_SPECIAL[midi])
    else:
        pitch_class = midi % 12
        tokens = list(FLUTE_BASE[pitch_class][0])
    return {
        "midi": midi,
        "pitch": f"{PITCH_NAMES[midi % 12]}{midi // 12 - 1}",
        "keys": tokens,
        "label": _flute_label(tokens),
    }


def assign_flute_fingering(notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    updated: list[dict[str, Any]] = []
    for note in notes:
        copy = dict(note)
        copy["finger"] = ""
        copy["string"] = ""
        copy["fret"] = None
        copy["position"] = None
        copy["fingeringReason"] = ""
        midi = note_midi(copy)
        fingering = flute_fingering(midi) if midi is not None else None
        if fingering:
            copy["instrumentFingering"] = fingering["label"]
            copy["fluteFingering"] = fingering["keys"]
            copy["fingeringReason"] = "flute key chart"
        else:
            copy["instrumentFingering"] = "Outside the flute range" if midi is not None else ""
            copy["fluteFingering"] = []
        updated.append(copy)
    return updated


def clear_piano_fingering(notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    updated: list[dict[str, Any]] = []
    for note in notes:
        copy = dict(note)
        copy["finger"] = ""
        copy["fingeringReason"] = ""
        copy["instrumentFingering"] = ""
        copy["string"] = ""
        copy["fret"] = None
        copy["position"] = None
        copy["fluteFingering"] = []
        updated.append(copy)
    return updated


def apply_instrument_fingering(notes: list[dict[str, Any]], instrument: str, *, tuning: str | None = "standard", capo: int = 0) -> list[dict[str, Any]]:
    """Apply the right fingering model for an instrument and clear piano data."""
    name = str(instrument or "Piano")
    if name == "Guitar":
        return assign_guitar_fingering(notes, tuning, capo)
    if name == "Violin":
        return assign_violin_fingering(notes)
    if name == "Flute":
        return assign_flute_fingering(notes)
    if name == "Piano":
        return [dict(note) for note in notes]
    return clear_piano_fingering(notes)


__all__ = [
    "FLUTE_RANGE",
    "GUITAR_TUNINGS",
    "VIOLIN_RANGE",
    "VIOLIN_STRINGS",
    "apply_instrument_fingering",
    "assign_flute_fingering",
    "assign_guitar_fingering",
    "assign_violin_fingering",
    "clear_piano_fingering",
    "flute_fingering",
    "guitar_note_position",
    "guitar_open_midis",
    "midi_from_pitch",
    "normalize_tuning",
    "violin_note_position",
]
