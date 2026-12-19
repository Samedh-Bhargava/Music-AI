"""Intelligent left-hand / right-hand assignment for piano scores.

Hand assignment is deliberately *not* based on pitch alone. It weighs staff
identity, register, voice, chord position, melodic line continuity, and hand
movement, so that a low right-hand melody and a high left-hand accompaniment
are still labelled correctly.

The engine returns a recommendation per note plus a short explanation of the
main reasons, so the editor can show why a hand was chosen and the user can
override any of it.
"""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Any


# MIDI note numbers of the piano's playable range (A0..C8).
PIANO_LOW = 21
PIANO_HIGH = 108

# Register split used when the score carries no staff information. Chosen at
# middle C so that a single-staff melody sitting on the treble side reads as
# right hand and bass-clef material reads as left hand.
MIDDLE_C = 60

# A hand may be shared by both hands when two notes sound together in the
# same register and the score gives no other clue.
BOTH = "B"


def _midi(pitch: str) -> int | None:
    """Parse a spelled pitch like 'C#4' or 'Bb3' into a MIDI number."""
    if not isinstance(pitch, str):
        return None
    text = pitch.strip()
    if len(text) < 2:
        return None
    step = text[0].upper()
    base = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}.get(step)
    if base is None:
        return None
    index = 1
    alter = 0
    while index < len(text) and text[index] in "#b":
        alter += 1 if text[index] == "#" else -1
        index += 1
    octave_text = text[index:]
    if not octave_text or not (octave_text.lstrip("-").isdigit()):
        return None
    midi = (int(octave_text) + 1) * 12 + base + alter
    return midi if 0 <= midi <= 127 else None


def _staff_number(note: dict[str, Any]) -> str:
    return str(note.get("staffNumber") or note.get("staff") or "").strip()


def _voice(note: dict[str, Any]) -> str:
    return str(note.get("voice") or "").strip()


def _timing(note: dict[str, Any]) -> tuple[int, float]:
    return int(note.get("measure", 1) or 1), float(note.get("beat", 0) or 0)


def _chord_groups(notes: list[dict[str, Any]]) -> dict[int, list[dict[str, Any]]]:
    """Group notes that start together into simultaneous events."""
    groups: dict[tuple[int, float, str, str], list[dict[str, Any]]] = defaultdict(list)
    for note in notes:
        key = (int(note.get("measure", 1) or 1), round(float(note.get("beat", 0) or 0), 4), _voice(note), _staff_number(note))
        groups[key].append(note)
    result: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for index, (_, members) in enumerate(sorted(groups.items(), key=lambda item: item[0])):
        for member in members:
            member["_chordIndex"] = index
            member["_chordSize"] = len(members)
            result[index].append(member)
    return result


def assign_hands(notes: list[dict[str, Any]], *, respect_existing: bool = True) -> dict[str, Any]:
    """Assign a hand to every note.

    Parameters
    ----------
    notes:
        Score notes. Each note may carry ``staffNumber``/``staff``, ``voice``,
        ``hand`` and ``part`` metadata.
    respect_existing:
        When True (default) an explicit hand on a note is treated as a strong
        hint but may still be overridden if the surrounding context clearly
        contradicts it. Pass False to ignore existing hands entirely.

    Returns
    -------
    dict with ``assignments`` (list of ``{id, hand, reason, confidence}``),
    ``handPositions`` (suggested hand-position changes) and ``crossings``.
    """
    working = [dict(note) for note in notes]
    if not working:
        return {"assignments": [], "handPositions": [], "crossings": []}

    for index, note in enumerate(working):
        note["_index"] = index
        note["_midi"] = _midi(str(note.get("pitch", "")))

    chord_groups = _chord_groups(working)
    chords = list(chord_groups.values())

    # --- Step 1: per-note evidence score for each hand. --------------------
    # A positive score argues for the right hand, negative for the left.
    evidence: list[float] = []
    reasons: list[str] = []

    # Establish the score-wide register split when there is no staff data.
    split = _infer_register_split(working)

    for note in working:
        midi = note.get("_midi")
        score = 0.0
        reason = ""
        staff = _staff_number(note)

        if staff in {"1", "2"}:
            # Explicit staff identity is the strongest signal available.
            if staff == "2":
                score -= 8.0
                reason = "lower staff (staff 2)"
            else:
                score += 8.0
                reason = "upper staff (staff 1)"
        elif midi is not None:
            if midi >= split:
                score += 3.0
                reason = f"treble register ({note['pitch']})"
            else:
                score -= 3.0
                reason = f"bass register ({note['pitch']})"

        if note.get("hand") in {"R", "L"} and respect_existing:
            # An explicit hand is a hint, not a verdict; a large evidence
            # gap still wins so cross-hand pieces are labelled correctly.
            hint = 2.5 if note["hand"] == "R" else -2.5
            if abs(score) >= 4.0:
                score = score + math.copysign(min(abs(hint), abs(score) * 0.25), hint)
                reason = f"{reason}; keeps existing {note['hand']} hand" if reason else f"keeps existing {note['hand']} hand"
            else:
                score += hint
                reason = f"{reason}; existing {note['hand']} hand" if reason else f"existing {note['hand']} hand"

        evidence.append(score)
        reasons.append(reason)

    # --- Step 2: voice continuity within a staff. ---------------------------
    # The voice that carries the prevailing melodic line in each staff keeps
    # that staff's hand, unless the register strongly disagrees.
    voice_scores = _voice_continuity_scores(working, evidence)
    for index, delta in voice_scores.items():
        evidence[index] += delta
        if abs(delta) >= 0.75:
            reasons[index] = (
                f"{reasons[index]}; main melodic voice"
                if reasons[index]
                else "main melodic voice"
            )

    # --- Step 3: simultaneous-note consistency. -----------------------------
    # Two notes sounding together should not be split between hands unless
    # the split is a comfortable register separation.
    for members in chords:
        if len(members) < 2:
            continue
        scored = [(evidence[member["_index"]], member) for member in members]
        positives = [item for item in scored if item[0] > 0]
        negatives = [item for item in scored if item[0] < 0]
        if positives and negatives:
            # Mixed evidence: decide by the strongest signal and align the rest
            # unless the register gap is large (a genuine hand split).
            strongest = max(scored, key=lambda item: abs(item[0]))
            winner = "R" if strongest[0] > 0 else "L"
            for value, member in scored:
                midi = member.get("_midi")
                if midi is None:
                    continue
                anchor = strongest[1].get("_midi")
                if anchor is not None and abs(midi - anchor) > 9:
                    continue  # far enough apart to be a real hand split
                target = 1.5 if winner == "R" else -1.5
                evidence[member["_index"]] = target
                reasons[member["_index"]] = f"{reasons[member['_index']]}; grouped with chord" if reasons[member["_index"]] else "grouped with chord"

    # --- Step 4: resolve to a concrete hand. --------------------------------
    assignments: list[dict[str, Any]] = []
    for note in working:
        score = evidence[note["_index"]]
        if abs(score) < 0.5:
            hand = _fallback_hand(note)
            reason = "default hand (no clear signal)"
        else:
            hand = "R" if score > 0 else "L"
            reason = reasons[note["_index"]] or ("treble register" if score > 0 else "bass register")
        confidence = min(1.0, 0.45 + abs(score) / 12.0)
        assignments.append({
            "id": note.get("id"),
            "index": note["_index"],
            "hand": hand,
            "reason": reason,
            "confidence": round(confidence, 3),
        })

    hand_positions = _hand_positions(working, assignments)
    crossings = _detect_crossings(working, assignments)
    return {
        "assignments": assignments,
        "handPositions": hand_positions,
        "crossings": crossings,
    }


def _infer_register_split(notes: list[dict[str, Any]]) -> int:
    """Pick the pitch boundary separating hands for scores without staves."""
    midis = sorted(
        note["_midi"] for note in notes if note.get("_midi") is not None
    )
    if not midis:
        return MIDDLE_C
    # Use a robust midpoint between the lowest and highest pitches but keep it
    # near middle C so a single-register melody still reads sensibly.
    low, high = midis[0], midis[-1]
    if high - low < 12:
        return MIDDLE_C
    midpoint = (low + high) // 2
    return max(MIDDLE_C - 7, min(MIDDLE_C + 7, midpoint))


def _voice_continuity_scores(notes: list[dict[str, Any]], evidence: list[float]) -> dict[int, float]:
    """Boost the voice that carries the main line in each staff/voice group."""
    groups: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for note in notes:
        groups[(_staff_number(note), _voice(note))].append(note)

    scores: dict[int, float] = {}
    for (staff, voice), members in groups.items():
        if len(members) < 2:
            continue
        # A melodic line mostly moves by step or small leaps rather than
        # repeating the same pitch many times.
        pitches = [member.get("_midi") for member in members if member.get("_midi") is not None]
        if len(pitches) < 2:
            continue
        intervals = [abs(pitches[i + 1] - pitches[i]) for i in range(len(pitches) - 1)]
        steps = sum(1 for value in intervals if value <= 3)
        leaps = sum(1 for value in intervals if value > 7)
        repetitions = sum(1 for value in intervals if value == 0)
        melodic = steps + max(0, 2 - leaps) - repetitions
        if melodic <= 0:
            continue
        strength = min(2.0, melodic * 0.35)
        # Align the boost with the group's existing evidence sign.
        group_score = sum(evidence[member["_index"]] for member in members)
        if abs(group_score) < 0.5:
            continue
        direction = 1.0 if group_score > 0 else -1.0
        for member in members:
            scores[member["_index"]] = scores.get(member["_index"], 0.0) + direction * strength
    return scores


def _fallback_hand(note: dict[str, Any]) -> str:
    midi = note.get("_midi")
    if midi is None:
        return "R"
    return "R" if midi >= MIDDLE_C else "L"


def _hand_positions(notes: list[dict[str, Any]], assignments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Suggest hand-position changes and the direction of each move."""
    by_index = {item["index"]: item["hand"] for item in assignments}
    positions: list[dict[str, Any]] = []
    last_midi: dict[str, int] = {}
    last_measure: dict[str, int] = {}
    for note in sorted(notes, key=lambda item: (item["measure"], item["beat"], item["_index"])):
        hand = by_index.get(note["_index"], "R")
        midi = note.get("_midi")
        if midi is None:
            continue
        measure, beat = _timing(note)
        previous = last_midi.get(hand)
        if previous is not None:
            distance = midi - previous
            # A move is worth reporting when the hand shifts a third or more,
            # regardless of whether the shift happens within or across measures.
            if abs(distance) >= 4:
                direction = "up" if distance > 0 else "down"
                positions.append({
                    "hand": hand,
                    "measure": measure,
                    "beat": round(beat, 3),
                    "direction": direction,
                    "distance": distance,
                    "fromPitch": midi - distance,
                    "toPitch": midi,
                    "crossing": False,
                })
        last_midi[hand] = midi
        last_measure[hand] = measure
    return positions


def _detect_crossings(notes: list[dict[str, Any]], assignments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Report moments where the two hands swap register."""
    by_index = {item["index"]: item["hand"] for item in assignments}
    crossings: list[dict[str, Any]] = []
    previous: dict[str, int] = {}
    for note in sorted(notes, key=lambda item: (item["measure"], item["beat"], item["_index"])):
        hand = by_index.get(note["_index"], "R")
        midi = note.get("_midi")
        if midi is None:
            continue
        other = "L" if hand == "R" else "R"
        if other in previous and hand in previous:
            if previous[hand] < previous[other] and midi > previous[other]:
                crossings.append({
                    "measure": int(note.get("measure", 1) or 1),
                    "beat": round(float(note.get("beat", 0) or 0), 3),
                    "type": "right-over-left",
                    "pitch": note.get("pitch"),
                })
            elif previous[hand] > previous[other] and midi < previous[other]:
                crossings.append({
                    "measure": int(note.get("measure", 1) or 1),
                    "beat": round(float(note.get("beat", 0) or 0), 3),
                    "type": "left-over-right",
                    "pitch": note.get("pitch"),
                })
        previous[hand] = midi
    return crossings


def apply_hand_assignments(notes: list[dict[str, Any]], result: dict[str, Any]) -> list[dict[str, Any]]:
    """Return copies of ``notes`` with the recommended hand written in."""
    by_id = {item["id"]: item for item in result.get("assignments", []) if item.get("id") is not None}
    by_index = {item["index"]: item for item in result.get("assignments", [])}
    updated: list[dict[str, Any]] = []
    for index, note in enumerate(notes):
        copy = dict(note)
        assignment = by_id.get(note.get("id")) or by_index.get(index)
        if assignment:
            copy["hand"] = assignment["hand"]
            copy["handReason"] = assignment["reason"]
            copy["handConfidence"] = assignment["confidence"]
        updated.append(copy)
    return updated


__all__ = [
    "assign_hands",
    "apply_hand_assignments",
    "PIANO_LOW",
    "PIANO_HIGH",
    "MIDDLE_C",
    "BOTH",
]
