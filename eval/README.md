# Sonora evaluation harness

Measures transcription accuracy so every model/quantizer change is justified
by numbers instead of taste. **Run this before and after every Phase 3 change.**

## Quick start

```powershell
# Audio cases need Basic Pitch + TensorFlow. Use the desktop venv (Python 3.11)
# or run inside the Docker image:
desktop\python\dist\venv\Scripts\python.exe -m eval run --suite starter

# One case only:
desktop\python\dist\venv\Scripts\python.exe -m eval run --suite starter --case triplets

# Compare with the baseline and fail CI on regression > 0.05:
python -m eval run --suite starter --compare eval/reports/baseline-2026-12-08/report.json --fail-under 0.05
```

Inside Docker (includes Audiveris for the `score` cases):

```powershell
docker compose run --rm sonora python -m eval run --suite starter
```

Reports land in `eval/reports/<timestamp>/` as `report.json`, `report.md`,
and `report.html`.

## What is scored

| Kind | Input | Pipeline under test | Metrics |
|---|---|---|---|
| `audio` | WAV | `transcribe_audio` (Basic Pitch + quantization) | onset F1, offset F1 (50 ms / 20% rules, mir_eval semantics + cross-checked with mir_eval when installed), exact-measure rhythm score, tuplet recall, ornament recall, key match |
| `musicxml` | MusicXML | production `parse_musicxml` | pitch/beat/duration F1, rhythm score, tuplet recall, ornament recall, staff, voice, and part preservation, key/meter match |
| `score` | PNG page | Audiveris → `parse_musicxml` | same as `musicxml` (reported *unavailable* when Audiveris is not installed) |

Ground truth is parsed with the richer parser in `eval/groundtruth.py`, which
keeps parts, staves, voices, tuplets, ornaments, and key/meter. Production
MusicXML import is scored for pitch, timing, staff, voice, and part preservation.

## Adding cases

**Never commit copyrighted scores or recordings.** Use one of:

1. **Synthetic** — add a generator in `eval/generate_cases.py` (the 8 starter
   cases are generated: triplets, fast scale, 6/8, pedaled chords, key change,
   ornaments, two-voice counterpoint, waltz) or a rendered page via
   `eval/generate_page.py`.
2. **Public domain** — Bach, Mozart, Kuhlau, Byrd, Couperin, Chopin from IMSLP
   (check the specific edition's licence), rendered from MusicXML.
3. **Your own recordings** — record yourself playing; put files in a *private*
   folder outside git (e.g. `eval/private/`, already git-ignored) with a
   hand-made ground-truth MusicXML/MIDI next to them.

To add a case: drop `name.wav` + `name.musicxml` (or `name.png`) into
`eval/cases/`, then add an entry to `eval/cases/manifest.json`:

```json
{ "name": "my-case", "kind": "audio", "input": "my-case.wav",
  "ground_truth": "my-case.musicxml", "tempo": 96, "meter": "4/4",
  "beats_per_bar": 4.0, "instrument": "Piano", "categories": ["rhythm"] }
```

## Dependencies

`eval/requirements-eval.txt` (`mir_eval`, `mido`). The core metrics in
`eval/metrics.py` are pure Python; mir_eval is only a cross-check. Audio cases
need the app's own stack (`server/requirements.txt`) plus TensorFlow.

## Baseline

`eval/BASELINE.md` retains the Phase 2 comparison baseline and records the
Phase 3 results. After an improvement lands, re-run it; `--compare ... --fail-under`
gates regressions in CI.
