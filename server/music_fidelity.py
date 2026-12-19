from __future__ import annotations

import math
from collections.abc import Iterable
from typing import Any

import numpy as np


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

_MAJOR_PROFILE = (6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88)
_MINOR_PROFILE = (6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17)
_NATURAL_PITCH_CLASSES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
_SHARP_ORDER = ("F", "C", "G", "D", "A", "E", "B")
_FLAT_ORDER = ("B", "E", "A", "D", "G", "C", "F")


def _nearest_grid(value: float, steps: tuple[tuple[float, str | None], ...]) -> tuple[float, str | None, float]:
    candidates = []
    for step, tuplet in steps:
        snapped = round(value / step) * step
        candidates.append((abs(value - snapped), tuplet is not None, snapped, tuplet))
    error, _is_tuplet, snapped, tuplet = min(candidates, key=lambda item: (item[0], item[1]))
    return snapped, tuplet, error


def quantize_note(start_beats: float, end_beats: float) -> tuple[float, float, str | None]:
    """Snap events to common binary or triplet grids without flattening triplets."""
    if not math.isfinite(start_beats) or not math.isfinite(end_beats):
        raise ValueError("Note times must be finite.")
    start = max(0.0, start_beats)
    duration = max(0.0625, end_beats - start)
    binary_start_steps = ((0.25, None),)
    binary_duration_steps = ((0.25, None), (0.125, None))
    triplet_steps = ((1 / 3, "3:2"), (1 / 6, "6:4"))
    start_binary, _, start_binary_error = _nearest_grid(start, binary_start_steps)
    start_triplet, _, start_triplet_error = _nearest_grid(start, triplet_steps)
    start_grid = (
        start_triplet
        if start_triplet_error <= 0.035 and start_binary_error > start_triplet_error + 0.02
        else start_binary
    )
    duration_binary, _, duration_binary_error = _nearest_grid(duration, binary_duration_steps)
    duration_triplet, tuplet, duration_triplet_error = _nearest_grid(duration, triplet_steps)
    if duration_triplet_error <= 0.035 and duration_binary_error > duration_triplet_error + 0.02:
        quantized_duration = duration_triplet
    else:
        quantized_duration = duration_binary
        tuplet = None
    return round(start_grid, 6), round(max(0.0625, quantized_duration), 6), tuplet


def estimate_key(events: Iterable[dict[str, Any]]) -> tuple[str, float]:
    """Estimate a major/minor key from duration-weighted MIDI pitch classes."""
    histogram = [0.0] * 12
    for event in events:
        try:
            pitch = int(event["pitch"])
            duration = max(0.0, float(event.get("end", 0)) - float(event.get("start", 0)))
        except (KeyError, TypeError, ValueError):
            continue
        if 0 <= pitch <= 127 and math.isfinite(duration):
            histogram[pitch % 12] += max(duration, 0.05)
    if sum(histogram) <= 0:
        return "C major", 0.0
    mean = sum(histogram) / 12
    centered = [value - mean for value in histogram]
    norm = math.sqrt(sum(value * value for value in centered))
    if norm <= 1e-12:
        return "C major", 0.0

    scores: list[tuple[float, str]] = []
    for mode, profile in (("major", _MAJOR_PROFILE), ("minor", _MINOR_PROFILE)):
        profile_mean = sum(profile) / 12
        centered_profile = [value - profile_mean for value in profile]
        profile_norm = math.sqrt(sum(value * value for value in centered_profile))
        for tonic in range(12):
            score = sum(
                centered[pitch_class] * centered_profile[(pitch_class - tonic) % 12]
                for pitch_class in range(12)
            ) / (norm * profile_norm)
            relative_major = (tonic + (3 if mode == "minor" else 0)) % 12
            fifths = (relative_major * 7) % 12
            fifths = fifths if fifths <= 6 else fifths - 12
            key = KEY_NAMES.get((fifths, mode), "C major")
            scores.append((score, key))
    scores.sort(reverse=True)
    confidence = max(0.0, min(1.0, (scores[0][0] - scores[1][0]) * 4))
    return scores[0][1], round(confidence, 4)


def spell_midi_pitch(midi_pitch: int, key: str) -> str:
    """Spell a MIDI pitch with accidentals appropriate to the estimated key."""
    fifths, _mode = next(
        ((count, mode) for (count, mode), name in KEY_NAMES.items() if name == key),
        (0, "major"),
    )
    signature = {step: 0 for step in _NATURAL_PITCH_CLASSES}
    order = _SHARP_ORDER if fifths > 0 else _FLAT_ORDER
    alteration = 1 if fifths > 0 else -1
    for step in order[:abs(fifths)]:
        signature[step] = alteration

    candidates = []
    for step, natural_pitch in _NATURAL_PITCH_CLASSES.items():
        for accidental in range(-2, 3):
            if (natural_pitch + accidental) % 12 != midi_pitch % 12:
                continue
            octave = (midi_pitch - natural_pitch - accidental) // 12 - 1
            candidates.append((
                accidental != signature[step],
                fifths < 0 and accidental > 0 or fifths >= 0 and accidental < 0,
                abs(accidental),
                "CDEFGAB".index(step),
                f"{step}{'#' * accidental if accidental > 0 else 'b' * -accidental if accidental < 0 else ''}{octave}",
            ))
    return min(candidates)[-1]


def _onset_strength_from_events(events: Iterable[dict[str, Any]], sample_rate: int = 22050, hop_size: int = 256) -> np.ndarray:
    """Build a coarse onset-strength curve from detected note onsets.

    Returns a float array indexed by frame; values are non-negative. Each
    onset contributes its ``strength`` when present, otherwise 1.0.
    """
    onset_times: list[float] = []
    strengths: list[float] = []
    for event in events:
        try:
            start = float(event.get("start", 0))
        except (TypeError, ValueError):
            continue
        if math.isfinite(start) and start >= 0:
            onset_times.append(start)
            try:
                strengths.append(max(0.0, float(event.get("strength", 1.0))))
            except (TypeError, ValueError):
                strengths.append(1.0)
    if not onset_times:
        return np.zeros(1, dtype=float)
    duration = max(onset_times) + 1.0
    n_frames = int(math.ceil(duration * sample_rate / hop_size)) + 1
    curve = np.zeros(n_frames, dtype=float)
    for start, strength in zip(onset_times, strengths):
        frame = int(start * sample_rate / hop_size)
        if 0 <= frame < n_frames:
            curve[frame] += strength
    # Light smoothing so nearby onsets form a single blob.
    kernel = np.array([0.25, 0.5, 0.25])
    if curve.size >= 3:
        curve = np.convolve(curve, kernel, mode="same")
    return curve


def estimate_tempo(events: Iterable[dict[str, Any]], sample_rate: int = 22050, hop_size: int = 256, min_bpm: int = 40, max_bpm: int = 220) -> tuple[int, float]:
    """Estimate tempo in BPM from note onsets.

    Uses inter-onset intervals as the primary estimate (robust to octave
    errors), confirmed by autocorrelation of the onset-strength curve.
    Returns (tempo_bpm, confidence). Confidence is 0..1 and reflects how
    strongly the dominant periodicity stands out from the rest of the curve.
    """
    curve = _onset_strength_from_events(events, sample_rate, hop_size)
    if curve.size < 4:
        return 120, 0.0

    onset_times: list[float] = []
    for event in events:
        try:
            start = float(event.get("start", 0))
        except (TypeError, ValueError):
            continue
        if math.isfinite(start) and start >= 0:
            onset_times.append(start)
    onset_times.sort()

    # Primary estimate: median inter-onset interval, snapped to musical tempos.
    intervals = [
        onset_times[i + 1] - onset_times[i]
        for i in range(len(onset_times) - 1)
        if onset_times[i + 1] > onset_times[i]
    ]
    candidate_tempos: list[int] = []
    median_interval = 0.0
    if intervals:
        median_interval = float(np.median(intervals))
        if median_interval > 0:
            bpm_from_interval = 60.0 / median_interval
            # A note every beat is most common; consider half/double too.
            for factor in (0.5, 1.0, 2.0):
                bpm = bpm_from_interval * factor
                if min_bpm <= bpm <= max_bpm:
                    candidate_tempos.append(int(round(bpm)))

    # Confirm with autocorrelation; add candidate tempos at bar/beat lags.
    curve_centered = curve - curve.mean()
    energy = float(np.dot(curve_centered, curve_centered))
    n = curve.size
    seconds_per_frame = hop_size / sample_rate
    if energy > 1e-9:
        fft = np.fft.rfft(curve_centered, n=2 * n)
        autocorr = np.fft.irfft(fft * np.conj(fft), n=2 * n)[:n]
        autocorr = autocorr / (energy + 1e-9)
        for lag in range(1, n):
            period_seconds = lag * seconds_per_frame
            if period_seconds <= 0:
                continue
            bpm = 60.0 / period_seconds
            if not (min_bpm <= bpm <= max_bpm):
                continue
            candidate_tempos.append(int(round(bpm)))
    else:
        autocorr = np.zeros(n, dtype=float)

    if not candidate_tempos:
        return 120, 0.0

    # Score each candidate tempo: interval match plus autocorrelation
    # confirmation, with a small bonus for higher tempos to break octave ties.
    best_tempo = 120
    best_score = -1.0
    scored: list[tuple[float, int]] = []
    for bpm in set(candidate_tempos):
        score = 0.0
        if intervals and median_interval > 0:
            interval_score = 1.0 / (1.0 + abs(60.0 / bpm - median_interval) * 4)
            score += interval_score * 0.6
        lag = int(round(60.0 / bpm / seconds_per_frame))
        if 1 <= lag < n:
            score += float(autocorr[lag]) * 0.4
        score *= 1.0 + 0.15 * (max_bpm - bpm) / (max_bpm - min_bpm)
        scored.append((score, bpm))
        if score > best_score:
            best_score = score
            best_tempo = bpm

    # Confidence: separation between best and second-best candidate.
    scored.sort(reverse=True)
    if len(scored) >= 2 and scored[0][0] > 0:
        confidence = max(0.0, min(1.0, (scored[0][0] - scored[1][0]) / (scored[0][0] + 1e-9)))
    else:
        confidence = 0.5 if scored else 0.0
    return best_tempo, round(confidence, 4)


def estimate_meter(events: Iterable[dict[str, Any]], tempo_bpm: int, sample_rate: int = 22050, hop_size: int = 256) -> tuple[str, float]:
    """Estimate the time signature (meter) from note onsets and tempo.

    Returns (meter_string, confidence). Tries common meters (2/4, 3/4, 4/4,
    6/8). For each candidate, the onset-strength curve is folded at the bar
    length and compared against an ideal downbeat template. The best-matching
    meter is returned. Confidence is 0..1.
    """
    curve = _onset_strength_from_events(events, sample_rate, hop_size)
    if curve.size < 8:
        return "4/4", 0.0

    seconds_per_frame = hop_size / sample_rate

    # Ideal downbeat templates: relative onset strength expected at each beat
    # position within a bar. Higher values at strong beats.
    templates = {
        "2/4": [1.0, 0.3],
        "3/4": [1.0, 0.3, 0.3],
        "4/4": [1.0, 0.3, 0.6, 0.3],
        "6/8": [1.0, 0.3, 0.3, 0.6, 0.3, 0.3],
    }
    candidate_order = ["2/4", "3/4", "4/4", "6/8"]

    best_meter = "4/4"
    best_score = -1.0
    for label in candidate_order:
        template = templates[label]
        numerator = len(template)
        denominator = 4 if label != "6/8" else 8
        seconds_per_beat = 60.0 / tempo_bpm
        seconds_per_bar = numerator * seconds_per_beat * (4 / denominator)
        frames_per_bar = seconds_per_bar / seconds_per_frame
        if frames_per_bar < 2:
            continue

        # Fold the curve at the bar length.
        n_bars = int(curve.size // frames_per_bar)
        if n_bars < 1:
            continue
        bar_len = int(round(frames_per_bar))
        folded = np.zeros(bar_len, dtype=float)
        counts = np.zeros(bar_len, dtype=float)
        for bar in range(n_bars):
            start = bar * bar_len
            end = min((bar + 1) * bar_len, curve.size)
            segment = curve[start:end]
            folded[: len(segment)] += segment
            counts[: len(segment)] += 1.0
        counts[counts == 0] = 1.0
        folded = folded / counts

        # Resample to one energy value per beat position.
        beat_positions = np.linspace(0, bar_len - 1, numerator)
        beat_energies = np.array(
            [float(np.interp(pos, np.arange(bar_len), folded)) for pos in beat_positions]
        )

        # Correlate with the template (centered). Weight by bar length so a
        # longer meter is not unfairly beaten by a shorter divisor when the
        # correlation strengths are similar.
        t = np.array(template, dtype=float)
        t_centered = t - t.mean()
        e_centered = beat_energies - beat_energies.mean()
        denom = math.sqrt(float(np.dot(t_centered, t_centered)) * float(np.dot(e_centered, e_centered)) + 1e-9)
        score = float(np.dot(t_centered, e_centered)) / denom
        # Longer meters carry more structural information; reward them
        # slightly so 4/4 beats 2/4 when both correlate similarly.
        score *= 1.0 + 0.05 * numerator
        if score > best_score:
            best_score = score
            best_meter = label

    confidence = max(0.0, min(1.0, abs(best_score)))
    return best_meter, round(confidence, 4)
