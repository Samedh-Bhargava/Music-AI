# Evaluation report — starter

Generated: `2026-12-27T07:58:40Z`

## Aggregate

| Metric | Value |
|---|---|
| Mean audio key match | 0.5 |
| Mean audio onset F1 | 0.9261 |
| Mean audio offset F1 | 0.9094 |
| Mean MusicXML score F1 | 1.0 |
| Mean rhythm (exact-measure) score | 0.8182 |
| Mean tuplet recall | 0.9545 |
| Mean ornament recall | 1.0 |
| Mean staff preservation | 1.0 |

Cases: 11 ok / 3 unavailable / 0 errors (of 14).

## Cases

| Case | Kind | Status | Onset F1 | Score F1 | Rhythm | Tuplet R | Ornament R | Staff | Notes (ref/pred) |
|---|---|---|---|---|---|---|---|---|---|
| triplets | audio | ok | 0.9333 | — | 0.0 | 0.5 | 1.0 | — | 7/8 |
| fast-scale | audio | ok | 0.9697 | — | 1.0 | 1.0 | 1.0 | — | 16/17 |
| six-eight | audio | ok | 1.0 | — | 1.0 | 1.0 | 1.0 | — | 6/6 |
| pedaled-chords | audio | ok | 0.7742 | — | 0.0 | 1.0 | 1.0 | — | 12/19 |
| key-change | musicxml | ok | — | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 6/6 |
| ornaments | musicxml | ok | — | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 5/5 |
| two-voice | musicxml | ok | — | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 5/5 |
| waltz-three-quarter | audio | ok | 0.8571 | — | 1.0 | 1.0 | 1.0 | — | 3/4 |
| flute-melody | audio | ok | 1.0 | — | 1.0 | 1.0 | 1.0 | — | 7/7 |
| violin-study | audio | ok | 0.9412 | — | 1.0 | 1.0 | 1.0 | — | 8/9 |
| guitar-arpeggio | audio | ok | 0.9333 | — | 1.0 | 1.0 | 1.0 | — | 7/8 |
| waltz-photo | score | unavailable | — | — | — | — | — | — | —/— |
| · | | unavailable: Audiveris is not installed or AUDIVERIS_BIN is not configured. Install the official Audiveris CLI or use the provided Docker image. | | | | | | | |
| pedaled-chords-photo | score | unavailable | — | — | — | — | — | — | —/— |
| · | | unavailable: Audiveris is not installed or AUDIVERIS_BIN is not configured. Install the official Audiveris CLI or use the provided Docker image. | | | | | | | |
| key-change-photo | score | unavailable | — | — | — | — | — | — | —/— |
| · | | unavailable: Audiveris is not installed or AUDIVERIS_BIN is not configured. Install the official Audiveris CLI or use the provided Docker image. | | | | | | | |
