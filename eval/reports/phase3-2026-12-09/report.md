# Evaluation report — starter

Generated: `2026-12-10T14:33:23Z`

## Aggregate

| Metric | Value |
|---|---|
| Mean audio key match | 0.6 |
| Mean audio onset F1 | 0.9202 |
| Mean audio offset F1 | 0.8916 |
| Mean MusicXML score F1 | 1.0 |
| Mean rhythm (exact-measure) score | 0.75 |
| Mean tuplet recall | 0.9375 |
| Mean ornament recall | 1.0 |
| Mean staff preservation | 1.0 |

Cases: 8 ok / 3 unavailable / 0 errors (of 11).

## Cases

| Case | Kind | Status | Onset F1 | Score F1 | Rhythm | Tuplet R | Ornament R | Staff | Notes (ref/pred) |
|---|---|---|---|---|---|---|---|---|---|
| triplets | audio | ok | 1.0 | — | 0.0 | 0.5 | 1.0 | — | 7/7 |
| fast-scale | audio | ok | 0.9697 | — | 1.0 | 1.0 | 1.0 | — | 16/17 |
| six-eight | audio | ok | 1.0 | — | 1.0 | 1.0 | 1.0 | — | 6/6 |
| pedaled-chords | audio | ok | 0.7742 | — | 0.0 | 1.0 | 1.0 | — | 12/19 |
| key-change | musicxml | ok | — | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 6/6 |
| ornaments | musicxml | ok | — | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 5/5 |
| two-voice | musicxml | ok | — | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 5/5 |
| waltz-three-quarter | audio | ok | 0.8571 | — | 1.0 | 1.0 | 1.0 | — | 3/4 |
| waltz-photo | score | unavailable | — | — | — | — | — | — | —/— |
| · | | unavailable: Audiveris is not installed or AUDIVERIS_BIN is not configured. Install the official Audiveris CLI or use the provided Docker image. | | | | | | | |
| pedaled-chords-photo | score | unavailable | — | — | — | — | — | — | —/— |
| · | | unavailable: Audiveris is not installed or AUDIVERIS_BIN is not configured. Install the official Audiveris CLI or use the provided Docker image. | | | | | | | |
| key-change-photo | score | unavailable | — | — | — | — | — | — | —/— |
| · | | unavailable: Audiveris is not installed or AUDIVERIS_BIN is not configured. Install the official Audiveris CLI or use the provided Docker image. | | | | | | | |
