"""Note-matching metrics for the Sonora evaluation harness.

Definitions follow the usual MIR conventions (see `mir_eval`): a predicted
note matches a reference note when the pitch is equal and the onset is within
50 ms. When offsets are scored, the offset must also be within 50 ms or 20%
of the reference duration. Everything here is implemented directly on plain
event lists so the harness has no hard dependency on `mir_eval`.

Event shapes
------------
Time-based events (audio):   {"pitch": midi int, "start": seconds, "end": seconds}
Score-based events (OMR):    {"pitch": midi int, "measure", "beat", "duration",
                              "tuplet", "ornament", "staff", "voice", "part"}
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


def f1(precision: float, recall: float) -> float:
    if precision + recall == 0:
        return 0.0
    return 2 * precision * recall / (precision + recall)


@dataclass
class MatchResult:
    tp: int
    fp: int
    fn: int
    matched_pairs: list[tuple[int, int]]  # (ref_index, pred_index)

    @property
    def precision(self) -> float:
        return self.tp / (self.tp + self.fp) if (self.tp + self.fp) else 0.0

    @property
    def recall(self) -> float:
        return self.tp / (self.tp + self.fn) if (self.tp + self.fn) else 0.0

    @property
    def f1(self) -> float:
        return f1(self.precision, self.recall)


def match_time_events(
    reference: list[dict[str, Any]],
    predicted: list[dict[str, Any]],
    *,
    onset_window: float = 0.05,
    offset_window: float = 0.05,
    offset_ratio: float = 0.2,
    require_offset: bool = False,
) -> MatchResult:
    """Greedily match predicted notes to reference notes (mir_eval semantics)."""
    ref_used: set[int] = set()
    pairs: list[tuple[int, int]] = []
    order = sorted(range(len(predicted)), key=lambda i: (predicted[i].get("start", 0.0), predicted[i].get("pitch", 0)))
    for pi in order:
        pred = predicted[pi]
        best: int | None = None
        best_delta = onset_window
        for ri, ref in enumerate(reference):
            if ri in ref_used or ref.get("pitch") != pred.get("pitch"):
                continue
            delta = abs(float(ref.get("start", 0.0)) - float(pred.get("start", 0.0)))
            if delta > onset_window or delta > best_delta:
                continue
            if require_offset:
                ref_dur = max(0.0, float(ref.get("end", 0.0)) - float(ref.get("start", 0.0)))
                allowed = max(offset_window, offset_ratio * ref_dur)
                if abs(float(ref.get("end", 0.0)) - float(pred.get("end", 0.0))) > allowed:
                    continue
            best, best_delta = ri, delta
        if best is not None:
            ref_used.add(best)
            pairs.append((best, pi))
    tp = len(pairs)
    return MatchResult(tp=tp, fp=len(predicted) - tp, fn=len(reference) - tp, matched_pairs=pairs)


def match_score_events(
    reference: list[dict[str, Any]],
    predicted: list[dict[str, Any]],
    *,
    beat_window: float = 0.001,
) -> MatchResult:
    """Match score events by (pitch, measure, beat, duration)."""
    ref_used: set[int] = set()
    pairs: list[tuple[int, int]] = []
    for pi, pred in enumerate(predicted):
        for ri, ref in enumerate(reference):
            if ri in ref_used:
                continue
            if (
                ref.get("pitch") == pred.get("pitch")
                and ref.get("measure") == pred.get("measure")
                and abs(float(ref.get("beat", 0)) - float(pred.get("beat", 0))) <= beat_window
                and abs(float(ref.get("duration", 0)) - float(pred.get("duration", 0))) <= beat_window
            ):
                ref_used.add(ri)
                pairs.append((ri, pi))
                break
    tp = len(pairs)
    return MatchResult(tp=tp, fp=len(predicted) - tp, fn=len(reference) - tp, matched_pairs=pairs)


def rhythm_accuracy_score(reference: list[dict[str, Any]], predicted: list[dict[str, Any]]) -> dict[str, float]:
    """Fraction of reference measures reproduced exactly (pitch/beat/duration multisets)."""
    measures = sorted({int(note.get("measure", 1)) for note in reference}) or [1]
    exact = 0
    for measure in measures:
        ref_set = sorted(
            (note.get("pitch"), round(float(note.get("beat", 0)), 4), round(float(note.get("duration", 0)), 4))
            for note in reference
            if int(note.get("measure", 1)) == measure
        )
        pred_set = sorted(
            (note.get("pitch"), round(float(note.get("beat", 0)), 4), round(float(note.get("duration", 0)), 4))
            for note in predicted
            if int(note.get("measure", 1)) == measure
        )
        if ref_set == pred_set:
            exact += 1
    return {"exact_measures": exact, "total_measures": len(measures), "score": exact / len(measures) if measures else 0.0}


def tuplet_recall(reference: list[dict[str, Any]], predicted: list[dict[str, Any]]) -> dict[str, float]:
    """Recall/precision over notes that carry a tuplet marker."""
    ref_t = [note for note in reference if note.get("tuplet")]
    pred_t = [note for note in predicted if note.get("tuplet")]
    if not ref_t:
        return {"recall": 1.0, "precision": 1.0, "reference": 0, "predicted": len(pred_t)}
    result = match_score_events(ref_t, pred_t)
    return {"recall": result.recall, "precision": result.precision, "reference": len(ref_t), "predicted": len(pred_t)}


def ornament_recall(reference: list[dict[str, Any]], predicted: list[dict[str, Any]]) -> dict[str, float]:
    """Recall/precision over notes carrying an ornament."""
    ref_o = [note for note in reference if note.get("ornament")]
    pred_o = [note for note in predicted if note.get("ornament")]
    if not ref_o:
        return {"recall": 1.0, "precision": 1.0, "reference": 0, "predicted": len(pred_o)}
    found = 0
    for ref in ref_o:
        for pred in pred_o:
            if (
                ref.get("pitch") == pred.get("pitch")
                and ref.get("measure") == pred.get("measure")
                and abs(float(ref.get("beat", 0)) - float(pred.get("beat", 0))) <= 0.001
            ):
                found += 1
                break
    return {
        "recall": found / len(ref_o) if ref_o else 1.0,
        "precision": found / len(pred_o) if pred_o else 1.0,
        "reference": len(ref_o),
        "predicted": len(pred_o),
    }


def staff_preservation(reference: list[dict[str, Any]], predicted: list[dict[str, Any]], pairs: list[tuple[int, int]]) -> float:
    """Fraction of matched pairs whose staff assignment agrees with the reference."""
    scored = [(ri, pi) for ri, pi in pairs if reference[ri].get("staff") is not None]
    if not scored:
        return 1.0
    correct = sum(1 for ri, pi in scored if _staff_of(reference[ri]) == _staff_of(predicted[pi]))
    return correct / len(scored)


def _staff_of(note: dict[str, Any]) -> str | None:
    staff = note.get("staff")
    if staff is None:
        hand = note.get("hand")
        if hand == "L":
            return "2"
        if hand == "R":
            return "1"
        return None
    if staff in {"L", "left", "lower"}:
        return "2"
    if staff in {"R", "right", "upper"}:
        return "1"
    return str(staff)


def start_alignment_ms(
    reference: list[dict[str, Any]],
    predicted: list[dict[str, Any]],
    pairs: list[tuple[int, int]],
) -> dict[str, float | None]:
    """Mean and max absolute onset error in milliseconds over matched pairs."""
    if not pairs:
        return {"mean_ms": None, "max_ms": None}
    errors = [
        abs(float(predicted[pi].get("start", 0.0)) - float(reference[ri].get("start", 0.0))) * 1000.0
        for ri, pi in pairs
    ]
    return {"mean_ms": round(sum(errors) / len(errors), 2), "max_ms": round(max(errors), 2)}


def summarize_match(result: MatchResult) -> dict[str, float]:
    return {
        "tp": result.tp,
        "fp": result.fp,
        "fn": result.fn,
        "precision": round(result.precision, 4),
        "recall": round(result.recall, 4),
        "f1": round(result.f1, 4),
    }
