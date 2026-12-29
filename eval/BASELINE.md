# Baseline evaluation — current system (2026-12-09)

Recorded before any transcription-quality changes (Phase 2). Keep this report as
the regression comparison point; Phase 3 results are recorded below.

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
| Mean audio key match | Not tracked |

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
| `two-voice` (MusicXML import) | pitch F1 1.0, **voice preservation 0.0** | **A3/A9 confirmed at baseline.** The editor previously lost voice identity. |
| `key-change` (MusicXML import) | pitch F1 1.0, key match ✓ | Baseline importer retained only a final score-level key. |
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

## Phase 3 checkpoint (2026-12-09)

The schema-v2 importer now retains part, voice, staff, tie, tuplet, ornament,
key, meter, and tempo-map data. Audio uses key-aware enharmonic spelling and a
triplet-aware quantizer. MusicXML accuracy remains unchanged while voice,
part, tuplet, and ornament fidelity improve; audio onset/offset scores improve
on the starter suite. The key estimate is a pitch-profile heuristic and must
be reviewed, especially on short or harmonically sparse recordings.

| Metric | Phase 2 baseline | Phase 3 |
|---|---:|---:|
| Mean audio onset F1 | 0.8059 | 0.9202 |
| Mean audio offset F1 | 0.7488 | 0.8916 |
| Mean MusicXML score F1 | 1.0 | 1.0 |
| Mean rhythm (exact-measure) score | 0.75 | 0.75 |
| Mean tuplet recall | 0.875 | 0.9375 |
| Mean ornament recall | 0.875 | 1.0 |
| Mean staff preservation | 1.0 | 1.0 |
| Mean audio key match | Not tracked | 0.75 |

The comparison gate passes at `--fail-under 0.05`. OMR remains unavailable
outside Docker when Audiveris is not installed; it is not counted as an error.
See `eval/reports/phase3-2026-12-09/report.json` for the full checkpoint.

## ACC-3 checkpoint (2026-12-27)

Instrument-aware range rejection added to `transcribe_audio`; Basic Pitch
thresholds are unchanged because alternative values did not raise the scores.
Three instrument-tagged audio cases were added: `flute-melody` (Flute),
`violin-study` (Violin), `guitar-arpeggio` (Guitar). The flute audio also
holds one low G2 tone that is not in the score; with the flute range (C4 to
C7) it is dropped, without the filter (instrument `Other`) it produces two
extra G2 notes and onset F1 0.875.

| Metric | Phase 2 baseline | ACC-3 (14 cases) |
|---|---:|---:|
| Mean audio onset F1 | 0.8059 | 0.9261 |
| Mean audio offset F1 | 0.7488 | 0.9094 |
| Mean MusicXML score F1 | 1.0 | 1.0 |
| Mean rhythm (exact-measure) score | 0.75 | 0.8182 |
| Mean tuplet recall | 0.875 | 0.9545 |
| Mean ornament recall | 0.875 | 1.0 |
| Mean staff preservation | 1.0 | 1.0 |
| Mean audio key match | Not tracked | 0.5 |

Per audio case: triplets 0.9333, fast-scale 0.9697, six-eight 1.0,
pedaled-chords 0.7742, waltz-three-quarter 0.8571, flute-melody 1.0,
violin-study 0.9412, guitar-arpeggio 0.9333. Out-of-range notes: 0 for the
three instrument cases. The comparison gate passes at `--fail-under 0.05`.
Full report: `eval/reports/acc3-2026-12-27/report.json`.

## ACC-1 checkpoint (2026-12-29)

The starter suite now has 20 cases: 8 audio, 3 MusicXML, and 9 sheet page cases.
Two public-domain tunes (`ode-to-joy`, `twinkle-star`) were added as clean pages
plus photo (skew 2.5 degrees, dim, blur), low-contrast (`-dim`), and
low-resolution (`-lowres`) variants. The page renderer was fixed, and
`server/score_preprocessing.py` now picks a measured profile: `photo` deskews
tilted pages, `lowres` enlarges up to five times with a 1 to 99 percent
contrast stretch, and clean or dim pages keep the old pipeline. Measured with
Audiveris 5.11.0 on the same VM:

| Metric | Before (old renderer, 3 page cases) | After cases and renderer | After profiles |
|---|---:|---:|---:|
| Mean OMR F1 over recognised page cases | 0.3000 (2 cases) | 0.4977 (9 cases) | 0.6764 (8 cases) |
| `waltz-photo` score F1 | 0.4 | 1.0 | 1.0 |
| `key-change-photo` score F1 | 0.2 | 0.4 | 0.4 |
| `ode-to-joy-photo` score F1 | not present | 0.28 | 0.6545 |
| `twinkle-star-photo` score F1 | not present | 0.5106 | 0.7451 |
| `ode-to-joy-lowres` score F1 | not present | 0.2222 | 0.5455 |
| `ode-to-joy-dim` score F1 | not present | 0.6545 | 0.6545 |
| Mean score F1 (suite aggregate) | 0.72 (5 measured score cases) | 0.6233 | 0.7647 |
| Mean audio onset F1 | 0.9261 | 0.9261 | 0.9261 |
| Mean audio offset F1 | 0.9094 | 0.9094 | 0.9094 |

`pedaled-chords-photo` has no readable pitched notes (unavailable) before and
after; it is excluded from the OMR mean, which is why the profile mean is over
8 cases. Reports: `eval/reports/acc1-cases-2026-12-29/report.json` and
`eval/reports/acc1-profiles-2026-12-29/report.json`. The comparison gate against
the cases baseline passes at `--fail-under 0.05`.

Note: the older `eval:baseline` script compares against
`eval/reports/baseline-2026-12-08/report.json`, where the page cases were
unavailable and `meanScoreF1` was 1.0. With Audiveris installed those cases are
now scored, so compare page changes against the latest checkpoint report.
