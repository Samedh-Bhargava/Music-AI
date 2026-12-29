# Evaluation report — starter

Generated: `2026-12-29T01:53:32Z`

## Aggregate

| Metric | Value |
|---|---|
| Mean audio key match | 0.5 |
| Mean audio onset F1 | 0.9261 |
| Mean audio offset F1 | 0.9094 |
| Mean MusicXML score F1 | 0.7647 |
| Mean rhythm (exact-measure) score | 0.5987 |
| Mean tuplet recall | 0.9737 |
| Mean ornament recall | 1.0 |
| Mean staff preservation | 1.0 |
| Mean auto-timing onset F1 | 0.8796 |
| Mean auto-timing offset F1 | 0.7849 |
| Mean auto-timing rhythm score | 0.25 |
| Mean tempo error (BPM) | 22.75 |
| Tempo within 5 percent rate | 0.625 |
| Auto meter match rate | 0.25 |
| Meter match rate (given timing) | 0.9474 |
| Mean note start error (ms) | 0.0 |
| Mean auto-timing note start error (ms) | 7.3388 |
| Mean first beat offset error (ms) | 11.61 |

Cases: 19 ok / 1 unavailable / 0 errors (of 20).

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
| waltz-photo | score | ok | — | 1.0 | 1.0 | 1.0 | 1.0 | 1.0 | 3/3 |
| pedaled-chords-photo | score | unavailable | — | — | — | — | — | — | —/— |
| · | | unavailable: The score engine found no readable pitched notes. | | | | | | | |
| key-change-photo | score | ok | — | 0.4 | 0.0 | 1.0 | 1.0 | 1.0 | 6/4 |
| ode-to-joy | score | ok | — | 0.6667 | 0.25 | 1.0 | 1.0 | 1.0 | 30/24 |
| ode-to-joy-photo | score | ok | — | 0.6545 | 0.25 | 1.0 | 1.0 | 1.0 | 30/25 |
| ode-to-joy-dim | score | ok | — | 0.6545 | 0.25 | 1.0 | 1.0 | 1.0 | 30/25 |
| ode-to-joy-lowres | score | ok | — | 0.5455 | 0.125 | 1.0 | 1.0 | 1.0 | 30/25 |
| twinkle-star | score | ok | — | 0.7451 | 0.25 | 1.0 | 1.0 | 1.0 | 28/23 |
| twinkle-star-photo | score | ok | — | 0.7451 | 0.25 | 1.0 | 1.0 | 1.0 | 28/23 |
