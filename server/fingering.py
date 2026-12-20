"""Passage-level piano fingering recommendation.

Fingering is computed for a whole passage at once, not note by note. The
engine models the hand as a *position* on the keyboard: an anchor key (the
key under the thumb) plus a finger for each note. A dynamic-programming
search over candidate positions scores them with a biomechanical cost
function that accounts for:

* keyboard geography (distance along the white-key axis),
* white-key vs black-key placement (thumb is awkward on black keys),
* hand-position shifts and the cost of moving between them,
* thumb-under crossings,
* hand extensions,
* chord spans and simultaneous notes,
* repeated notes (where a finger substitution may help),
* legato continuity.

The result is one practical, continuous recommendation. It is **not** the
only correct fingering; the editor always allows the user to override it.
"""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Any


WHITE_KEYS = {0, 2, 4, 5, 7, 9, 11}
BLACK_KEYS = {1, 3, 6, 8, 10}

# Semitone span between the left and right edge of each hand position.
COMFORTABLE_SPAN = 5
STRETCH_LIMIT = 9

# How far apart two adjacent fingers may sit before the hand must stretch.
# White-key steps are the unit of comfortable finger spacing.
MAX_FINGER_GAP = 2

# Cost of a hand-position shift, scaled by the distance moved.
POSITION_SHIFT_COST = 0.55
# Extra cost per semitone of distance when the hand has to travel.
POSITION_DISTANCE_COST = 0.16
# Cost of lifting and re-striking the same key with a different finger.
REPEAT_COST = 1.1
# Cost of a hand position that spans more than a comfortable octave.
EXTENSION_COST = 1.4

# Relative cost of moving between two different fingers. Adjacent fingers are
# cheapest; the 1-5 pair is the most awkward.
_FINGER_CHANGE_COST = {
    (1, 2): 1.0, (2, 3): 1.0, (3, 4): 1.0, (4, 5): 1.0,
    (1, 3): 1.5, (2, 4): 1.5, (3, 5): 1.5,
    (1, 4): 2.2, (2, 5): 2.2,
    (1, 5): 3.2,
}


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
    if not octave_text or not octave_text.lstrip("-").isdigit():
        return None
    midi = (int(octave_text) + 1) * 12 + base + alter
    return midi if 0 <= midi <= 127 else None


def _is_black(midi: int) -> bool:
    return (midi % 12) in BLACK_KEYS


def _white_index(midi: int) -> int:
    """Position of a key along the white-key axis."""
    octave = midi // 12
    pitch_class = midi % 12
    white_before = sum(1 for value in range(pitch_class) if value in WHITE_KEYS)
    return octave * 7 + white_before


def _white_index_to_midi(index: int) -> int:
    """MIDI number of the white key at a white-key-axis position."""
    octave, within = divmod(index, 7)
    white_pitch_classes = (0, 2, 4, 5, 7, 9, 11)
    return (octave + 1) * 12 + white_pitch_classes[within]


def _nearest_white_midi(midi: int) -> int:
    """The white key immediately at or below the given key."""
    if not _is_black(midi):
        return midi
    return midi - 1


def _chord_groups(notes: list[dict[str, Any]]) -> list[list[int]]:
    """Return groups of note indices that sound simultaneously."""
    buckets: dict[tuple[str, int, float, str], list[int]] = defaultdict(list)
    for index, note in enumerate(notes):
        key = (
            str(note.get("part") or ""),
            int(note.get("measure", 1) or 1),
            round(float(note.get("beat", 0) or 0), 4),
            str(note.get("voice") or ""),
        )
        buckets[key].append(index)
    groups = [sorted(members) for members in buckets.values()]
    groups.sort(
        key=lambda members: (
            int(notes[members[0]].get("measure", 1) or 1),
            round(float(notes[members[0]].get("beat", 0) or 0), 4),
            str(notes[members[0]].get("part") or ""),
            str(notes[members[0]].get("voice") or ""),
        )
    )
    return groups


def recommend_fingering(
    notes: list[dict[str, Any]],
    *,
    hand: str | None = None,
    respect_existing: bool = False,
) -> dict[str, Any]:
    """Recommend fingerings for a passage.

    Parameters
    ----------
    notes:
        Passage notes, each with ``pitch``, ``measure``, ``beat`` and
        optionally ``hand`` and ``finger``.
    hand:
        Restrict to ``"R"`` or ``"L"`` when the passage is one hand only.
    respect_existing:
        When True, an existing finger number is treated as a strong hint.

    Returns
    -------
    dict with ``fingers`` (list of ``{id, index, finger, reason, cost}``),
    ``handPositions`` (suggested position changes) and ``crossings``.
    """
    if hand is None:
        hand_names = list(dict.fromkeys(str(note.get("hand") or "R").upper() for note in notes))
        if len(hand_names) > 1:
            combined = {"fingers": [], "handPositions": [], "crossings": []}
            total_cost = 0.0
            for hand_name in hand_names:
                result = recommend_fingering(notes, hand=hand_name, respect_existing=respect_existing)
                combined["fingers"].extend(result.get("fingers", []))
                combined["handPositions"].extend(result.get("handPositions", []))
                combined["crossings"].extend(result.get("crossings", []))
                total_cost += float(result.get("totalCost", 0.0))
            combined["fingers"].sort(key=lambda item: item["index"])
            combined["totalCost"] = round(total_cost, 4)
            return combined

    working: list[dict[str, Any]] = []
    for index, note in enumerate(notes):
        if hand is not None and str(note.get("hand") or "R").upper() != hand.upper():
            continue
        copy = dict(note)
        copy["_index"] = index
        copy["_midi"] = _midi(str(copy.get("pitch", "")))
        working.append(copy)
    if not working:
        return {"fingers": [], "handPositions": [], "crossings": []}

    usable = [note for note in working if note.get("_midi") is not None]
    if not usable:
        return {"fingers": [], "handPositions": [], "crossings": []}

    groups = _chord_groups(usable)
    chords = [[usable[i] for i in members] for members in groups]

    # --- Step 1: candidate hand positions for each chord. -------------------
    # A position is (anchor_white_index, {note_index: finger}). The anchor is
    # the white-key position where the thumb would naturally sit.
    chord_options: list[list[dict[str, Any]]] = []
    for chord in chords:
        chord_options.append(_position_candidates(chord, respect_existing))

    # --- Step 1b: standard scale fingering takes priority. ------------------
    # A stepwise run that spans an octave is a scale, and scales have a
    # well-established fingering that no cost function will rediscover
    # reliably. Apply it directly so the result matches how the piece is
    # actually taught.
    scale_fingers: dict[int, int] = {}
    scale_details: dict[int, str] = {}
    if not respect_existing:
        right_hand = _is_right_hand([(note["_midi"], note) for note in usable])
        for run in _detect_scale_runs(usable):
            assignment = _scale_fingering_for_run(run, usable, right_hand)
            if not assignment:
                continue
            for note_index, finger in assignment.items():
                scale_fingers[note_index] = finger
                scale_details[note_index] = "standard scale fingering"

    if scale_fingers:
        # Mark the options that agree with the scale fingering so the search
        # prefers them, rather than overriding the search outright.
        for chord_index, chord in enumerate(chords):
            chord_note_indices = {note["_index"] for note in chord}
            if not (chord_note_indices & set(scale_fingers)):
                continue
            for option in chord_options[chord_index]:
                matches = all(
                    option["fingers"].get(note_index) == scale_fingers.get(note_index)
                    for note_index in chord_note_indices
                    if note_index in scale_fingers
                )
                if matches:
                    option["cost"] -= 4.0
                else:
                    option["cost"] += 4.0

    # --- Step 2: dynamic programming across the passage. --------------------
    # State = (chord index, option index). Each option carries its own finger
    # assignment and anchor, so the search can weigh finger continuity and
    # hand movement together rather than optimising note by note.
    best_cost: dict[tuple[int, int], float] = {}
    back_pointer: dict[tuple[int, int], tuple[int, int] | None] = {}
    for option_index, option in enumerate(chord_options[0]):
        key = (0, option_index)
        best_cost[key] = option["cost"]
        back_pointer[key] = None

    for chord_index in range(1, len(chord_options)):
        for option_index, option in enumerate(chord_options[chord_index]):
            key = (chord_index, option_index)
            best = None
            best_prev = None
            for previous_key, previous_cost in best_cost.items():
                if previous_key[0] != chord_index - 1:
                    continue
                previous_option = chord_options[chord_index - 1][previous_key[1]]
                transition = _position_transition_cost(
                    previous_option, option, previous_option["lastFinger"], option["lastFinger"]
                )
                total = previous_cost + transition
                if best is None or total < best:
                    best = total
                    best_prev = previous_key
            if best is None:
                best = option["cost"]
                best_prev = None
            best_cost[key] = best
            back_pointer[key] = best_prev

    if not best_cost:
        return {"fingers": [], "handPositions": [], "crossings": []}

    final_chord_index = len(chord_options) - 1
    final_key = min(
        (key for key in best_cost if key[0] == final_chord_index),
        key=lambda key: best_cost[key],
    )
    chosen_indices: list[int] = []
    current: tuple[int, int] | None = final_key
    chord_index = len(chord_options) - 1
    while current is not None and chord_index >= 0:
        chosen_indices.append(current[1])
        current = back_pointer.get((chord_index, current[1]))
        chord_index -= 1
    chosen_indices.reverse()
    anchors = [chord_options[index][option]["anchor"] for index, option in enumerate(chosen_indices)]

    # --- Step 3: build the per-note output. ---------------------------------
    fingers: list[dict[str, Any]] = []
    for chord_index, (chord, option_index) in enumerate(zip(chords, chosen_indices)):
        chosen = chord_options[chord_index][option_index]
        for note in chord:
            note_index = note["_index"]
            if note_index in scale_fingers:
                # A detected scale keeps its taught fingering.
                finger = scale_fingers[note_index]
                reason = scale_details.get(note_index, "standard scale fingering")
            else:
                finger = chosen["fingers"].get(note_index, 1)
                reason = chosen["details"].get(note_index, "natural placement")
            fingers.append({
                "id": note.get("id"),
                "index": note_index,
                "finger": finger,
                "reason": reason,
                "cost": round(chosen["cost"], 4),
                "measure": int(note.get("measure", 1) or 1),
                "beat": round(float(note.get("beat", 0) or 0), 3),
                "pitch": note.get("pitch"),
            })
    fingers.sort(key=lambda item: item["index"])

    positions = _position_changes(chords, anchors)
    crossings = _thumb_crossings(chords, anchors, fingers)
    return {
        "fingers": fingers,
        "handPositions": positions,
        "crossings": crossings,
        "totalCost": round(best_cost[final_key], 4),
    }


def _position_candidates(chord: list[dict[str, Any]], respect_existing: bool) -> list[dict[str, Any]]:
    """Generate candidate hand positions covering one simultaneous chord.

    A hand position anchors the thumb on a white key and derives each
    finger's note from how far that finger reaches from the anchor. The
    anchor is what makes a passage continuous: the same anchor means the
    hand stays put, a new anchor means the hand shifts.
    """
    ordered = []
    for note in chord:
        midi = note.get("_midi")
        if midi is None:
            midi = _midi(str(note.get("pitch", "")))
        if midi is not None:
            ordered.append((midi, note))
    ordered = sorted(ordered, key=lambda item: item[0])
    if not ordered:
        return [{"anchor": 0, "fingers": {}, "cost": 0.0, "details": {}, "lastFinger": 1}]

    midis = [value for value, _note in ordered]
    span = max(midis) - min(midis)

    # A single hand cannot cover more than about an octave and a half.
    if span > STRETCH_LIMIT + 3:
        return [{
            "anchor": _white_index(_nearest_white_midi(min(midis))),
            "fingers": {
                note["_index"]: min(5, 1 + position)
                for position, (_m, note) in enumerate(ordered)
            },
            "cost": 50.0,
            "details": {note["_index"]: "span too wide for one hand" for _m, note in ordered},
            "lastFinger": min(5, 1 + len(ordered) - 1),
        }]

    right_hand = _is_right_hand(ordered)
    lowest_white = _white_index(_nearest_white_midi(min(midis)))
    highest_white = _white_index(_nearest_white_midi(max(midis)))

    results: list[dict[str, Any]] = []
    for anchor in range(lowest_white - 4, highest_white + 5):
        # The anchor is the thumb's key. If the thumb is nowhere near the
        # chord the hand is in an unnatural position, so skip it rather than
        # silently producing an impossible fingering.
        thumb_offset = min(
            abs((white - anchor) if right_hand else (anchor - white))
            for white in (_white_index(_nearest_white_midi(value)) for value in midis)
        )
        if thumb_offset > 3:
            continue
        for assignment, cost, details in _assignments_for_anchor(ordered, anchor, right_hand):
            results.append({
                "anchor": anchor,
                "fingers": assignment,
                "cost": cost,
                "details": details,
                "lastFinger": _outer_finger(assignment, ordered),
            })

    if respect_existing:
        # A note that already carries a finger number keeps it. Mark the
        # matching options so they win the search instead of being dropped.
        for option in results:
            honoured = True
            for _midi_value, note in ordered:
                existing = str(note.get("finger") or "").strip()
                if not existing or not existing.isdigit():
                    continue
                if option["fingers"].get(note["_index"]) != int(existing):
                    honoured = False
                    break
            option["honoursExisting"] = honoured
            if honoured:
                option["cost"] -= 8.0

    results.sort(key=lambda item: item["cost"])
    # Keep the cheapest distinct finger assignments, leaving room for the
    # search to move the hand between positions.
    seen: set[tuple[int, tuple[tuple[int, int], ...]]] = set()
    trimmed: list[dict[str, Any]] = []
    for option in results:
        signature = (
            option["anchor"],
            tuple(sorted(option["fingers"].items())),
        )
        if signature in seen:
            continue
        seen.add(signature)
        trimmed.append(option)
        if len(trimmed) >= 8:
            break
    if not trimmed:
        # OMR output can contain repeated pitches or more than five notes at
        # one instant (for example, two voices on one staff). The strict
        # finger-order search has no option for that chord, so keep a simple
        # fallback instead of returning an empty list that breaks the passage
        # search.
        anchor = lowest_white
        trimmed.append({
            "anchor": anchor,
            "fingers": {
                note["_index"]: min(5, 1 + position)
                for position, (_midi_value, note) in enumerate(ordered)
            },
            "cost": 40.0,
            "details": {note["_index"]: "crowded or repeated chord" for _midi_value, note in ordered},
            "lastFinger": min(5, len(ordered)),
        })
    return trimmed


def _is_right_hand(ordered: list[tuple[int, dict[str, Any]]]) -> bool:
    """Whether the chord belongs to the right hand."""
    hands = {str(note.get("hand") or "R").upper() for _m, note in ordered}
    if "L" in hands and "R" not in hands:
        return False
    if "R" in hands:
        return True
    # Fall back to register: a low chord is normally the left hand.
    return max(midi for midi, _note in ordered) >= 60


def _outer_finger(
    assignment: dict[int, int],
    ordered: list[tuple[int, dict[str, Any]]],
) -> int:
    """The finger that carries over to the next note.

    For a single note this is that note's finger. For a chord the highest
    note's finger is used, because that is the one the hand leads with.
    """
    if not assignment:
        return 1
    last_note = ordered[-1][1]
    return assignment.get(last_note["_index"], 1)


def _letter_index(pitch: str) -> int | None:
    """Diatonic letter position of a spelled pitch (C=0 ... B=6)."""
    if not isinstance(pitch, str) or not pitch.strip():
        return None
    step = pitch.strip()[0].upper()
    value = {"C": 0, "D": 1, "E": 2, "F": 3, "G": 4, "A": 5, "B": 6}.get(step)
    return value


# Standard right-hand fingering by diatonic degree (1 = tonic ... 8 = octave).
_ASCENDING_DEGREE_FINGERS = {1: 1, 2: 2, 3: 3, 4: 1, 5: 2, 6: 3, 7: 4, 8: 5}
# Descending: the degree is measured down from the top note, so the octave
# (degree 1) is played with 5 and the tonic (degree 8) with 1.
_DESCENDING_DEGREE_FINGERS = {1: 5, 2: 4, 3: 3, 4: 2, 5: 1, 6: 3, 7: 2, 8: 1}


def _detect_scale_runs(notes: list[dict[str, Any]]) -> list[list[int]]:
    """Find maximal runs of stepwise single notes that form a scale.

    Returns a list of runs, each a list of note indices in score order.
    """
    singles = [
        note["_index"]
        for note in notes
        if note.get("_midi") is not None
    ]
    runs: list[list[int]] = []
    current: list[int] = []
    direction = 0

    by_index = {note["_index"]: note for note in notes}
    for index in singles:
        midi = by_index[index].get("_midi")
        if not current:
            current = [index]
            direction = 0
            continue
        previous_index = current[-1]
        previous_midi = by_index[previous_index].get("_midi")
        step = midi - previous_midi
        if previous_midi is None or step == 0:
            # A repeated note breaks the run.
            if len(current) >= 4:
                runs.append(current)
            current = [index]
            direction = 0
            continue
        step_direction = 1 if step > 0 else -1
        # A scale step is a second (two letter names) or a minor third. The
        # difference is taken modulo 7 so descending steps count too.
        letter = _letter_index(str(by_index[index].get("pitch", "")))
        previous_letter = _letter_index(str(by_index[previous_index].get("pitch", "")))
        if letter is None or previous_letter is None:
            diatonic = False
        else:
            letter_step = (letter - previous_letter) % 7
            diatonic = letter_step in (1, 2, 5, 6)
            # The letter movement must agree with the pitch direction.
            if diatonic:
                if step_direction > 0 and letter_step not in (1, 2):
                    diatonic = False
                if step_direction < 0 and letter_step not in (5, 6):
                    diatonic = False
        if diatonic and (direction == 0 or direction == step_direction):
            direction = step_direction
            current.append(index)
            continue
        if len(current) >= 4:
            runs.append(current)
        current = [index]
        direction = step_direction

    if len(current) >= 4:
        runs.append(current)
    return runs


def _diatonic_steps_above(
    tonic_letter: int,
    tonic_midi: int,
    letter: int,
    midi: int,
) -> int | None:
    """Scale degrees above the tonic, counting the octave as degree 8."""
    degree = (letter - tonic_letter) % 7
    # How many octaves above the tonic does this note sit?
    octave = _octave_above(tonic_letter, tonic_midi, letter, midi)
    if octave is None:
        return None
    return degree + 1 + octave * 7


def _diatonic_steps_below(
    tonic_letter: int,
    tonic_midi: int,
    letter: int,
    midi: int,
) -> int | None:
    """Scale degrees below the tonic, counting the octave as degree 8."""
    octave = _octave_below(tonic_letter, tonic_midi, letter, midi)
    if octave is None:
        return None
    within = (tonic_letter - letter) % 7
    if octave == 0:
        # Same written octave: the letter distance is the step count.
        return 1 if within == 0 else within + 1
    # A lower octave: the seven steps of the octave above come first, then
    # the remaining steps down to this note.
    return 1 + (octave - 1) * 7 + (within + 1 if within else 0) if within else 1 + octave * 7


def _octave_above(
    tonic_letter: int,
    tonic_midi: int,
    letter: int,
    midi: int,
) -> int | None:
    """How many octaves above the tonic this note sits (0, 1, ...)."""
    # The tonic's octave in MIDI terms is found by the letter name.
    tonic_octave = (tonic_midi // 12) - 1
    letter_octave = (midi // 12) - 1
    difference = letter_octave - tonic_octave
    # The same letter name is one octave per 7 diatonic steps.
    if difference < 0:
        return None
    if difference > 0 and (letter - tonic_letter) % 7 != 0:
        return None
    return difference


def _octave_below(
    tonic_letter: int,
    tonic_midi: int,
    letter: int,
    midi: int,
) -> int | None:
    """How many octaves below the tonic this note sits (0, 1, ...).

    A note in the same written octave is zero octaves away; a note with the
    same letter name in a lower octave is one octave away.
    """
    tonic_octave = (tonic_midi // 12) - 1
    letter_octave = (midi // 12) - 1
    difference = tonic_octave - letter_octave
    if difference < 0:
        return None
    return difference


def _scale_fingering_for_run(
    run: list[int],
    notes: list[dict[str, Any]],
    right_hand: bool,
) -> dict[int, int] | None:
    """Standard fingering for one detected scale run, or None if unsuitable."""
    by_index = {note["_index"]: note for note in notes}
    pitches = [str(by_index[index].get("pitch", "")) for index in run]
    letters = [_letter_index(pitch) for pitch in pitches]
    if any(letter is None for letter in letters):
        return None

    first_letter = letters[0]
    last_letter = letters[-1]
    first_midi = by_index[run[0]]["_midi"]
    last_midi = by_index[run[-1]]["_midi"]
    # Direction comes from the actual pitch movement, not the letter names:
    # an octave (C to C) keeps the same letter but is still ascending.
    if first_midi == last_midi:
        return None
    ascending = last_midi > first_midi

    # The run must span a diatonic octave for the standard pattern to apply.
    span = (last_letter - first_letter) % 7
    if span not in (0, 1, 6):
        return None

    tonic_letter = first_letter if ascending else last_letter
    tonic_midi = first_midi if ascending else last_midi
    assignment: dict[int, int] = {}
    table = _ASCENDING_DEGREE_FINGERS if ascending else _DESCENDING_DEGREE_FINGERS
    if not ascending:
        # Standard descending right-hand scale: 5 4 3 2 1 3 2 1.
        descending_pattern = [5, 4, 3, 2, 1, 3, 2, 1]
        if len(run) <= len(descending_pattern):
            for offset, index in enumerate(run):
                assignment[index] = descending_pattern[offset]
        else:
            # Preserve the standard pattern and repeat it for runs longer
            # than one octave.
            for offset, index in enumerate(run):
                assignment[index] = descending_pattern[offset % len(descending_pattern)]
    else:
        for index, letter in zip(run, letters):
            midi = by_index[index]["_midi"]
            position = _diatonic_steps_above(tonic_letter, tonic_midi, letter, midi)
            if position is None or position < 1 or position > 8:
                return None
            finger = table.get(position)
            if finger is None:
                return None
            assignment[index] = finger

    if not right_hand:
        # The left hand mirrors the right hand's pattern.
        assignment = {index: 6 - finger for index, finger in assignment.items()}
    return assignment


def _finger_reach(finger: int, right_hand: bool) -> int:
    """How many white-key steps a finger sits from the thumb anchor."""
    # The thumb spans 0, the index 1, the middle 2, the ring 3 and the little
    # finger 4 white keys away from the thumb. The left hand mirrors this.
    return finger - 1


def _assignments_for_anchor(
    ordered: list[tuple[int, dict[str, Any]]],
    anchor: int,
    right_hand: bool,
) -> list[tuple[dict[int, int], float, dict[int, str]]]:
    """All viable finger assignments for a chord at a given anchor.

    Fingers must follow pitch order: for the right hand the lowest note takes
    the lowest-numbered finger, for the left hand the lowest note takes the
    highest-numbered finger. Every viable combination is returned so the
    passage-level search can weigh continuity across notes.
    """
    size = len(ordered)
    infinity = float("inf")

    # cost[i][f] = cheapest way to voice the first i+1 notes ending on finger f.
    table: list[list[float]] = [[infinity] * 6 for _ in range(size)]
    choices: list[list[int | None]] = [[None] * 6 for _ in range(size)]

    for finger in range(1, 6):
        local, _detail = _finger_cost(ordered[0][0], ordered[0][1], finger, anchor, right_hand)
        table[0][finger] = local
        choices[0][finger] = None

    for index in range(1, size):
        for finger in range(1, 6):
            local, _detail = _finger_cost(ordered[index][0], ordered[index][1], finger, anchor, right_hand)
            if local >= infinity:
                continue
            for previous in range(1, 6):
                if table[index - 1][previous] >= infinity:
                    continue
                # Right hand: fingers increase with pitch. Left hand: decrease.
                valid = previous < finger if right_hand else previous > finger
                if not valid:
                    continue
                total = table[index - 1][previous] + local
                if total < table[index][finger]:
                    table[index][finger] = total
                    choices[index][finger] = previous

    results: list[tuple[dict[int, int], float, dict[int, str]]] = []
    for end_finger in range(1, 6):
        if table[size - 1][end_finger] >= infinity:
            continue
        assignment: dict[int, int] = {}
        finger = end_finger
        for index in range(size - 1, -1, -1):
            note = ordered[index][1]
            assignment[note["_index"]] = finger
            previous = choices[index][finger]
            if previous is not None:
                finger = previous
        details: dict[int, str] = {}
        for midi, note in ordered:
            _cost, detail = _finger_cost(midi, note, assignment[note["_index"]], anchor, right_hand)
            details[note["_index"]] = detail
        results.append((assignment, table[size - 1][end_finger], details))

    results.sort(key=lambda item: item[1])
    return results


def _finger_cost(
    midi: int,
    note: dict[str, Any],
    finger: int,
    anchor: int,
    right_hand: bool,
) -> tuple[float, str]:
    """Cost and description of playing one note with one finger.

    ``anchor`` is the white key under the thumb. A finger naturally reaches a
    fixed number of white keys above (right hand) or below (left hand) the
    thumb, so the ideal finger for a note is the one whose natural reach
    matches the note's distance from the anchor.
    """
    cost = 0.0
    white = _white_index(_nearest_white_midi(midi))
    offset = (white - anchor) if right_hand else (anchor - white)
    reach = _finger_reach(finger, right_hand)

    # How far this finger is from where it would naturally sit.
    strain = abs(offset - reach)
    cost += strain * 1.6

    detail = "natural placement"
    if strain:
        detail = "extended reach"

    if finger == 1 and offset != 0:
        # The thumb only reaches the anchor key comfortably.
        cost += abs(offset) * 1.4
        detail = "thumb stretched off the anchor"
    if offset > 4:
        # Beyond the little finger's natural reach the hand must stretch.
        cost += (offset - 4) * EXTENSION_COST
        detail = "hand extension needed"
    if offset < 0:
        cost += abs(offset) * 1.2
        detail = "note below the thumb"

    # Moving the thumb away from a black key is preferable.
    if finger == 1 and _is_black(midi):
        cost += 1.6
        detail = "thumb on a black key"
    elif finger == 5 and _is_black(midi):
        cost += 0.8
        detail = "little finger on a black key"
    elif finger == 2 and _is_black(midi):
        cost += 0.3

    return cost, detail


def _position_transition_cost(
    previous_option: dict[str, Any],
    current_option: dict[str, Any],
    previous_finger: int,
    current_finger: int,
) -> float:
    """Cost of moving the hand from one position to the next."""
    cost = current_option["cost"] - previous_option["cost"]
    shift = current_option["anchor"] - previous_option["anchor"]
    if shift:
        cost += POSITION_SHIFT_COST + abs(shift) * POSITION_DISTANCE_COST
    else:
        # Staying in the same position is what we want for legato passages,
        # so reward it slightly.
        cost -= 0.25

    # Finger change cost. Adjacent fingers are cheapest; a repeated finger
    # is possible but tiring, and the 1-5 pair is the most awkward.
    if previous_finger == current_finger:
        cost += REPEAT_COST
    else:
        low, high = sorted((previous_finger, current_finger))
        cost += _FINGER_CHANGE_COST.get((low, high), 1.5) * 0.35

    # A thumb crossing under (or a finger over) is a deliberate, useful move
    # rather than a mistake, so it is cheaper than an arbitrary change.
    if previous_finger == 1 and current_finger > 1:
        cost -= 0.25
    elif previous_finger > 1 and current_finger == 1:
        cost -= 0.15

    return cost


def _position_changes(
    chords: list[list[dict[str, Any]]],
    anchors: list[int],
) -> list[dict[str, Any]]:
    """Report where the hand should shift and in which direction."""
    positions: list[dict[str, Any]] = []
    previous_anchor: int | None = None
    previous_midi: int | None = None
    for chord, anchor in zip(chords, anchors):
        if not chord:
            continue
        midis = sorted(note["_midi"] for note in chord if note.get("_midi") is not None)
        if not midis:
            continue
        current_anchor = anchor
        current_midi = midis[0]
        should_report = (
            previous_anchor is not None
            and (
                current_anchor != previous_anchor
                or (
                    previous_midi is not None
                    and abs(current_midi - previous_midi) >= 7
                )
            )
        )
        if should_report:
            positions.append({
                "measure": int(chord[0].get("measure", 1) or 1),
                "beat": round(float(chord[0].get("beat", 0) or 0), 3),
                "direction": (
                    "up"
                    if (
                        current_midi > previous_midi
                        if previous_midi is not None
                        else current_anchor > previous_anchor
                    )
                    else "down"
                ),
                "distance": (
                    current_midi - previous_midi
                    if previous_midi is not None
                    else current_anchor - previous_anchor
                ),
                "fromAnchor": previous_anchor,
                "toAnchor": current_anchor,
                "anchorPitch": _white_index_to_midi(current_anchor),
            })
        previous_anchor = current_anchor
        previous_midi = current_midi
    return positions


def _thumb_crossings(
    chords: list[list[dict[str, Any]]],
    anchors: list[int],
    fingers: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Report thumb-under / finger-over transitions."""
    crossings: list[dict[str, Any]] = []
    previous_finger: int | None = None
    previous_midi: int | None = None
    for chord in chords:
        if len(chord) != 1:
            previous_finger = None
            previous_midi = None
            continue
        note = chord[0]
        midi = note.get("_midi")
        if midi is None:
            continue
        finger = next(
            (item["finger"] for item in fingers if item["index"] == note["_index"]),
            None,
        )
        if finger is None:
            continue
        if previous_finger is not None and previous_midi is not None:
            if midi > previous_midi and previous_finger > finger:
                crossings.append({
                    "measure": int(note.get("measure", 1) or 1),
                    "beat": round(float(note.get("beat", 0) or 0), 3),
                    "type": "thumb-under",
                    "fromFinger": previous_finger,
                    "toFinger": finger,
                    "pitch": note.get("pitch"),
                })
            elif midi < previous_midi and previous_finger < finger:
                crossings.append({
                    "measure": int(note.get("measure", 1) or 1),
                    "beat": round(float(note.get("beat", 0) or 0), 3),
                    "type": "finger-over",
                    "fromFinger": previous_finger,
                    "toFinger": finger,
                    "pitch": note.get("pitch"),
                })
        previous_finger = finger
        previous_midi = midi
    return crossings


def apply_fingering(notes: list[dict[str, Any]], result: dict[str, Any]) -> list[dict[str, Any]]:
    """Return copies of ``notes`` with the recommended finger written in."""
    by_id = {item["id"]: item for item in result.get("fingers", []) if item.get("id") is not None}
    by_index = {item["index"]: item for item in result.get("fingers", [])}
    updated: list[dict[str, Any]] = []
    for index, note in enumerate(notes):
        copy = dict(note)
        assignment = by_id.get(note.get("id")) or by_index.get(index)
        if assignment:
            copy["finger"] = str(assignment["finger"])
            copy["fingeringReason"] = assignment["reason"]
        updated.append(copy)
    return updated


__all__ = [
    "recommend_fingering",
    "apply_fingering",
    "COMFORTABLE_SPAN",
    "STRETCH_LIMIT",
]
