# Changelog

## Setup - Basic Pitch needs Python 3.11 (2026-12-30)

- Documented and pinned the Python 3.11 requirement for server installs.
  Basic Pitch 0.4.0 is the latest release and requires TensorFlow <2.15.1,
  which has no Python 3.12 packages, so `pip install -r server/requirements.txt`
  fails on Python 3.12. The Docker image and the direct server setup now both
  use Python 3.11; the desktop build keeps its Python 3.12 ONNX Runtime bundle.
- Added the direct server setup steps to `README.md` and
  `docs/SONORA_GUIDE.md`, a requirement note in `server/requirements.txt`,
  and a deployment test that checks the requirement and setup docs.
- Verified real Basic Pitch 0.4.0 and TensorFlow 2.15.0 on Python 3.11 with
  WAV, MP3, MP4, silent video, and YouTube transcription jobs, and real
  Audiveris 5.7.0 on PNG and PDF pages plus a cancelled OMR job. No runtime
  code change was needed.

## Desktop 1.2.28 - Finished jobs expire while the server keeps running (2026-12-29)

- Security audit fix: finished jobs were only swept on server shutdown, so a
  job older than the retention period was still readable over HTTP until a
  restart. Reading or cancelling a finished job past its retention period
  now returns not found and frees the record. New submissions also sweep
  finished jobs that are past retention.
- Added a queue test in `server/test_phase1.py`.

## Desktop 1.2.27 - Job access fails closed when authentication is required (2026-12-29)

- Security audit fix: the job read and cancel checks allowed any signed-in
  user to read or cancel a job whose stored owner id was empty while
  authentication was required. The check now requires a signed-in user id
  that matches the job owner in auth-required mode, and stays open for local
  use when authentication is off.
- Added `_job_access_allowed` and an HTTP-level test in `server/test_phase1.py`
  for owner access, another user, and an unowned job.

## Desktop 1.2.26 - Song analysis rejects invalid archive item or track (2026-12-29)

- Security audit fix: `/api/songs/analyze` queued a job for any identifier and
  file name, even a path traversal name or an unsupported extension, then
  failed later in the worker. It now checks the archive identifier, track name,
  and audio extension up front and returns HTTP 422. The worker keeps its own
  checks too.
- Added a regression test in `server/test_phase1.py`.

## Desktop 1.2.25 - YouTube download passes the validated canonical URL (2026-12-29)

- Security audit fix: `/api/youtube/download` validated the submitted YouTube
  URL but passed the original string to yt-dlp. It now downloads the
  canonical `https://www.youtube.com/watch?v=<id>` URL, as transcription
  already did, so query extras or alternate URL forms do not reach yt-dlp.
- Added a regression test in `server/test_phase1.py`.

## Desktop 1.2.24 - Static file paths with null bytes return 404 (2026-12-29)

- Security audit fix: a raw request for `/static/%00` raised an unhandled
  exception and returned HTTP 500. The static mount now rejects a path with a
  null byte with HTTP 404. Existing traversal requests already returned 404.
- Added a regression test for null bytes and traversal paths in
  `server/test_phase1.py`.

## Desktop 1.2.23 - Analysis result toasts use correct plurals (2026-12-29)

- End-to-end feature audit fix: successful analysis toasts said "2 notes
  transcribed across 1 measures" and "9 notes read across 3 measures". They now
  say "1 measure" for one measure and keep "measures" for other counts, and
  the note count uses the same singular and plural rule.
- Added `SonoraJobStore.countText`, a pure unit test, and a source-level
  regression test in `static/test-feature-audit.js`.

## Desktop 1.2.22 - Expired job message stays visible with Retry (2026-12-29)

- End-to-end feature audit fix: after reopening Analyze for a saved job that
  expired on the server, the Retry button appeared but the error text was
  empty. Opening the dialog no longer clears the error. Changing the input
  type clears the old error and hides its Retry button.
- Added a source-level regression test in `static/test-feature-audit.js`.

## Desktop 1.2.21 - Loop playback stays on the loop end measure (2026-12-29)

- End-to-end feature audit fix: at the boundary of a one-measure loop the
  playback status flashed "Measure 2 - beat 1" even when the score has one
  measure or the loop covers measure 1 only. The playhead beat is now clamped
  to the last beat of the selected range, so the status stays on the loop end
  measure until playback wraps.
- Added `SonoraPractice.clampPlayheadBeat` with a test in
  `static/test-practice.js`.

## Desktop 1.2.20 - Flute guidance rows remove repeated labels (2026-12-29)

- End-to-end feature audit fix: the flute guidance card printed the row label
  twice, for example "Flute keys: Flute keys: T L1 L2 L3 ..." and "Keys to
  cover: Cover these keys: ...". The card now strips a repeated label prefix,
  and the flute key text lists the key names as the row value. The key names,
  finger names, register text, and press or hold wording are unchanged.
- Added `SonoraGuidance.stripLabelPrefix` with tests in
  `static/test-guidance.js`.

## Desktop 1.2.19 - Part name follows a default instrument change (2026-12-29)

- End-to-end feature audit fix: changing the score instrument from Piano to
  Guitar, Violin, Flute, or Other updated the part instrument but left the
  default part name as Piano. The parts panel and note table then showed
  `P1 · Piano` beside Guitar fingerings. Changing a part instrument directly
  had the same stale name. A part whose name still equals the old instrument
  now takes the new instrument name, while a custom part name is kept.
- Added `SonoraParts.partNameForInstrument` with a test in
  `static/test-parts.js`.

## Desktop 1.2.18 - Cancel stops the running OMR process (2026-12-29)

- End-to-end feature audit fix: Cancel on an OMR job marked the job cancelled
  only after Audiveris exited, which took about 30 seconds, and the process
  kept running in the meantime. Job records now carry a cancel event. Score
  recognition passes it to the guarded subprocess runner, which starts the
  tool in its own process group and stops the group on cancel with SIGTERM
  first and SIGKILL after a one second grace period. The cancel endpoint and
  job status report `cancelled` at once, and the worker removes the job
  working directory after the process group exits.
- Added `server/test_phase1.py` tests: a queue test with a long fake job and
  child process that checks both processes are gone and the temp folder is
  removed, and an HTTP test that cancels a running score job and checks the
  cancel response and job status are `cancelled` and the worker is gone.
- Browser check: Cancel during a PDF OMR run showed "The analysis was
  cancelled." in about 1.2 seconds, and no Audiveris or Java process remained.

## Docs - Feature paths and practice controls (2026-12-29)

- README now points YouTube download/transcription to the **Songs** screen
  (**YouTube link** tab) and audio/video-to-score transcription to the
  **Analyze** dialog, instead of the unreachable Discover screen.
- `docs/USER_GUIDE.md` notes that the auto-detect timing option appears only
  for Audio and Video, that the Practice section has Pause and Resume, and
  that the guide shows Step X of Y. Audio and video instructions now say to
  tick auto-detect instead of assuming it is already ticked.

## Desktop 1.2.17 - Hide cloud actions while signed out (2026-12-29)

- End-to-end feature audit fix: the Account and cloud scores dialog showed
  enabled "Sync now" and "Sign out" buttons even when no account was signed in.
  Both buttons now stay hidden until an account is signed in. The sign-in,
  create-account, and reset-password controls remain available.
- Added a source-scan regression test in `static/test-feature-audit.js`.

## Desktop 1.2.16 - Pause and resume in the Practice section (2026-12-29)

- End-to-end feature audit fix: the Practice section only offered Play and Stop,
  while the Studio play deck also offered Pause and Resume for a score
  playback session. The Practice section now shows a Pause button while a
  section or score plays and a Resume button while it is paused, using the same
  Play and Stop area and the same live status line. Pause, Resume, and Stop
  keep the loop, count-in, speed, and tempo settings.
- Added a source-scan regression test in `static/test-feature-audit.js`.

## Desktop 1.2.15 - Guide counters count steps, not notes (2026-12-29)

- End-to-end feature audit fix: the Studio Note guide and the Practice section
  guide counted grouped coach steps but labelled them as notes, so a score with
  chords showed a total smaller than its note count (for example "Note 1 of
  25" on a 26-note score). Both guides now say "Step X of Y", matching the
  Guided coach counter and what the guide actually advances through.
- Added a source-scan regression test in `static/test-feature-audit.js`.

## Desktop 1.2.14 - Analyze timing controls follow the input type (2026-12-29)

- End-to-end feature audit fix: the Analyze dialog showed the "Auto-detect tempo
  and meter" checkbox on the Score tab, where tempo and meter are not used for
  score images. The checkbox and its hint now appear only for Audio and Video.
  Opening the Score tab clears auto-detect and enables the manual tempo and
  meter fields, so a score run never sends a stale auto-detect setting.
- Added `static/test-feature-audit.js` to the JS test command.

## Desktop 1.2.13 - Sheet photo and low-resolution preprocessing (ACC-1) (2026-12-29)

- ACC-1 from `docs/BRAINSTORM_UI_AND_ACCURACY.md`. Public-domain sheet page cases
  added first: `ode-to-joy` (Beethoven) and `twinkle-star` (traditional) as
  single-staff MusicXML and rendered pages, with photo (skew 2.5 degrees, dim,
  blur), low-contrast (`-dim`), and low-resolution (`-lowres`) variants. Suite
  now has 20 cases: 8 audio, 3 MusicXML, 9 page cases.
- Eval page renderer fixes (`eval/generate_page.py`): notes use half-space staff
  offsets, line notes move to a natural space, accidentals are drawn from the
  spelled pitch, ledger lines are drawn, time signature digits use SMuFL glyphs,
  clef and time signature appear only at the start of each system, the text
  fallback uses a scalable font when system fonts are missing, and noteheads
  are sized for Audiveris to read. `score_omr_case` scores variants against the
  clean base page name.
- Measured with Audiveris 5.11.0 on the same machine: `waltz-photo` score F1
  0.4 to 1.0, `key-change-photo` 0.2 to 0.4, mean OMR F1 0.4977 over 9 page
  cases (`eval/reports/acc1-cases-2026-12-29/`).
- Preprocessing profiles in `server/score_preprocessing.py`, chosen from image
  statistics:
  - `photo` when the estimated staff skew is at least 0.3 degrees with enough
    projection strength: rotate the page flat (up to 5 degrees) before
    recognition.
  - `lowres` when the long edge is below 1600 px: enlarge up to five times
    (was three) and stretch contrast from the 1st to 99th percentile.
  - `photo-lowres` when both apply. Clean scans and dim pages keep the old
    pipeline. A contrast stretch and Otsu threshold were also measured on the
    dim page and did not change its F1 (0.6545), so they are not used there.
- End-to-end eval after profiles (`eval/reports/acc1-profiles-2026-12-29/`):
  mean score F1 0.6233 to 0.7647, mean rhythm score 0.5625 to 0.5987, gate
  passed. OMR mean F1 over recognised page cases 0.4977 to 0.6764:
  `ode-to-joy-photo` 0.28 to 0.6545, `twinkle-star-photo` 0.5106 to 0.7451,
  `ode-to-joy-lowres` 0.2222 to 0.5455, `ode-to-joy-dim` unchanged 0.6545,
  `key-change-photo` unchanged 0.4. Audio onset 0.9261 and offset 0.9094 are
  unchanged.
- The result now records `preprocessProfile` and adds a review note when photo
  or low-resolution preprocessing ran, for example "Photo preprocessing ran on
  this page: deskewed by 2.5 degrees before recognition."
- Not measured: `pedaled-chords-photo` still has no readable pitched notes
  with Audiveris (its single 4/4 bar holds 8 beats of chords); it is reported
  as unavailable.
- Tests: server `test_score_preprocessing.py` adds skew estimation, photo
  profile, and default profile tests; `test_main.py` adds profile recording.
  Eval `test_eval.py` adds page case and renderer tests. `npm test` passes: JS
  151/151, Python 170 OK (3 skipped), eval 18 OK.
- Desktop version 1.2.13. Service worker cache is `sonora-shell-v31`. Desktop
  files synced with `node desktop/build/sync_web.js`.

## Desktop 1.2.12 - Non-piano instrument paths: range, fingering, parts, and guidance (2026-12-28)

- Final audit of every non-piano instrument path (Guitar, Violin, Flute, Other, and Auto-detect). Real defects fixed; no redesign.
- MusicXML import (`parse_musicxml`): reads `<transpose>` from each part. A guitar part written an octave higher now loads at sounding pitch (written C4 becomes C3, string 5 fret 3). Each part keeps its own instrument from its part name (for example "Violin I", "Acoustic Guitar"): piano parts get hand and finger assignment, guitar, violin, and flute parts get their own fingering, and an unknown extra part becomes Other. Score `parts` metadata now includes `instrument` and `sound`.
- Guitar: top note E6 (MIDI 88) now gets string 1 fret 24 instead of "Outside the guitar range". The default max fret is 24 in `server/instrument_fingering.py` and `static/instruments.js`.
- Flute: high-register fingerings D6 to C7 (MIDI 86 to 96) no longer reuse the low octave shape. C7 is L1 L2 L3 | R1 + G# (thumb off, no Eb key); G6 and G#6 are thumb off; Eb6 uses the Eb5 shape; D6, E6, F6, F#6, A6, Bb6, and B6 use the overblown keys. Fixed in both `static/instruments.js` and `server/instrument_fingering.py`.
- Audio transcription (`transcribe_audio`): tempo and meter estimation now uses only the in-range events. When Auto-detect guesses an instrument whose range holds no note, the score is kept as Other with a review flag instead of failing the user's Auto choice. An explicit instrument still stops with the range message.
- Songs upload instrument list now matches the analysis instruments: Auto-detect, Piano, Guitar, Violin, Flute, and Other (full range). Synth stays a playback sound only.
- Per-part instrument in the browser: review reasons, the Every note table, the score checks, the Note guide, Next up, the guitar held-over line, the target diagram, and practice charts now use each note's own part instrument, so a flute part in a violin score gets flute keys and flute guidance, not violin or piano text. The fingering column heading is "Fingering" when parts mix instruments.
- A new part defaults to the score instrument (not always Piano). The Instrument guess menu includes Other, so an Other score shows Other as selected.
- Editing pitch or part on a note, transposing, changing the score instrument, and changing the guitar tuning or capo now re-annotate only the affected notes with their part instrument. Capo shifts guitar notes (E6 becomes string 1 fret 22 at capo 2).
- Practice charts: the guitar fretboard covers frets 0 to 24 and scrolls sideways; the violin fingerboard extends to the highest needed position (up to 27 semitones above the open E string) with dots for higher positions outside the suggested fingering. Both auto-scroll the current target into view. Practice note preview and the coach "Hear target" button use the note's part sound.
- Studio fix found in the browser check: `reviewedNotes` passed the project sorter to `SonoraReview.flaggedNotes`, which calls the sorter with a note array. That crashed the Studio render for every score in 1.2.11. It now passes a note-list sorter, with a regression test.
- Analyze tips: Violin range text corrected from G3–E7 to G3–G7.
- Tests: JS 151/151 (`npm test`), Python 167 OK (3 skipped), eval 14 OK. New tests cover guitar E6, flute high register, MusicXML transpose, MusicXML ensemble parts, Auto range fallback, tempo event filtering, per-part review reasons, capo range label, mixed next-up, part default instrument, the Studio review sorter, and the per-step target diagram.
- Browser checks (headless Chromium through the preview proxy, server on port 3000): guitar, violin plus flute duet, and flute scores. Checked the Analysis review panel and confidence card (not viewed before in 1.2.11), note table, Instrument guess, guitar TAB and guitar workspace, study focus on E6 and G7 with auto-scroll, coach step 4 E6 with the fretboard target visible, held-over line "A2 (S5 f0)", mixed flute step C7 with the flute chart and key diagram, pitch edit on a guitar note (C4 to D4 gives S2 f3), capo change (D4 gives S2 f1, E6 gives S1 f22), and the Songs instrument list.
- Not fixed: the notation preview still draws a grand staff (treble and bass) for every score; the interactive violin fingerboard shows dots for higher positions where the suggested fingering is on another string; `detect_instrument` still returns a guess without an "unclear" state (ACC-8). External Piano stays piano only.
- Desktop version 1.2.12. Service worker cache is `sonora-shell-v30`. Desktop files synced with `node desktop/build/sync_web.js`.

## Desktop 1.2.11 - Flag reasons, one review threshold, plain-word confidence (2026-12-27)

- ACC-5 first half from `docs/BRAINSTORM_UI_AND_ACCURACY.md`. Every flagged
  note now carries a one-line reason.
- One review threshold: `NOTE_REVIEW_THRESHOLD = 0.45` in `server/config.py`.
  `transcribe_audio` uses it for the low-activation review flag (the server
  used 0.35 before) and for the new `reviewReasons` list on each note. Analyze
  responses send it as `confidence.reviewThreshold`, and the browser reads
  that value with 0.45 as the fallback for old saved scores.
- New `static/review.js` (`window.SonoraReview`) builds the flag list. Reasons:
  **Low activation** (below the threshold), **Outside the flute range (C4 to
  C7)** style text from the score instrument range, **Exact duplicate** (same
  part, voice, pitch, measure, and beat), and **Extends past the bar line**.
  Two voices that share a pitch are not flagged as duplicates. The helper has
  9 tests in `static/test-review.js`.
- Review panel: each chip in "Notes worth checking" shows its reason, and the
  list covers every flagged note, not only low activation. The Every note
  table highlights flagged rows and shows the reason under the activation
  value.
- Confidence card: shows a plain word next to the average activation:
  **High** at 0.75 or more, **Medium** at 0.5 or more, **Check this** below
  0.5. The card text says the number is an average note activation and "not a
  calibrated probability that a note is correct". The server `confidence`
  object adds `word`, `reviewThreshold`, and a plain description; `calibrated`
  stays `false`. No calibration is claimed, and no labelled-note precision or
  recall is reported yet; that needs the labelled set in the second half of
  ACC-5.
- Tests: 3 new server tests in `server/test_instruments.py` (activation
  words, one threshold value, flagged note with `reviewReasons` and payload
  fields). `npm test` passes: JS 142/142, Python 162 OK (3 skipped), eval 14
  OK.
- Desktop version 1.2.11. Service worker cache is `sonora-shell-v29`;
  `static/review.js` is in the app shell. Desktop files synced with
  `node desktop/build/sync_web.js`.

## Desktop 1.2.10 - Instrument-aware audio transcription (2026-12-27)

- ACC-3 from `docs/BRAINSTORM_UI_AND_ACCURACY.md`. `transcribe_audio` now reads
  one settings table per instrument from `server/instruments.py`
  (`TRANSCRIPTION_SETTINGS`, exported as `transcription_settings`,
  `predict_settings_for`, and `note_in_range`). Each row holds the Basic Pitch
  thresholds and the sounding range: Piano A0 to C8, Guitar E2 to E6, Violin
  G3 to G7, Flute C4 to C7, Other the full MIDI range. The ranges match
  `RANGES` in `static/app.js` and the server fingering tables.
- Detected notes outside the resolved instrument's range are dropped before
  tempo, meter, key, and quantization work. This is range rejection for flute,
  violin, guitar, and piano. Auto applies the range of the instrument it
  detects. If every detected note is out of range, the job stops with: "No
  notes were detected inside the Flute range (C4 to C7). Choose Auto or Other
  if the recording uses a different instrument."
- Thresholds stay at the old values (onset 0.5, frame 0.35, 58 ms minimum
  note length). Candidate values were measured with Basic Pitch 0.4.0 on the
  audio cases and did not raise the scores. A stricter setting (0.55 onset,
  0.4 frame, 80 ms) removed the trailing decay event on `guitar-arpeggio`, but
  onset F1 stayed 0.9333 because the held final E4 still splits at the bar
  line. A looser setting (0.45 onset, 0.3 frame, 50 ms) added false notes on
  `flute-melody` (MIDI 98 and 55). The old settings stay, as the brainstorm
  asks when nothing improves.
- Three instrument-tagged audio cases added to `eval/generate_cases.py` and
  `eval/cases/manifest.json`: `flute-melody` (Flute, 7 notes), `violin-study`
  (Violin, 8 notes), and `guitar-arpeggio` (Guitar, 7 notes). The flute audio
  also holds one low G2 tone that is not in the score, so the range filter can
  be scored. Without the filter (instrument `Other`) Basic Pitch returns 9
  notes including two G2, onset F1 0.875; with the flute range it returns the
  7 score notes, onset F1 1.0, and 0 notes outside the range.
- Eval run on 2026-12-27 with the starter suite (14 cases: 8 audio, 3 MusicXML,
  3 OMR unavailable), saved in `eval/reports/acc3-2026-12-27/`. Gate command
  `python -m eval run --suite starter --compare
  eval/reports/baseline-2026-12-08/report.json --fail-under 0.05` passed
  (exit 0).
  - Mean audio onset F1 0.9261 (baseline 0.8059, +0.1202).
  - Mean audio offset F1 0.9094 (baseline 0.7488, +0.1606).
  - Mean rhythm 0.8182 (baseline 0.75), tuplet recall 0.9545 (baseline
    0.875), ornament recall 1.0 (baseline 0.875), staff preservation 1.0.
  - MusicXML score F1 1.0, mean audio key match 0.5.
  - Per audio case: triplets 0.9333, fast-scale 0.9697, six-eight 1.0,
    pedaled-chords 0.7742, waltz-three-quarter 0.8571, flute-melody 1.0,
    violin-study 0.9412, guitar-arpeggio 0.9333. Only flute-melody improves
    (0.875 to 1.0); one case improves by 0.03 or more.
  - Notes outside the instrument range: 0 for flute-melody, violin-study,
    and guitar-arpeggio. The one extra guitar note is a held E4 split at the
    bar line and is inside the guitar range.
- Seven new tests in `server/test_instruments.py` cover the settings table,
  range checks, the thresholds passed to `predict`, flute range rejection
  (drops G2 and C#7, keeps C5, E5, C7), Guitar and Other ranges, and the
  out-of-range error text. `eval/test_eval.py` checks the three instrument
  cases are in the manifest with their files.
- Service worker cache stays `sonora-shell-v28` (no `static/` file changed).

## Desktop 1.2.9 - Pause and Resume in the Studio player (2026-12-27)

- FIX-4 from `docs/BRAINSTORM_UI_AND_ACCURACY.md`. The Studio **Play &
  practice** deck now has a **Pause** button while playing. Pause stops all
  sound and keeps the playhead; the button becomes **Resume** and continues
  from the same point. **■ Stop** still resets playback to the start.
- Pure helpers in `static/practice.js`: `pausePosition(now, playStarted,
  totalSeconds)` and `resumeTimeline({...})`. Six new tests in
  `static/test-practice.js` cover clamping, shifting notes and clicks after a
  pause, a pause during the count-in, a pause at the end, and a looped
  section at 0.5x speed.
- `startPlayback` now builds its plan the same way on resume and shifts the
  event, click, and stop timers with the helper. A loop restart after a
  resume still starts a fresh pass without the count-in. Notes that were
  already sounding when you pause are not re-attacked on resume.
- Browser check on the default score: pause at 0:01 held for 1.6 s, Resume
  advanced to 0:02 and finished cleanly; Stop while paused reset the bar to
  0:00; 0.5x speed (0:11 total), count-in, and a looped section each paused
  and resumed. The audio itself was not heard; only the UI state and timing
  were checked.
- Service worker cache is `sonora-shell-v28`.

## Desktop 1.2.8 - Keep the AI status badge visible on phones (2026-12-27)

- FIX-3 from `docs/BRAINSTORM_UI_AND_ACCURACY.md`. Removed the
  `@media (max-width: 640px) { .ai-status { display: none; } }` rule that
  hid **AI server ready**, **Sign in to analyze**, **AI server offline**, and
  **Models unavailable** on phones.
- Below 640 px the top bar now wraps into two rows: page name and status
  badge, then the account button with Analyze, Import, and Export. The new
  `topbar-break` element forces the split; it is `display: none` on wider
  screens. At 470 px and below, top bar padding stays at 8 px top and bottom.
- `static/test-auth.js` now fails if `.ai-status` is hidden by CSS or if the
  phone wrap rules are removed. Checked in the browser at 360 px and 390 px:
  the badge is visible, the account button shows **Sign in to analyze** in
  full, and the page has no horizontal scroll. Desktop widths are unchanged.
- Service worker cache is `sonora-shell-v27`.

## Desktop 1.2.7 - Analyze jobs resume after reload, and progress text is true (2026-12-27)

- FIX-2 from `docs/BRAINSTORM_UI_AND_ACCURACY.md`. The Analyze dialog saves
  the job id, kind, and start time in `localStorage` under
  `sonora.analysis-job.v1` (new pure helper `static/job-store.js`). On load
  and whenever the Analyze dialog opens, Sonora asks the server about the
  saved job: a running job shows its progress again, a finished job adds the
  score to the library once, and a failed or cancelled job clears the record.
- The saved project carries the job id in `source.jobId`, so a reload cannot
  add the same result twice. If the server restarted or the job expired, the
  dialog shows "That job was not found. It may have expired." with a Retry
  button that opens the file picker again. Cancel still works after a reload.
- Progress text now matches the behavior: "You can close this page. Sonora
  resumes the job when you come back, unless the server restarts." The old
  queue line and upload line no longer use an em dash. The Analyze dialog note
  says the same thing.
- Service worker cache is `sonora-shell-v26` and lists `/static/job-store.js`.
  `static/test-job-store.js` (10 tests) covers record round trips, stale
  records, terminal stages, the progress wording, and the exact missing-job
  message shared with `server/test_phase1.py`.

## Desktop 1.2.6 — Cloud-ready server: PORT binding, sign-in state, and deploy guide (2026-12-26)

- Part 3 cloud readiness. The same Python process serves the website
  (`index.html`, `/studio`, `/static/*`) and the API from one HTTPS origin.
- The server now reads `PORT` (and optional `HOST`) from the environment:
  `python -m server.main` binds `0.0.0.0:$PORT` by default, so common cloud
  hosts can run it. Explicit `--port` / `--host` flags still win, and the
  Electron desktop app still binds `127.0.0.1` only. The public-bind guard
  (`SONORA_REQUIRE_AUTH=true`, or the explicit loopback-only compose override)
  now also applies to the container start command. New pure helper
  `resolve_bind()` in `server/config.py`.
- `Dockerfile` now starts `python -m server.main` (not bare uvicorn), uses
  `PORT` in its health check, sets `PORT=8000`, and sets
  `SONORA_ENABLE_YTDLP=false` in the image instead of enabling it. The image
  still installs FFmpeg/ffprobe, Audiveris 5.7.0 with a headless JRE,
  Tesseract and Basic Pitch, and runs as the non-root `sonora` user.
  `docker-compose.yml` stays loopback-only and passes `PORT` and
  `SONORA_JOB_TEMP_DIR`; its local-only insecure-bind override is explicit.
- Clear sign-in state when `SONORA_REQUIRE_AUTH=true`: new pure module
  `static/auth-state.js` reads the public `/api/health` `authentication.required`
  flag. The top bar shows **Sign in to analyze**, the Analyze dialog shows a
  sign-in notice and disables the run button, and Songs upload/archive
  analysis shows the same clear message and opens the account dialog. A 401
  from any API call or upload marks the sign-in state and opens the dialog
  instead of failing silently. After sign-in the badge returns to
  **AI server ready**. Health checks no longer send the session token.
- Auth, jobs and limits: unauthenticated `POST /api/jobs`,
  `GET /api/jobs/{id}`, `POST /api/jobs/{id}/cancel`, `/api/analyze/*`,
  `/api/search`, `/api/youtube*` and `/api/songs/*` return 401 with a clear
  message; an expired session returns 401 and a Supabase outage returns 503.
  Jobs stay tied to their signed-in owner (another user gets 404). `/api/health`
  stays public for host health checks. Upload size, audio/video duration, PDF
  page and image limits are still enforced server-side, and per-job temporary
  folders (source upload, extracted audio, OMR output) are still removed after
  processing, failure, cancellation, shutdown and on startup sweep. Source files
  are not kept permanently or added to the score result. No service-role key is
  used by the server or the browser.
- New [DEPLOY.md](DEPLOY.md) guide for a non-expert: Render Docker web service
  recommendation, resource needs (2 vCPU, 4 GB RAM recommended, 5–10 GB temp
  disk, one always-on instance), exact build/start commands, the health check
  URL (`/api/health`), Supabase URL settings, the full environment variable
  list, what the image installs (Audiveris, Basic Pitch, ffmpeg/ffprobe), and
  security notes. No deployment was performed and no host account exists in
  this workspace.
- Tests: new `static/test-auth.js` (frontend sign-in state helpers and wiring)
  and `server/test_deploy.py` (PORT/HOST resolution, guarded start command,
  401/404/503 auth responses, owner-only jobs, duration limit, temp cleanup,
  and Docker/deploy/doc consistency). Full suites pass: 116 JavaScript tests,
  152 Python tests pass (3 skipped), and 13 eval tests pass. Docker is not
  installed in this VM, so the image build and container start were not run
  here.
- Service worker cache is now `sonora-shell-v25` and includes
  `static/auth-state.js`. The desktop app is version 1.2.6; `desktop/static/`
  and `desktop/server/` were synced with the web app.

## Desktop 1.2.5 — Play scores on an external MIDI piano from the website and desktop app (2026-12-25)

- New **External Piano** section in Studio, shown for **Piano scores only**.
  It is hidden for Guitar, Violin, Flute, Other and Synth scores. Connect,
  scan, choose the KAWAI KDP120 (or another MIDI output), disconnect, send a
  test note, play on piano, pause, resume, stop, emergency All notes off,
  progress with measure and beat, tempo, velocity, transpose, left hand /
  right hand / both hands, part selection and staff selection. The existing
  per-part mute and solo controls feed the "All audible parts" choice.
- New shared `static/midi.js` module, used by the website, the Electron app
  and mobile web. It adapts version-2 saved scores without changing them and
  converts them to absolutely timed MIDI events: note on and note off for
  every note, chords, silent rests, tempo maps, time signature changes,
  velocities and dynamics, tie chains (one held note, one release),
  tuplet durations, multiple parts and voices, and sustain pedal **only when
  pedal data already exists** (an unmatched pedal-down is released safely).
  Malformed notes and out-of-range transposed notes are skipped, never sent.
- Playback uses one look-ahead scheduler interval with timestamped MIDI
  messages, not thousands of `setTimeout` calls. Chromium does not implement
  `MIDIOutput.clear()`, so when it is missing the scheduler sends events only
  when they are due and never leaves far-future messages queued; browsers
  with `clear()` (Firefox desktop) use the full look-ahead window. Pause
  records the playhead, clears queued output where supported and releases
  held notes; Resume continues from that
  position and retriggers only notes still held across the pause. Stop
  cancels queued output where supported, sends Note Off for every tracked note, lifts the
  pedal when used, sends Reset All Controllers and All Notes Off on the used
  channels, and clears state. Emergency All notes off also sends All Sound
  Off. Page hide, unload, transport errors and device loss release notes.
- New Web MIDI bridge (`static/midi.js`, factory `createWebMidiBridge`). It
  requests `requestMIDIAccess({ sysex: false })`, lists MIDI **outputs
  only**, validates byte arrays, forwards timestamps, and reports
  **connected only after the output port's `open()` resolves and the port
  state is `connected`**. It handles no Web MIDI support, permission denial,
  no devices, an open failure, mid-song disconnect, and automatic
  reconnection when the same output returns. Bluetooth audio devices are
  never listed or connected: only Web MIDI output ports can appear.
  Bluetooth MIDI (BLE MIDI service `03B80E5A-EDE8-4B33-A751-6CE34EC4C700`)
  is selectable only when the browser and operating system expose the piano
  as a MIDI output; browsers cannot pair raw BLE MIDI themselves.
- New pure panel renderer `static/midi-panel.js`, keeping Sonora's card and
  play-deck styling. It includes upload shortcuts that open the existing
  score/PDF/MusicXML, audio (MP3, WAV, M4A and others) and video dialogs.
- Browser and platform support (honest scope, checked December 2026): Web
  MIDI is supported by Chrome 43+, Edge 79+, Opera 30+ and Firefox 108+ on
  desktop, by Chrome for Android, and by Samsung Internet on Android. It is
  **not supported by Safari on macOS, iOS or iPadOS**, or by Firefox for
  Android; browsers on iPhone and iPad use WebKit and have no Web MIDI.
  - **Wired USB MIDI:** works in desktop Chrome/Edge/Opera/Firefox and Chrome
    for Android when the operating system exposes the piano as a MIDI output.
    Android phones need a USB-C/OTG adapter and Android USB MIDI support.
  - **Wireless Bluetooth MIDI:** works only when the OS exposes the KDP120's
    BLE MIDI as a MIDI output (for example macOS Audio MIDI Setup or ChromeOS
    Bluetooth MIDI pairing). Windows and Linux usually need a separate BLE
    MIDI pairing/connector tool. Android Chrome can use BLE MIDI only after
    Android exposes it as a MIDI device; Android has no standard BLE MIDI
    pairing screen, so dependable wireless phone playback needs the later
    native Android app with the Capacitor Kotlin MIDI plugin.
  - The Electron desktop app uses Chromium Web MIDI. Its MIDI permission now
    allows only `midi` (no `midiSysex`) and only for the bundled local app
    page. A Windows/macOS/Linux Electron build was not run in this Linux VM.
- Mobile web improvements: upload progress for analysis jobs via
  `XMLHttpRequest` (including "Uploading <file> — N%"), file picker formats
  for score, audio and video, responsive single-column External Piano
  controls with 44 px touch targets, saved view and MIDI preferences in
  `localStorage`, and saved scores that load and play offline from the
  service worker cache. Service worker cache is now `sonora-shell-v24` and
  includes `midi.js` and `midi-panel.js`. No Capacitor or Android app work
  was started.
- Security and reliability: no SysEx permission, no fabricated connection
  status, escaped device names in the panel, validated MIDI bytes, bounded
  tempo/transpose/velocity ranges, and note cleanup on stop, pause, error,
  disconnect and page exit. Server file limits, auth, RLS and temporary
  cleanup are unchanged.
- Tests: 44 new Node tests in `static/test-midi.js` cover the timeline
  engine, scheduler, pause/resume/stop/panic, sticky-note prevention, large
  scores, tempo and meter changes, ties, parts/voices, hands/staves, pedal,
  malformed notes, bridge discovery/open/permission/disconnect/reconnect,
  and panel rendering. A **mock MIDI output device** is used; this is not a
  substitute for testing a real KAWAI KDP120 on real hardware. Full suites:
  108 JavaScript tests pass, 132 Python tests pass (3 skipped), 13 eval
  tests pass. Browser checks used a mocked Web MIDI port in desktop
  Chromium (including the no-`clear()` Chromium scheduling path). The real KDP120 and real Android phone checks still remain.
- The desktop app is version 1.2.5.

## Desktop 1.2.4 — Professional practice guidance: held keys, hand moves, sequence, and instrument-accurate chords (2026-12-25)

- Every note and chord in Practice section, Guided Coach, Chord Trainer, and
  the Studio Note guide now shows the exact key with octave and written
  spelling (C♯5, "C sharp 5"; never D♭5 for C♯5), the hand and finger by name
  and number, and the hand position. Piano passages add the hand move with
  the interval, for example "Move the right hand up one octave before this
  note: thumb from C4 (middle C) to C5."
- Press and hold are different by word, colour, badge, and diagram: pressed
  keys flash green, held keys stay lit gold. Notes still sounding from an
  earlier step (for example a left-hand C3 under the right-hand D4, or a
  tied note) stay listed as "Keep held from earlier" with the remaining
  beats and seconds, and stay lit on the keyboard and diagram.
- Diagrams fit two octaves around the target keys and centre them on narrow
  screens. Guitar shows string, fret, capo, open string, and the real chord
  shape; violin shows string, finger, position, and bow direction when
  marked; flute shows the keys to cover, hand labels, and octave register.
  Piano key and finger information never appears on those instruments.
- Sequence: the passage score numbers notes in playing order (tied
  continuations share the start number), highlights the current note, and
  the Next up grid shows the current and coming steps with pitch, finger,
  chord name, length in beats and seconds, and hand moves. Playback moves
  the current step, Next up list, score highlight, keyboard or fretboard,
  and the Studio Note guide at each new note onset.
- Timing is given in beats and seconds at the current tempo on every card
  and next-up item, including the total length across ties. Flute chords
  are ordered arpeggios ("Flute plays one note at a time..."); violin chords
  that share a string are arpeggiated; guitar chord-trainer chords use
  playable shapes; mixed-length chords list each release instead of one
  contradictory hold.
- Wording handles ties ("Press once, then keep the key down through the
  tie"), grace notes, staccato, tenuto, rests, ledger lines, and accidentals.
  Chord trainer guidance is left-aligned like the other screens.
- The desktop app is version 1.2.4.

## Desktop 1.2.3 — Windows build and video analysis fixes (2026-12-24)

- Video analysis now resolves `ffprobe` and `ffmpeg` through
  `SONORA_FFPROBE_BIN` / `SONORA_FFMPEG_BIN`, PATH, WinGet packages, and
  common install folders in both the web server and the bundled desktop
  server. The tools run through the guarded subprocess helper with a
  timeout and an output limit instead of bare command names.
- The Electron server environment now keeps a single `PATH` entry on
  Windows, so the bundled Python and FFmpeg folders reach the local server
  even when the system uses `Path`.
- `npm run build:python` now finds `py -3`, `python`, or `python3`, and finds
  the `uv` tool that pip installs beside Python on Windows. No manual
  virtual environment is needed. The README and `desktop/UPGRADE.md` give
  the exact Windows build commands.
- The desktop app is version 1.2.3.

## Desktop 1.2.2 — Clear guidance, mic grading, samples, parts, Songs loop, and practice plan (2026-12-24)

- Clearer practice guidance for piano, guitar, violin, and flute. For the
  current note or chord, every practice screen shows the exact key, string +
  fret + capo, or flute key, the finger number and hand position (for example
  "finger 3 (middle) of left hand, thumb on middle C"), the note name with
  octave, and whether to hold it (with how long) or press it. Press and hold
  are different words with a badge icon.
- Sequence help: a "next up" strip shows the next notes or chords, marks the
  current one, and fades the rest in order. The score view adds order-number
  badges on the notes. Measure boxes stay fixed and notes still do not overlap.
- Microphone play-along grading for the Guided Coach. Pitch comes from the
  device mic through autocorrelation and is graded by the same coach grader
  as MIDI input. Timing compares held duration with the written note length
  and is saved as mic timing in practice history. The mic stops when you
  leave the practice screen or change tools.
- Recorded instrument samples replace synth-only playback. Sixteen bundled
  WAV samples (piano, guitar, violin, and flute, four roots each) are rendered
  locally by `scripts/build-samples.py`; they are original synthesized
  recordings, not third-party recordings. Notes use nearest-root resampling,
  and the synth stays as the Synth sound and as a fallback.
- Separate instrument parts in one score: per-part instrument, sound, mute,
  solo, and playback. The Studio parts panel adds, edits, mutes, and solos
  parts, the notes table has a part column, muted notes are dimmed in the
  score, and playback uses each part's sound. Solo wins over mute.
- Songs player loop, count-in, and slower speeds: 0.5×, 0.6×, 0.75×, 1×, and
  1.25× speed, a measure loop window (from measure / to measure), and a one-bar
  count-in. Loop, count-in, and speed also apply to the arrangement player.
- Adaptive practice plan from weak measures with synced progress. Guided
  Coach runs record per-measure first-try accuracy, skips, and wrong presses.
  The Practice room plan card lists weak measures, merges adjacent weak
  measures into one coach range, and starts the Guided Coach on that range.
  Runs are mirrored into the score's `practiceProgress`, so they travel with
  cloud library sync to other devices. Progress shows whether it syncs with
  the account.
- The desktop app is version 1.2.2. `desktop/server/`, `desktop/static/`, and
  `desktop/index.html` match the web app, including the new
  `static/guidance.js`, `static/mic.js`, `static/samples.js`,
  `static/parts.js`, `static/plan.js`, and `static/samples/*.wav` files. The
  service worker cache is `sonora-shell-v22`.
- Added Node tests for guidance, mic pitch and timing, sample selection,
  parts, Songs loop helpers, coach measure breakdown, and the adaptive plan.
  The full JavaScript, Python, and eval suites pass.

## Desktop 1.2.1 — Instrument detection, guitar workspace, and instrument fingering (2026-12-23)

- New instrument detection for audio and video analysis. Analyze defaults to
  **Auto-detect**. The server guesses Piano, Guitar, Violin, Flute, or the lead
  instrument of a full mix, and stores a confidence value. A guess card shows
  the result and lets the user change the instrument. The choice sets the
  playback sound, range checks, and practice charts.
- New guitar workspace: chord diagrams, TAB with string and fret numbers, five
  tunings (Standard, Drop D, DADGAD, Half step down, Open G), and a capo from
  0 to 12 frets. It appears in Songs, the Practice section panel, and Guitar
  practice. Guitar screens show a fretboard or TAB instead of a piano keyboard.
- Violin, flute, and guitar notes now get their own fingering instead of piano
  finger numbers. Violin notes show string, finger, and position. Flute notes
  show the Boehm key chart from C4 to C7. Guitar notes show string and fret.
  The Practice chart, Guided Coach, and Chord Trainer use the matching chart.
- The desktop app is version 1.2.1. `desktop/server/`, `desktop/static/`, and
  `desktop/index.html` match the web app, including the new
  `static/instruments.js` module and server helper modules.
- Added Node tests for guitar positions, chord shapes, TAB layout, violin and
  flute charts, and note annotation. Added Python tests for detection, lead
  selection, Auto resolution, guitar/violin/flute fingering, and MusicXML plus
  transcription output. Measure boxes stay fixed and notes still do not overlap.

## Desktop 1.2.0 — Practice loop, guided coach, and chord trainer (2026-12-23)

- New Practice Loop & Follow Metronome: choose a measure range and hand,
  repeat the passage, set a tempo override from 20 to 300 BPM, slow it down
  or speed it up, start with a one-bar count-in, and hear a beat metronome
  click with accents on beat one. The same loop and tempo controls appear in
  the Studio play deck, and the playback status shows the loop pass number.
- New Guided Note Coach: shows one note or chord at a time and waits for the
  player. It accepts on-screen piano keys, computer keys (Z X C V B N M for
  C4–B4 and Q W E R T Y U for C5–B5), and Web MIDI keyboards. It counts wrong
  presses, grades first-try accuracy, handles skip and early finish, and
  saves each run in local practice history across scores. The best percentage
  appears on each score card.
- New Chord Trainer game: 8-question build-the-chord rounds on the piano
  keyboard. It shows the named chord, accepts any octave, gives feedback on
  missing or extra keys, tracks score, streak, and best streak, and saves the
  round accuracy to practice history.
- The desktop app now allows Web MIDI permission for the coach and chord
  trainer. `desktop/server/` and `desktop/static/` were synced with the web
  app, and `desktop/index.html` loads the new `practice.js` module.
- Added Node tests for loop plans, coach grading, chord parsing, and chord
  rounds. Fixed measure boxes and the non-overlapping note layout are
  unchanged.

## Desktop 1.1.0 — Songs, new UI, and media tool lookup (2026-12-23)

- The desktop app now finds ffmpeg and ffprobe from `SONORA_FFMPEG_BIN`,
  `SONORA_FFPROBE_BIN`, PATH, WinGet packages such as `Gyan.FFmpeg*`, and
  common install folders. The local server resolves the same paths, so the
  "ffprobe is unavailable" upload error no longer needs a manual PATH change.
- New Songs workspace: upload a full song or search Internet Archive recordings,
  preview the original track, get a chord chart, switch Easy / Medium / Hard,
  choose Piano, Guitar, Violin, Flute, or Synth, play the synthesized
  arrangement, and save a mode as a score. Uploaded audio is kept in the
  browser's IndexedDB for replay; archive tracks stream from their source.
- The web and desktop interfaces were rebuilt with a dark sidebar, a new
  Analyze dialog, a redesigned studio, and a new playback deck.
- The playback engine now uses one look-ahead scheduler with cleanup and a node
  cap. Play, stop, restart, speed, volume, and song chord highlighting share
  the same path.
- Measure cards keep one fixed canvas width. Dense measures compress inside the
  same box instead of widening it; overlapping marks are deduped and voices
  get separate lanes.
- The service worker cache version was bumped and static assets now use a
  network-first strategy, so updated UI files load after an upgrade.
- `desktop/server/` and `desktop/static/` were synced with the updated server
  and web app. Rebuild the desktop installer for your OS as described in
  `desktop/UPGRADE.md`.

## Desktop 1.0.2 — OMR measure cleanup (2026-12-20)

- Score preprocessing keeps the full contrast range instead of clipping 1%
  of dark and light pixels. This preserves faint beam and stem detail on old
  scans.
- OMR cleanup now removes a single-note secondary voice that runs past the
  bar line, removes a spurious dot that makes a beamed measure one sixteenth
  too long, and clips note lengths at the bar line.
- On the "Deep River" scan, measure 5 now has the correct four notes and D5
  eighth-note length, measure 7 has the correct rhythm, and measure 9 has all
  seven vocal notes. The score has 170 unique notes and no duplicate
  noteheads. Measure 10 and the piano part remain correct.
- The Duetto scan is unchanged: 289 notes, no duplicate noteheads, and the
  same review flag.
- The desktop app is version 1.0.2 and its bundled server includes the new OMR
  preprocessing and cleanup. See `desktop/UPGRADE.md` for install steps.

## Desktop 1.0.1 — old-scan OMR fixes (2026-12-20)

- Score preprocessing now upscales smaller scans to a 4500 px long edge and
  applies mild sharpening. On the "Deep River" scan this cuts Audiveris
  duplicate noteheads from 12 to 3 and recovers most of the piano notes in
  measure 9 (5 to 18 notes). Larger images are not enlarged.
- OMR import removes exact repeated noteheads (same part, staff, voice,
  measure, beat, and pitch; the longer note is kept). Deep River now shows
  165 unique notes instead of 164 with crowded duplicates.
- OMR review flags now report removed duplicate noteheads and uncertain
  rhythms from Audiveris, so dense or old scans are marked for review.
- The desktop app is version 1.0.1 and includes the upgraded media checks,
  upload filename preservation, and chord/fingering fixes from the previous
  working changes. See `desktop/UPGRADE.md` for install instructions.

## Phase 1 — Safety and stability (unreleased)

- Analysis now runs as background jobs (`POST /api/jobs`, `GET /api/jobs/{id}`,
  `POST /api/jobs/{id}/cancel`) with stage, percent, ETA, queue position, and
  cancel support. The browser polls with backoff and shows progress; extra
  jobs queue instead of failing with "try again shortly".
- Uploads are streamed to disk with configurable limits (default 100 MB,
  900 s audio/video, 20 PDF pages, image/PDF dimension caps) and rejected
  early with friendly messages. Content signatures are checked for all media
  types before ffmpeg/Audiveris/Basic Pitch touch a file.
- The server refuses to bind a non-loopback interface without
  `SONORA_REQUIRE_AUTH=true` (explicit override:
  `SONORA_ALLOW_INSECURE_PUBLIC_BIND=true`).
- Every subprocess (Audiveris, ffmpeg, ffprobe, yt-dlp) now runs with a
  wall-clock timeout, an output cap, and a per-job working directory.
  Orphaned job directories are swept on startup and expired jobs are removed
  after the retention window.
- yt-dlp download/transcription is off by default
  (`SONORA_ENABLE_YTDLP`), version-pinned, and duration-limited.
- Dockerfile verifies the Audiveris `.deb` SHA-256, pins pip, consolidates
  the apt layer, adds a health check, and provides a writable job temp dir
  for the non-root `sonora` user.
- Cloud sync now uses per-score `updated_at` plus timestamped deletion
  tombstones (`deleted_at`) with documented conflict rules; schema upgrade
  path included.
- Tests: upload limits, job lifecycle/queue/cancel/sweep, cleanup-on-failure,
  bind guard, subprocess guards, and RLS schema assertions (live cross-user
  checks run against Docker Postgres when available).
- Importing `server.main` no longer consumes `sys.argv`, so
  `python -m unittest discover -s server -p "test_*.py"` works directly.
