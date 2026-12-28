"""Guess the main instrument of a performance from transcribed note events.

The detector works on note events from Basic Pitch (start, end, MIDI pitch).
It uses register, range, polyphony, note length, and the top melodic voice.
The result is an estimate with a confidence value. It is not a trained
classifier and it does not separate a mix into stems. For a full mix it names
the likely lead instrument from the upper melodic voice.
"""

from __future__ import annotations

import math
from statistics import median
from typing import Any, Iterable

INSTRUMENTS = ("Piano", "Guitar", "Violin", "Flute")
ANALYSIS_INSTRUMENTS = ("Auto",) + INSTRUMENTS + ("Other",)
PLAYBACK_SOUNDS = ("Piano", "Guitar", "Violin", "Flute", "Synth")


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def _number(value: Any, default: float = 0.0) -> float:
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return default
    return parsed if math.isfinite(parsed) else default


def _normalize_events(events: Iterable[Any]) -> list[dict[str, float]]:
    output: list[dict[str, float]] = []
    for item in events or []:
        if isinstance(item, dict):
            pitch = item.get("pitch", item.get("midi"))
            start = item.get("start", 0.0)
            end = item.get("end")
            duration = item.get("duration")
            if end is None:
                end = _number(start) + max(0.01, _number(duration, 0.25))
        elif isinstance(item, (list, tuple)) and len(item) >= 3:
            start, end, pitch = item[0], item[1], item[2]
        else:
            continue
        try:
            midi = int(round(float(pitch)))
        except (TypeError, ValueError):
            continue
        if midi < 0 or midi > 127:
            continue
        start_value = max(0.0, _number(start))
        end_value = max(start_value + 0.01, _number(end, start_value + 0.25))
        output.append({
            "start": start_value,
            "end": end_value,
            "pitch": float(midi),
            "duration": end_value - start_value,
        })
    output.sort(key=lambda event: event["start"])
    return output


def _texture(events: list[dict[str, float]]) -> dict[str, float]:
    if not events:
        return {"span": 1.0, "mean_polyphony": 0.0, "poly_time_share": 0.0, "multi_time_share": 0.0, "max_polyphony": 0}
    span = max(event["end"] for event in events) - min(event["start"] for event in events)
    span = max(span, 0.01)
    points: list[tuple[float, int]] = []
    for event in events:
        points.append((event["start"], 1))
        points.append((event["end"], -1))
    points.sort(key=lambda point: (point[0], point[1]))
    active = 0
    previous = points[0][0]
    area = 0.0
    poly_area = 0.0
    multi_area = 0.0
    max_polyphony = 0
    for position, delta in points:
        if position > previous:
            width = position - previous
            area += width * active
            if active >= 2:
                poly_area += width
            if active >= 3:
                multi_area += width
        active += delta
        max_polyphony = max(max_polyphony, active)
        previous = position
    return {
        "span": span,
        "mean_polyphony": area / span,
        "poly_time_share": poly_area / span,
        "multi_time_share": multi_area / span,
        "max_polyphony": float(max_polyphony),
    }


def _lead_voice(events: list[dict[str, float]]) -> list[int]:
    """Pick the highest note in each short time window. This is the melody line."""
    if not events:
        return []
    window = 0.25
    buckets: dict[int, int] = {}
    for event in events:
        key = int(round(event["start"] / window))
        pitch = int(event["pitch"])
        if key not in buckets or pitch > buckets[key]:
            buckets[key] = pitch
    return [buckets[key] for key in sorted(buckets)]


def _softmax(scores: dict[str, float], temperature: float = 0.36) -> dict[str, float]:
    top = max(scores.values())
    weights = {name: math.exp((score - top) / temperature) for name, score in scores.items()}
    total = sum(weights.values()) or 1.0
    return {name: value / total for name, value in weights.items()}


def detect_instrument(events: Iterable[Any]) -> dict[str, Any]:
    """Return the likely instrument, confidence, and a lead guess for a mix.

    ``events`` can be dicts with ``start``, ``end``, ``pitch`` (or ``midi``)
    and an optional ``duration``. Tuples of ``(start, end, pitch)`` work too.
    """
    normalized = _normalize_events(events)
    if not normalized:
        return {
            "instrument": "Piano",
            "leadInstrument": "Piano",
            "confidence": 0.0,
            "isMix": False,
            "label": "No instrument guess was possible.",
            "candidates": [],
            "features": {},
        }

    pitches = sorted(int(event["pitch"]) for event in normalized)
    count = len(pitches)
    pitch_min = pitches[0]
    pitch_max = pitches[-1]
    pitch_median = float(median(pitches))
    p10 = float(pitches[max(0, int(count * 0.10))])
    p90 = float(pitches[min(count - 1, int(count * 0.90))])
    span = pitch_max - pitch_min

    texture = _texture(normalized)
    total_duration = sum(event["duration"] for event in normalized)
    mean_duration = total_duration / count
    low_share = sum(1 for pitch in pitches if pitch < 48) / count
    mid_low_share = sum(1 for pitch in pitches if 40 <= pitch < 60) / count
    high_share = sum(1 for pitch in pitches if pitch >= 72) / count
    very_high_share = sum(1 for pitch in pitches if pitch >= 79) / count
    poly_share = _clamp(texture["poly_time_share"])
    multi_share = _clamp(texture["multi_time_share"])
    single_line = 1.0 - poly_share
    sustain = _clamp((mean_duration - 0.20) / 0.90)
    pluck = 1.0 - sustain

    lead_pitches = _lead_voice(normalized)
    lead_median = float(median(lead_pitches))
    lead_p10 = float(sorted(lead_pitches)[max(0, int(len(lead_pitches) * 0.10))])
    lead_p90 = float(sorted(lead_pitches)[min(len(lead_pitches) - 1, int(len(lead_pitches) * 0.90))])
    lead_span = lead_p90 - lead_p10

    # A dense texture is treated as a full mix. The lead instrument is guessed
    # from the upper melodic voice rather than from the whole texture.
    dense_texture = texture["mean_polyphony"] >= 2.0 or poly_share >= 0.70
    high_lead = lead_p90 >= 76 and lead_median >= 69
    # A full mix needs both a dense backing and a high melodic lead. A solo
    # piano chord passage is dense too, but its top voice stays in the middle.
    is_mix = high_lead and (
        dense_texture
        or texture["mean_polyphony"] >= 4.0
        or (texture["max_polyphony"] >= 5 and texture["mean_polyphony"] >= 3.0)
    )

    scores: dict[str, float] = {}
    scores["Piano"] = (
        0.95
        + 0.75 * low_share
        + 0.55 * _clamp((span - 24) / 36)
        + 0.85 * poly_share
        + 0.35 * multi_share
        + (0.20 if texture["max_polyphony"] >= 4 else 0.0)
        - (0.85 if pitch_min >= 55 and poly_share < 0.15 else 0.0)
        + (0.30 if span >= 48 else 0.0)
        - (0.75 if pitch_max <= 67 and pluck > 0.55 and pitch_min >= 40 else 0.0)
    )
    scores["Guitar"] = (
        0.35
        + (0.85 if pitch_min >= 40 and pitch_max <= 88 else -0.35)
        + 0.70 * mid_low_share
        + 0.50 * poly_share
        + 0.55 * pluck
        + 0.35 * _clamp((span - 12) / 30)
        + (0.50 if pitch_max <= 76 and pitch_min >= 40 and pluck > 0.55 else 0.0)
        + (0.45 if poly_share >= 0.70 and pitch_min >= 40 and pitch_max <= 80 else 0.0)
        - (1.25 if pitch_min < 40 else 0.0)
        - (0.90 if pitch_max > 90 else 0.0)
        - (0.45 if low_share > 0.35 else 0.0)
    )
    scores["Violin"] = (
        0.25
        + (0.95 if pitch_min >= 55 and pitch_max <= 103 else -0.60)
        + 0.70 * high_share
        + 0.60 * sustain
        + 0.75 * single_line
        + (0.40 if pitch_max >= 84 else 0.0)
        + (0.45 if pitch_min < 72 else 0.0)
        - (1.10 if pitch_min < 55 else 0.0)
        - (0.55 if low_share > 0.18 else 0.0)
    )
    scores["Flute"] = (
        0.20
        + (1.05 if pitch_min >= 60 else -1.20)
        + 0.70 * high_share
        + 0.80 * single_line
        + 0.55 * sustain
        + 0.45 * _clamp((pitch_median - 64) / 12)
        - (0.30 if pitch_min < 70 else 0.0)
        - (0.65 if very_high_share > 0.75 and pitch_median > 86 else 0.0)
    )

    if is_mix:
        # Decide the lead instrument from the top melodic line.
        if lead_p10 < 62:
            lead = "Violin"
        elif lead_median >= 79 and lead_p10 >= 72:
            lead = "Flute"
        elif lead_span >= 14 and lead_median < 79:
            lead = "Violin"
        elif lead_median >= 74:
            lead = "Violin" if lead_span >= 12 else "Flute"
        else:
            lead = "Piano" if poly_share >= 0.55 else "Flute"
        scores[lead] += 1.10
        scores["Guitar"] -= 0.20
    else:
        lead = max(scores, key=scores.get)

    probabilities = _softmax(scores)
    instrument = lead if is_mix else max(probabilities, key=probabilities.get)
    confidence = probabilities[instrument]
    if is_mix:
        # Judge confidence from the top melodic voice, not the backing texture.
        lead_confidence = 0.60
        if instrument == "Violin":
            lead_confidence += 0.12 if lead_p10 < 64 else 0.0
            lead_confidence += 0.10 if lead_span >= 14 else 0.0
            lead_confidence += 0.06 if lead_median < 78 else 0.0
        elif instrument == "Flute":
            lead_confidence += 0.12 if lead_p10 >= 72 else 0.0
            lead_confidence += 0.10 if lead_median >= 80 else 0.0
            lead_confidence += 0.06 if lead_span < 16 else 0.0
        elif instrument == "Piano":
            lead_confidence = 0.55
        confidence = max(0.50, min(0.92, lead_confidence))
    else:
        confidence = max(0.30, min(0.95, confidence))
    candidates = sorted(
        ({"instrument": name, "confidence": round(value, 4)} for name, value in probabilities.items()),
        key=lambda item: item["confidence"],
        reverse=True,
    )
    percent = int(round(confidence * 100))
    if is_mix:
        label = f"Lead instrument in a full mix: {instrument} · {percent}%"
    else:
        label = f"Likely instrument: {instrument} · {percent}%"

    features = {
        "noteCount": count,
        "minPitch": pitch_min,
        "maxPitch": pitch_max,
        "medianPitch": round(pitch_median, 2),
        "meanDuration": round(mean_duration, 3),
        "meanPolyphony": round(texture["mean_polyphony"], 3),
        "polyphonicShare": round(poly_share, 3),
        "multiNoteShare": round(multi_share, 3),
        "maxPolyphony": int(texture["max_polyphony"]),
        "lowShare": round(low_share, 3),
        "highShare": round(high_share, 3),
        "leadPitchMin": int(min(lead_pitches)),
        "leadPitchMax": int(max(lead_pitches)),
        "leadPitchMedian": round(lead_median, 2),
    }
    return {
        "instrument": instrument,
        "leadInstrument": lead if is_mix else instrument,
        "confidence": round(confidence, 2),
        "isMix": bool(is_mix),
        "label": label,
        "candidates": candidates,
        "features": features,
    }


def resolve_instrument(requested: str | None, detection: dict[str, Any] | None) -> str:
    """Use the requested instrument, or the detected one when requested is Auto."""
    value = str(requested or "").strip()
    if is_auto_instrument(value):
        guess = (detection or {}).get("leadInstrument") or (detection or {}).get("instrument") or "Piano"
        return guess if guess in INSTRUMENTS else "Piano"
    if value in ANALYSIS_INSTRUMENTS and value != "Auto":
        return value
    return "Piano"


def playback_sound_for(instrument: str) -> str:
    return instrument if instrument in PLAYBACK_SOUNDS else "Piano"


# Basic Pitch settings and sounding range per instrument. The MIDI ranges match
# RANGES in static/app.js and the fingering tables on the server.
# Every instrument keeps the original thresholds (0.5 onset, 0.35 frame, 58 ms
# minimum note length). Other threshold values were measured on the audio eval
# cases and did not raise the scores, so the old settings stay. The
# instrument-aware part is the sounding range used to reject notes.
TRANSCRIPTION_SETTINGS: dict[str, dict[str, Any]] = {
    "Piano": {"onsetThreshold": 0.5, "frameThreshold": 0.35, "minimumNoteLength": 58, "minMidi": 21, "maxMidi": 108, "rangeLabel": "A0 to C8"},
    "Guitar": {"onsetThreshold": 0.5, "frameThreshold": 0.35, "minimumNoteLength": 58, "minMidi": 40, "maxMidi": 88, "rangeLabel": "E2 to E6"},
    "Violin": {"onsetThreshold": 0.5, "frameThreshold": 0.35, "minimumNoteLength": 58, "minMidi": 55, "maxMidi": 103, "rangeLabel": "G3 to G7"},
    "Flute": {"onsetThreshold": 0.5, "frameThreshold": 0.35, "minimumNoteLength": 58, "minMidi": 60, "maxMidi": 96, "rangeLabel": "C4 to C7"},
    "Other": {"onsetThreshold": 0.5, "frameThreshold": 0.35, "minimumNoteLength": 58, "minMidi": 0, "maxMidi": 127, "rangeLabel": "full MIDI range"},
}
_AUTO_INSTRUMENT_NAMES = {"", "auto", "auto-detect", "detect"}


def transcription_settings(instrument: str | None) -> dict[str, Any]:
    """Return a copy of the Basic Pitch settings and note range for an instrument."""
    value = str(instrument or "").strip()
    if value in TRANSCRIPTION_SETTINGS:
        return dict(TRANSCRIPTION_SETTINGS[value])
    for name in TRANSCRIPTION_SETTINGS:
        if name.casefold() == value.casefold():
            return dict(TRANSCRIPTION_SETTINGS[name])
    return dict(TRANSCRIPTION_SETTINGS["Other"])


def is_auto_instrument(requested: str | None) -> bool:
    """True when the caller let Sonora pick the instrument."""
    return str(requested or "").strip().casefold() in _AUTO_INSTRUMENT_NAMES


def predict_settings_for(requested: str | None) -> dict[str, Any]:
    """Pick inference thresholds before the final instrument is known."""
    if is_auto_instrument(requested):
        return dict(TRANSCRIPTION_SETTINGS["Piano"])
    return transcription_settings(requested)


def note_in_range(instrument: str | None, midi_pitch: int) -> bool:
    settings = transcription_settings(instrument)
    return int(settings["minMidi"]) <= int(midi_pitch) <= int(settings["maxMidi"])


__all__ = [
    "ANALYSIS_INSTRUMENTS",
    "INSTRUMENTS",
    "PLAYBACK_SOUNDS",
    "TRANSCRIPTION_SETTINGS",
    "detect_instrument",
    "is_auto_instrument",
    "note_in_range",
    "playback_sound_for",
    "predict_settings_for",
    "resolve_instrument",
    "transcription_settings",
]
