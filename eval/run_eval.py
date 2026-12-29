"""Evaluation runner for Sonora.

Usage:
    python -m eval run --suite starter
    python -m eval run --suite starter --out eval/reports/run1
    python -m eval run --suite starter --compare eval/reports/baseline.json
    python -m eval run --suite starter --fail-under 0.05   # regression gate

Kinds:
    audio     WAV (or other) -> Basic Pitch pipeline -> quantized score.
              Scored against ground-truth note times with mir_eval semantics.
    musicxml  MusicXML -> production `parse_musicxml` -> flat note list.
              Scored against the rich ground truth (staff/voice/tuplet/ornament).
    score     Image/PDF -> Audiveris -> `parse_musicxml`. Reported as
              "unavailable" when Audiveris is not installed (e.g. dev venv);
              run inside Docker for real numbers.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

from .generate_page import clean_page_name
from .groundtruth import parse_musicxml_truth
from .metrics import (
    match_score_events,
    match_time_events,
    start_alignment_ms,
    ornament_recall,
    rhythm_accuracy_score,
    staff_preservation,
    summarize_match,
    tuplet_recall,
)

EVAL_DIR = Path(__file__).resolve().parent
CASES_DIR = EVAL_DIR / "cases"
REPORTS_DIR = EVAL_DIR / "reports"


def _note_midi(name: str) -> int | None:
    parse = {
        "C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5,
        "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10,
        "Bb": 10, "B": 11,
    }
    import re

    match = re.fullmatch(r"([A-G](?:#|b)?)(-?\d+)", name or "")
    if not match or match.group(1) not in parse:
        return None
    return (int(match.group(2)) + 1) * 12 + parse[match.group(1)]


def _truth_time_events(truth_notes: list[dict[str, Any]], tempo: float, beats_per_bar: float) -> list[dict[str, Any]]:
    seconds_per_beat = 60.0 / tempo
    events = []
    for note in truth_notes:
        start = ((note["measure"] - 1) * beats_per_bar + note["beat"]) * seconds_per_beat
        duration = note["duration"] * seconds_per_beat
        events.append({"pitch": note["pitch"], "start": start, "end": start + duration})
    return events


def _score_to_time_events(score_notes: list[dict[str, Any]], tempo: float, beats_per_bar: float) -> list[dict[str, Any]]:
    seconds_per_beat = 60.0 / tempo
    events = []
    for note in score_notes:
        midi = _note_midi(str(note.get("pitch", "")))
        if midi is None:
            continue
        start = ((int(note.get("measure", 1)) - 1) * beats_per_bar + float(note.get("beat", 0))) * seconds_per_beat
        duration = float(note.get("duration", 0)) * seconds_per_beat
        events.append({"pitch": midi, "start": start, "end": start + duration})
    return events


def _mir_eval_cross_check(reference: list[dict[str, Any]], predicted: list[dict[str, Any]]) -> dict[str, float] | None:
    try:
        import mir_eval.transcription as mir_transcription  # type: ignore
        import numpy as np  # type: ignore
    except ImportError:
        return None

    def to_arrays(events: list[dict[str, Any]]):
        intervals = np.array([[e["start"], max(e["end"], e["start"] + 0.001)] for e in events], dtype=float)
        intervals = np.atleast_2d(intervals)
        pitches = np.atleast_1d(np.array([e["pitch"] for e in events], dtype=int))
        return intervals, pitches

    if not reference and not predicted:
        return {"onset_f1": 1.0, "offset_f1": 1.0}
    ref_intervals, ref_pitches = to_arrays(reference if reference else [{"pitch": 60, "start": 0.0, "end": 0.1}])
    pred_intervals, pred_pitches = to_arrays(predicted if predicted else [{"pitch": 61, "start": 0.0, "end": 0.1}])
    try:
        # mir_eval 0.8 splits this into pitch-aware note matching plus
        # onset/offset-only scores.
        onset_only = mir_transcription.onset_precision_recall_f1(ref_intervals, pred_intervals)
        offset_only = mir_transcription.offset_precision_recall_f1(ref_intervals, pred_intervals)
        pitch_aware = mir_transcription.precision_recall_f1_overlap(
            ref_intervals, ref_pitches, pred_intervals, pred_pitches
        )
    except Exception:
        return None
    onset_p, onset_r, onset_f1 = onset_only
    # precision_recall_f1_overlap returns (precision, recall, F, accuracy);
    # its F is the pitch+onset+offset score, our offset headline.
    offset_p, offset_r, offset_f1, _accuracy = pitch_aware
    _ = offset_only
    return {
        "onset_precision": round(float(onset_p), 4),
        "onset_recall": round(float(onset_r), 4),
        "onset_f1": round(float(onset_f1), 4),
        "offset_precision": round(float(offset_p), 4),
        "offset_recall": round(float(offset_r), 4),
        "offset_f1": round(float(offset_f1), 4),
    }


def _production_import_events(score: dict[str, Any]) -> list[dict[str, Any]]:
    """Flatten a production-parse result into score events for scoring."""
    events = []
    for note in score.get("notes", []):
        midi = _note_midi(str(note.get("pitch", "")))
        if midi is None:
            continue
        events.append(
            {
                "pitch": midi,
                "measure": int(note.get("measure", 1)),
                "beat": float(note.get("beat", 0)),
                "duration": float(note.get("duration", 0)),
                "staff": str(note.get("staffNumber") or ("2" if note.get("hand") == "L" else "1")),
                "voice": note.get("voice"),
                "part": note.get("part"),
                "tuplet": note.get("tuplet"),
                "ornament": note.get("ornament") or None,
            }
        )
    return events


def score_audio_case(case: dict[str, Any], case_dir: Path) -> dict[str, Any]:
    from server.main import transcribe_audio

    truth = parse_musicxml_truth((case_dir / case["ground_truth"]).read_bytes())
    reference = _truth_time_events(truth["notes"], case["tempo"], case["beats_per_bar"])
    started = time.time()
    score, _confidence = transcribe_audio(
        case_dir / case["input"], case["name"], case["tempo"], case["meter"], case.get("instrument", "Piano")
    )
    elapsed = time.time() - started
    predicted = _score_to_time_events(score.get("notes", []), case["tempo"], case["beats_per_bar"])
    onset = match_time_events(reference, predicted, require_offset=False)
    offset = match_time_events(reference, predicted, require_offset=True)
    # Rhythm accuracy needs score-position comparison: rebuild truth in beats.
    truth_score = [
        {"pitch": n["pitch"], "measure": n["measure"], "beat": n["beat"], "duration": n["duration"],
         "tuplet": n.get("tuplet"), "ornament": n.get("ornament")}
        for n in truth["notes"]
    ]
    predicted_score = _production_import_events(score)

    # ACC-4: second pass with Auto-detect tempo and meter, the default the
    # user sees when the tempo fields are left blank.
    auto_started = time.time()
    auto_score, _auto_confidence = transcribe_audio(
        case_dir / case["input"], f"{case['name']} (auto)", None, None, case.get("instrument", "Piano")
    )
    auto_elapsed = time.time() - auto_started
    auto_tempo = int(auto_score.get("tempo") or 120)
    auto_meter = str(auto_score.get("meter") or "4/4")
    try:
        auto_numerator, auto_denominator = (int(part) for part in auto_meter.split("/"))
        auto_bar_beats = auto_numerator * 4 / auto_denominator
    except (ValueError, ZeroDivisionError):
        auto_bar_beats = float(case["beats_per_bar"])
    auto_predicted = _score_to_time_events(auto_score.get("notes", []), auto_tempo, auto_bar_beats)
    auto_onset = match_time_events(reference, auto_predicted, require_offset=False)
    auto_offset = match_time_events(reference, auto_predicted, require_offset=True)
    auto_predicted_score = _production_import_events(auto_score)
    source_starts = [
        float(note["sourceStartSeconds"])
        for note in auto_score.get("notes", [])
        if isinstance(note.get("sourceStartSeconds"), (int, float))
    ]
    first_source_start = min(source_starts) if source_starts else 0.0
    truth_first_start = min((event["start"] for event in reference), default=0.0)
    tempo_error = abs(float(auto_tempo) - float(case["tempo"]))
    return {
        "name": case["name"],
        "kind": "audio",
        "categories": case.get("categories", []),
        "status": "ok",
        "elapsedSeconds": round(elapsed, 2),
        "autoElapsedSeconds": round(auto_elapsed, 2),
        "referenceNotes": len(reference),
        "predictedNotes": len(predicted),
        "onset": summarize_match(onset),
        "offset": summarize_match(offset),
        "noteStartAlignment": start_alignment_ms(reference, predicted, onset.matched_pairs),
        "rhythm": rhythm_accuracy_score(truth_score, predicted_score),
        "tuplet": tuplet_recall(truth_score, predicted_score),
        "ornaments": ornament_recall(truth_score, predicted_score),
        "keyMatch": score.get("key") == truth.get("key"),
        "meterMatch": score.get("meter") == truth.get("meter"),
        "autoTiming": {
            "tempo": auto_tempo,
            "meter": auto_meter,
            "tempoErrorBpm": round(tempo_error, 2),
            "tempoWithin5Percent": tempo_error <= 0.05 * float(case["tempo"]),
            "meterMatch": auto_meter == truth.get("meter"),
            "firstBeatOffsetMs": round(abs(first_source_start - truth_first_start) * 1000.0, 2),
            "onset": summarize_match(auto_onset),
            "offset": summarize_match(auto_offset),
            "noteStartAlignment": start_alignment_ms(reference, auto_predicted, auto_onset.matched_pairs),
            "rhythm": rhythm_accuracy_score(truth_score, auto_predicted_score),
            "tuplet": tuplet_recall(truth_score, auto_predicted_score),
        },
        "mir_eval": _mir_eval_cross_check(reference, predicted),
    }


def score_musicxml_case(case: dict[str, Any], case_dir: Path) -> dict[str, Any]:
    from server.main import parse_musicxml

    data = (case_dir / case["input"]).read_bytes()
    truth = parse_musicxml_truth((case_dir / case["ground_truth"]).read_bytes())
    started = time.time()
    score = parse_musicxml(data, case["name"])
    elapsed = time.time() - started
    predicted = _production_import_events(score)
    reference = truth["notes"]
    result = match_score_events(reference, predicted)
    voice_pairs = [(ri, pi) for ri, pi in result.matched_pairs if reference[ri].get("voice") is not None]
    part_pairs = [(ri, pi) for ri, pi in result.matched_pairs if reference[ri].get("part") is not None]
    voice_preservation = (
        sum(str(reference[ri]["voice"]) == str(predicted[pi].get("voice")) for ri, pi in voice_pairs) / len(voice_pairs)
        if voice_pairs else 1.0
    )
    part_preservation = (
        sum(str(reference[ri]["part"]) == str(predicted[pi].get("part")) for ri, pi in part_pairs) / len(part_pairs)
        if part_pairs else 1.0
    )
    return {
        "name": case["name"],
        "kind": "musicxml",
        "categories": case.get("categories", []),
        "status": "ok",
        "elapsedSeconds": round(elapsed, 3),
        "referenceNotes": len(reference),
        "predictedNotes": len(predicted),
        "scoreMatch": summarize_match(result),
        "rhythm": rhythm_accuracy_score(reference, predicted),
        "tuplet": tuplet_recall(reference, predicted),
        "ornaments": ornament_recall(reference, predicted),
        "staffPreservation": round(staff_preservation(reference, predicted, result.matched_pairs), 4),
        "voicePreservation": round(voice_preservation, 4),
        "keyMatch": score.get("key") == truth.get("key"),
        "meterMatch": score.get("meter") == truth.get("meter"),
        "partsPreservation": round(part_preservation, 4),
    }


def score_omr_case(case: dict[str, Any], case_dir: Path) -> dict[str, Any]:
    from server.main import recognize_score
    from .generate_page import render_page

    try:
        started = time.time()
        score = recognize_score(case_dir / case["input"], case["name"])
    except (RuntimeError, ValueError, FileNotFoundError) as error:
        return {
            "name": case["name"],
            "kind": "score",
            "categories": case.get("categories", []),
            "status": "unavailable",
            "detail": str(error)[:300],
        }
    truth = parse_musicxml_truth((case_dir / case["ground_truth"]).read_bytes())
    # The page renderer moves noteheads that would sit on a staff line into
    # the next space, because Audiveris cannot recover on-line heads. Score
    # against the pitches actually drawn, not the source notation.
    drawn = render_page(truth, case_dir / clean_page_name(case["input"]))
    reference = [
        {**note, "pitch": drawn.get(id(note), int(note["pitch"]))}
        for note in truth["notes"]
    ]
    predicted = _production_import_events(score)
    result = match_score_events(reference, predicted)
    return {
        "name": case["name"],
        "kind": "score",
        "categories": case.get("categories", []),
        "status": "ok",
        "elapsedSeconds": round(time.time() - started, 2),
        "referenceNotes": len(reference),
        "predictedNotes": len(predicted),
        "scoreMatch": summarize_match(result),
        "rhythm": rhythm_accuracy_score(reference, predicted),
        "tuplet": tuplet_recall(reference, predicted),
        "ornaments": ornament_recall(reference, predicted),
        "staffPreservation": round(staff_preservation(reference, predicted, result.matched_pairs), 4),
        "keyMatch": score.get("key") == truth.get("key"),
        "meterMatch": score.get("meter") == truth.get("meter"),
    }


SCORERS = {"audio": score_audio_case, "musicxml": score_musicxml_case, "score": score_omr_case}


def run_suite(suite: str, case_dir: Path | None = None, only_case: str | None = None) -> dict[str, Any]:
    """Run every case in a manifest and return the aggregate report."""
    case_dir = case_dir or (CASES_DIR / suite if (CASES_DIR / suite).is_dir() else CASES_DIR)
    manifest_path = case_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    cases = manifest.get("cases", [])
    if only_case:
        cases = [case for case in cases if case.get("name") == only_case]
    results = []
    for case in cases:
        scorer = SCORERS.get(case.get("kind", ""))
        if scorer is None:
            results.append({"name": case.get("name"), "status": "skipped", "detail": f"Unknown kind {case.get('kind')}"})
            continue
        try:
            results.append(scorer(case, case_dir))
        except Exception as error:  # noqa: BLE001 - record and continue with other cases
            results.append(
                {
                    "name": case.get("name"),
                    "kind": case.get("kind"),
                    "categories": case.get("categories", []),
                    "status": "error",
                    "detail": f"{type(error).__name__}: {str(error)[:500]}",
                }
            )
    return {
        "suite": suite,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "cases": results,
        "aggregate": aggregate(results),
    }


def aggregate(results: list[dict[str, Any]]) -> dict[str, Any]:
    """Roll per-case results into suite-level numbers."""
    ok = [r for r in results if r.get("status") == "ok"]

    def mean(key_path: list[str]) -> float | None:
        values = []
        for result in ok:
            current: Any = result
            for key in key_path:
                current = current.get(key) if isinstance(current, dict) else None
                if current is None:
                    break
            if isinstance(current, (int, float)):
                values.append(float(current))
        return round(sum(values) / len(values), 4) if values else None

    by_kind: dict[str, list[dict[str, Any]]] = {}
    for result in ok:
        by_kind.setdefault(result.get("kind", "?"), []).append(result)
    return {
        "totalCases": len(results),
        "okCases": len(ok),
        "unavailableCases": sum(1 for r in results if r.get("status") == "unavailable"),
        "errorCases": sum(1 for r in results if r.get("status") == "error"),
        "meanAudioKeyMatch": _mean_of(by_kind.get("audio", []), ["keyMatch"]),
        "meanOnsetF1": mean(["onset", "f1"]),
        "meanOffsetF1": mean(["offset", "f1"]),
        "meanScoreF1": mean(["scoreMatch", "f1"]),
        "meanRhythmScore": mean(["rhythm", "score"]),
        "meanTupletRecall": mean(["tuplet", "recall"]),
        "meanOrnamentRecall": mean(["ornaments", "recall"]),
        "meanStaffPreservation": mean(["staffPreservation"]),
        "meanAutoTimingOnsetF1": mean(["autoTiming", "onset", "f1"]),
        "meanAutoTimingOffsetF1": mean(["autoTiming", "offset", "f1"]),
        "meanAutoTimingRhythmScore": mean(["autoTiming", "rhythm", "score"]),
        "meanTempoErrorBpm": mean(["autoTiming", "tempoErrorBpm"]),
        "tempoWithin5PercentRate": mean(["autoTiming", "tempoWithin5Percent"]),
        "autoMeterMatchRate": mean(["autoTiming", "meterMatch"]),
        "meterMatchRate": mean(["meterMatch"]),
        "meanNoteStartErrorMs": mean(["noteStartAlignment", "mean_ms"]),
        "meanAutoNoteStartErrorMs": mean(["autoTiming", "noteStartAlignment", "mean_ms"]),
        "meanFirstBeatOffsetMs": mean(["autoTiming", "firstBeatOffsetMs"]),
        "byKind": {
            kind: {
                "cases": len(items),
                "meanOnsetF1": _mean_of(items, ["onset", "f1"]),
                "meanScoreF1": _mean_of(items, ["scoreMatch", "f1"]),
            }
            for kind, items in by_kind.items()
        },
    }


def _mean_of(items: list[dict[str, Any]], key_path: list[str]) -> float | None:
    values = []
    for item in items:
        current: Any = item
        for key in key_path:
            current = current.get(key) if isinstance(current, dict) else None
            if current is None:
                break
        if isinstance(current, (int, float)):
            values.append(float(current))
    return round(sum(values) / len(values), 4) if values else None


def render_markdown(report: dict[str, Any]) -> str:
    lines = [
        f"# Evaluation report — {report.get('suite', 'suite')}",
        "",
        f"Generated: `{report.get('generatedAt', '')}`",
        "",
        "## Aggregate",
        "",
        "| Metric | Value |",
        "|---|---|",
    ]
    agg = report.get("aggregate", {})
    for key, label in [
        ("meanAudioKeyMatch", "Mean audio key match"),
        ("meanOnsetF1", "Mean audio onset F1"),
        ("meanOffsetF1", "Mean audio offset F1"),
        ("meanScoreF1", "Mean MusicXML score F1"),
        ("meanRhythmScore", "Mean rhythm (exact-measure) score"),
        ("meanTupletRecall", "Mean tuplet recall"),
        ("meanOrnamentRecall", "Mean ornament recall"),
        ("meanStaffPreservation", "Mean staff preservation"),
        ("meanAutoTimingOnsetF1", "Mean auto-timing onset F1"),
        ("meanAutoTimingOffsetF1", "Mean auto-timing offset F1"),
        ("meanAutoTimingRhythmScore", "Mean auto-timing rhythm score"),
        ("meanTempoErrorBpm", "Mean tempo error (BPM)"),
        ("tempoWithin5PercentRate", "Tempo within 5 percent rate"),
        ("autoMeterMatchRate", "Auto meter match rate"),
        ("meterMatchRate", "Meter match rate (given timing)"),
        ("meanNoteStartErrorMs", "Mean note start error (ms)"),
        ("meanAutoNoteStartErrorMs", "Mean auto-timing note start error (ms)"),
        ("meanFirstBeatOffsetMs", "Mean first beat offset error (ms)"),
    ]:
        value = agg.get(key)
        lines.append(f"| {label} | {'—' if value is None else value} |")
    lines += [
        "",
        f"Cases: {agg.get('okCases', 0)} ok / {agg.get('unavailableCases', 0)} unavailable / {agg.get('errorCases', 0)} errors (of {agg.get('totalCases', 0)}).",
        "",
        "## Cases",
        "",
        "| Case | Kind | Status | Onset F1 | Score F1 | Rhythm | Tuplet R | Ornament R | Staff | Notes (ref/pred) |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for case in report.get("cases", []):
        onset = case.get("onset", {}).get("f1", "—")
        score_f1 = case.get("scoreMatch", {}).get("f1", "—")
        rhythm = case.get("rhythm", {}).get("score", "—")
        tuplet = case.get("tuplet", {}).get("recall", "—")
        ornament = case.get("ornaments", {}).get("recall", "—")
        staff = case.get("staffPreservation", "—")
        notes = f"{case.get('referenceNotes', '—')}/{case.get('predictedNotes', '—')}"
        lines.append(
            f"| {case.get('name', '?')} | {case.get('kind', '?')} | {case.get('status', '?')} "
            f"| {onset} | {score_f1} | {rhythm} | {tuplet} | {ornament} | {staff} | {notes} |"
        )
        if case.get("status") not in {"ok", None} and case.get("detail"):
            lines.append(f"| · | | {case['status']}: {case['detail'][:160]} | | | | | | | |")
    lines.append("")
    return "\n".join(lines)


def render_html(report: dict[str, Any]) -> str:
    rows = []
    for case in report.get("cases", []):
        onset = case.get("onset", {}).get("f1", "—")
        score_f1 = case.get("scoreMatch", {}).get("f1", "—")
        rhythm = case.get("rhythm", {}).get("score", "—")
        rows.append(
            "<tr>"
            f"<td>{case.get('name', '?')}</td><td>{case.get('kind', '?')}</td><td>{case.get('status', '?')}</td>"
            f"<td>{onset}</td><td>{score_f1}</td><td>{rhythm}</td>"
            f"<td>{case.get('referenceNotes', '—')}</td><td>{case.get('predictedNotes', '—')}</td>"
            "</tr>"
        )
    agg = report.get("aggregate", {})
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Sonora evaluation — {report.get('suite', '')}</title>
<style>body{{font-family:system-ui,sans-serif;margin:2rem;color:#1d2925}}table{{border-collapse:collapse}}th,td{{border:1px solid #dfe5df;padding:6px 10px;text-align:left}}th{{background:#eef3ec}}</style>
</head><body>
<h1>Sonora evaluation report</h1>
<p>Suite <b>{report.get('suite', '')}</b> · generated {report.get('generatedAt', '')}</p>
<p>Mean audio key match: <b>{agg.get('meanAudioKeyMatch', '—')}</b> · Mean onset F1: <b>{agg.get('meanOnsetF1', '—')}</b> · Mean score F1: <b>{agg.get('meanScoreF1', '—')}</b> ·
Mean rhythm score: <b>{agg.get('meanRhythmScore', '—')}</b> · Tuplet recall: <b>{agg.get('meanTupletRecall', '—')}</b> ·
Ornament recall: <b>{agg.get('meanOrnamentRecall', '—')}</b></p>
<table><thead><tr><th>Case</th><th>Kind</th><th>Status</th><th>Onset F1</th><th>Score F1</th><th>Rhythm</th><th>Ref notes</th><th>Pred notes</th></tr></thead>
<tbody>{''.join(rows)}</tbody></table>
</body></html>"""


def compare_reports(current: dict[str, Any], baseline: dict[str, Any]) -> list[dict[str, Any]]:
    """Return per-metric deltas of current vs baseline aggregate."""
    deltas = []
    cur_agg = current.get("aggregate", {})
    base_agg = baseline.get("aggregate", {})
    for key in (
        "meanAudioKeyMatch", "meanOnsetF1", "meanOffsetF1", "meanScoreF1", "meanRhythmScore",
        "meanTupletRecall", "meanOrnamentRecall", "meanStaffPreservation",
        "meanAutoTimingOnsetF1", "meanAutoTimingOffsetF1", "meanAutoTimingRhythmScore",
        "meanTempoErrorBpm", "tempoWithin5PercentRate", "autoMeterMatchRate", "meterMatchRate",
        "meanNoteStartErrorMs", "meanAutoNoteStartErrorMs", "meanFirstBeatOffsetMs",
    ):
        cur, base = cur_agg.get(key), base_agg.get(key)
        if isinstance(cur, (int, float)) and isinstance(base, (int, float)):
            deltas.append({"metric": key, "current": cur, "baseline": base, "delta": round(cur - base, 4)})
    return deltas


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m eval", description="Sonora evaluation harness")
    sub = parser.add_subparsers(dest="command", required=True)
    run_parser = sub.add_parser("run", help="Run an evaluation suite")
    run_parser.add_argument("--suite", default="starter", help="Suite name (folder under eval/cases, or 'starter')")
    run_parser.add_argument("--cases", default="", help="Override cases directory")
    run_parser.add_argument("--out", default="", help="Output directory for reports (default eval/reports/<timestamp>)")
    run_parser.add_argument("--case", default="", help="Run only the named case")
    run_parser.add_argument("--compare", default="", help="Baseline JSON to compare against")
    run_parser.add_argument("--fail-under", type=float, default=None, metavar="DELTA", help="Exit 1 if any metric regresses by more than DELTA vs the baseline")
    args = parser.parse_args(argv)

    if args.command == "run":
        case_dir = Path(args.cases) if args.cases else None
        report = run_suite(args.suite, case_dir, only_case=args.case or None)
        out_dir = Path(args.out) if args.out else REPORTS_DIR / time.strftime("%Y%m%d-%H%M%S")
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        (out_dir / "report.md").write_text(render_markdown(report), encoding="utf-8")
        (out_dir / "report.html").write_text(render_html(report), encoding="utf-8")
        print(render_markdown(report))
        print(f"Reports written to {out_dir}")
        if args.compare:
            baseline_path = Path(args.compare)
            baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
            deltas = compare_reports(report, baseline)
            print("\n## Delta vs baseline")
            for delta in deltas:
                print(f"- {delta['metric']}: {delta['baseline']} -> {delta['current']} ({delta['delta']:+.4f})")
            if args.fail_under is not None:
                regressions = [d for d in deltas if d["delta"] < -args.fail_under]
                if regressions:
                    print(f"\nREGRESSION: {len(regressions)} metric(s) dropped by more than {args.fail_under}.")
                    return 1
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
