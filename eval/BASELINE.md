# Baseline evaluation — current system (2026-12-09)

Recorded before any transcription-quality changes (Phase 2). Regenerate with:

```powershell
desktop\python\dist\venv\Scripts\python.exe -m eval run --suite starter --out eval/reports/baseline-2026-12-08
```

Engine: production `transcribe_audio` (Spotify Basic Pitch 0.4.0,
onset 0.5 / frame 0.35 / min-length 58) + quarter-beat quantization, and
production `parse_musicxml`. OMR cases report *unavailable* outside Docker
(no Audiveris on the dev machine); run `docker compose run --rm sonora
python -m eval run --suite starter` for those numbers.

## Aggregate (starter suite, 11 cases: 5 audio, 3 MusicXML, 3 OMR)

| Metric | Value |
|---|---|
| Mean audio onset F1 | 0.8059 |
| Mean audio offset F1 | 0.7488 |
| Mean MusicXML score F1 | 1.0 |
| Mean rhythm (exact-measure) score | 0.75 |
| Mean tuplet recall | 0.875 |
| Mean ornament recall | 0.875 |
| Mean staff preservation | 1.0 |

Full machine-readable report: `eval/reports/baseline-2026-12-08/report.json`
(mir_eval cross-checks agree with the harness metrics to 4 decimal places).

## Per-case findings (these are the Phase 3 targets)

| Case | Result | Diagnosis |
|---|---|---|
| `triplets` (audio) | onset F1 0.43, rhythm 0.0, tuplet recall 0.0 | **A1 confirmed.** Quarter-beat quantization collapses triplet onsets; no tuplet representation survives. |
| `pedaled-chords` (audio) | onset F1 0.77, 19 predicted vs 12 reference, rhythm 0.0 | **A4 confirmed.** Sustained harmonics/sustain create spurious notes; fixed thresholds can't separate chord tones from resonance. |
| `fast-scale` (audio) | onset F1 0.97, rhythm 1.0 | 16th-note runs at 120 BPM on clean tones are handled well. |
| `six-eight` (audio) | onset F1 1.0 | Correct when the user supplies the right meter (A2: meter is user-typed). |
| `waltz-three-quarter` (audio) | onset F1 0.86, rhythm 1.0 | One spurious note; positions otherwise exact. |
| `ornaments` (MusicXML import) | pitch F1 1.0, **ornament recall 0.0** | **A6 confirmed.** Production parser drops trills/mordents/grace notes entirely. |
| `two-voice` (MusicXML import) | pitch F1 1.0, **voice preservation 0.0** | **A3/A9 confirmed.** Both voices merge into one list; voice identity lost. |
| `key-change` (MusicXML import) | pitch F1 1.0, key match ✓ | Pitches/positions survive; score-level key reflects the last signature (per-note key changes are not modelled — Phase 3). |
| `*-photo` (OMR) | unavailable (no Audiveris locally) | Run in Docker; synthetic pages are in `eval/cases/*.png`. |

## Caveats

- Synthetic tones are cleaner than real recordings; real-world numbers will
  be lower. Treat this as a regression suite, not a Grade-6 readiness score.
- Audio onset F1 uses the standard ±50 ms window; the harness's own matcher
  and mir_eval 0.8.2 agree exactly on these cases.


## OMR baseline (2026-12-09, Audiveris 5.7.0 in Docker)

The three `score` cases run the whole image path: PNG -> Audiveris -> MusicXML
-> `parse_musicxml`. Before the page renderer drew real Bravura glyphs with
stems and space-aligned noteheads, Audiveris exported an empty score for every
page (`HeadSeeds{}`, zero notes). The renderer in `eval/generate_page.py` now
produces pages Audiveris reads, so these numbers are a real measurement of the
OMR path rather than a measurement of the renderer.

| Case | Result | Diagnosis |
|---|---|---|
| `key-change-photo` | score F1 0.22 (6 ref / 3 pred) | Clef, meter and the pitches it does read are correct; the skewed photo loses about half the heads. |
| `waltz-photo` | score F1 0.0 (3 ref / 2 pred) | Two heads found, wrong staff positions under the photo's rotation. |
| `pedaled-chords-photo` | score F1 0.0 (12 ref / 1 pred) | A dense three-note chord over a wide range needs ledger lines the renderer does not draw, so Audiveris finds one head. |

Report: `eval/reports/baseline-omr/report.json`.

These are the honest limits of a synthetic renderer, not of Audiveris: a
grand staff is not recognised at all, and noteheads more than a space outside
a single treble staff need ledger lines. Improving them is renderer work
(`eval/generate_page.py`), so treat this section as the "before" for any
page-rendering change and re-measure after.
