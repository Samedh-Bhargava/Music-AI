# Sonora brainstorm and plan: UI and note accuracy

This is a plan document, not code. It collects ideas to make Sonora's screens clearer and its note detection more accurate. The owner asked for the UI and accuracy to be "maximum and OP". This document turns that into concrete, checkable work.

**The standard we judge by:** a serious piano player should be able to trust the notes and never be confused by the screen. Trust means the player can see which notes are certain and which are not, fix a wrong note in seconds, and know the exact effect of every click. "Never confused" means every job shows what is happening, every error says what to do next, and no control is hidden or silently dead.

**How to read an idea:** each idea lists what it is, why a serious player cares, effort (small, medium, or large), the exact files it touches, and the smallest first version to build. Accuracy ideas also list what to measure, so a claim can be checked against a known reference file instead of a feeling.

**Ground rules for every idea**

- No invented features in the UI. Every new label must match the work it does.
- Any change under `static/` must also run `node desktop/build/sync_web.js` and bump the service worker cache in `sw.js` (currently `sonora-shell-v25`), because the desktop app serves the same static folder.
- Accuracy changes must run the evaluation harness (`eval/README.md`, `python -m eval run --suite starter --compare eval/reports/baseline-2026-12-08/report.json --fail-under 0.05`) before and after.
- New tests go next to the code: `static/test-*.js` for pure front end helpers, `server/test_*.py` for the server.
- Update `CHANGELOG.md`, `desktop/UPGRADE.md`, `desktop/package.json` (and its lock file), and `docs/USER_GUIDE.md` when behavior or labels change. Bump the desktop version when behavior changes.

---

## 1. UI ideas

### UI-1. Analyze preflight before upload

- **What it is:** After you pick a file in the Analyze dialog, show a short summary card: file name, type, size, and the server limit it will be checked against (size, duration, PDF pages, image size). Read the limits from `/api/health`. For audio and video, show the file duration from the browser when it can read it. Block a wrong file type before the upload starts.
- **Why a serious player cares:** You learn in one second that a 30 MB PDF or a 22-minute recording will be refused, instead of waiting through an upload to see an error.
- **Effort:** Small.
- **Files:** `static/app.js` (`runAnalysis`, `checkBackend`, the input handlers near the bottom), `index.html` (the Analyze dialog markup and `#analysis-file-hint`), `static/app.css`, `static/test-auth.js` or a new pure helper test, `docs/USER_GUIDE.md`.
- **Smallest first version:** Show size, type, and the size limit from `state.apiHealth.limits.maxUploadBytes` in the existing `#analysis-file-hint` line, and set the hint color to warning when the file is too large. Keep duration and page checks for the server.
- **Rough edge to avoid:** The browser cannot count PDF pages without extra code. Say "checked on upload" for pages, do not guess.

### UI-2. "Replace current score" or "Add new score" after analysis

- **What it is:** When a score is already open and you analyze another file, ask whether the new result should replace the current score or be added to the library as a new score. Remember the choice as the default. Replacing keeps the score's title and part settings only if the user ticks a box.
- **Why a serious player cares:** Re-scanning page 2 of the same piece should update the score being edited, not create a near-duplicate in the library.
- **Effort:** Small to medium.
- **Files:** `static/app.js` (`runAnalysis` result handling, `state.projects`), `index.html`, `static/app.css`, `docs/USER_GUIDE.md`.
- **Smallest first version:** Add a radio choice in the Analyze dialog, shown only when `current()` exists. "Replace current score" overwrites `notes`, `rests`, `measureCount`, `reviewFlags`, `analysis`, and `source` of the current score, and keeps its `id` and title. Undo is not automatic, so show a toast that warns the previous notes were replaced.

### UI-3. Review mode with step-through flagged notes

- **What it is:** A Review toggle in Studio that turns the page into a focused checklist. It steps through notes worth checking (low model activation, review flags, notes outside the instrument range, overfull measures), one at a time. The matching note is highlighted in the notation and in the Every note table. Keys: J for next, K for previous, Enter to accept, Backspace to delete, and number keys to set the hand. A counter shows "3 of 14 checked". When the list is empty, the mode says the score is ready to export.
- **Why a serious player cares:** Checking 14 flagged notes today means hunting through a long table and a scrolling score. A checklist makes review fast and makes "done" visible.
- **Effort:** Large.
- **Files:** `static/app.js` (review panel, `focusNote`, `renderNotesTable`, keydown handler near line 5294), `index.html`, `static/app.css`, `static/notation.js` (highlight rendering), `static/test-practice.js` or a new pure helper test for the checklist order.
- **Smallest first version:** Use the existing **Analysis review** chips as the engine. Add a "Start checking" button that keeps a small list of unconfirmed ids in `state.reviewQueue`, an "Accept" button that hides the note from the list, and next and previous buttons. Keyboard keys come later.

### UI-4. Notation preview that follows playback and zoom

- **What it is:** Highlight the measure and notes being played in the Notation preview during built-in playback and External Piano playback. Add zoom in and zoom out buttons and click-to-seek: click a measure to start playback there. Keep measure numbers visible while scrolling.
- **Why a serious player cares:** You can hear where you are and jump to the bar you want to fix, instead of guessing from the playhead percentage.
- **Effort:** Medium.
- **Files:** `static/app.js` (`renderMeasure` near line 1669, `renderStudio`, playback progress frame code, `playPlayback`), `static/app.css`, `index.html`.
- **Smallest first version:** Add a `data-measure` value on each measure card, and in the existing playback animation frame toggle an `.is-playing` class on the current measure card. Click a measure card to set the playhead. Skip zoom at first.

### UI-5. Every note table: filter, sort, and bulk edit

- **What it is:** Add a filter row above the table: search by pitch, filter by part, hand, measure range, and "flagged only". Add sort by measure or by confidence. Let the user tick several rows, then change hand, part, dynamic, or delete them together as one undo step.
- **Why a serious player cares:** A 300-note piano score needs fast fixes. "All left-hand notes in measures 8 to 16 belong to the left hand part" should be two clicks, not 30 edits.
- **Effort:** Medium.
- **Files:** `static/app.js` (`renderNotesTable` near line 1724, the change and click handlers, `snapshot` and undo), `static/app.css`, `static/test-parts.js` or a new pure filter helper test.
- **Smallest first version:** Add a "Flagged only" checkbox and a part dropdown that hide non-matching rows on the current page. Add one bulk action: select rows with checkboxes, then "Set hand" for the selection.

### UI-6. Keyboard shortcuts and a help sheet

- **What it is:** One consistent key map for Studio, Practice, and Songs: Space for play and stop, J and K for next and previous note or step, 1 to 5 for hand and answer keys where they apply, U for undo. A "?" key or a Help button opens a short list of all shortcuts. Shortcuts pause when a text field has focus.
- **Why a serious player cares:** A player with hands at the piano keyboard or on the computer keys wants to work without the mouse. Today only the Guided coach and Chord trainer read letter keys.
- **Effort:** Small.
- **Files:** `static/app.js` (the keydown listener near line 5294, the click handler for a new action), `index.html` (Help dialog), `static/app.css`, `docs/USER_GUIDE.md`.
- **Smallest first version:** Space toggles play and stop in Studio when no input is focused. Add the Help dialog that lists the existing coach keys and the new one.

### UI-7. Waveform and click-to-seek for audio-based scores

- **What it is:** For scores made from audio or video, show a waveform bar in Studio with the note positions marked. Click the waveform to move the playhead and hear the recording from there. Loop a bar against the real recording. Keep the audio in the browser only.
- **Why a serious player cares:** The fastest way to judge a transcription is to play the original recording and the score side by side. Bar-level loop against the recording is the core learning tool for a musician.
- **Effort:** Large.
- **Files:** `static/app.js` (audio storage helpers `saveSongAudio` and IndexedDB code, `renderStudio`, playback engine), a new `static/waveform.js` (pure peak computation so it can be tested), `static/app.css`, `index.html`, `sw.js`, `static/test-*.js`.
- **Smallest first version:** Show the original audio in an `<audio>` element inside Studio for audio-based projects (reusing the Songs audio store), show its time next to playback time, and add "Play from here" on a click. Draw the waveform later.

### UI-8. Practice on a real piano from the Practice room

- **What it is:** Show the External Piano card (or a compact version of it) in the Practice room too. Then **▶ Play section** with a loop, slower speed, hand selection, and the metronome can go to the real KAWAI piano. The current practice step can flash in the Note guide on the phone while the piano plays.
- **Why a serious player cares:** Practising a hard bar on the real piano's own sound is the point of having the piano connected. This turns the existing External Piano and Practice loop into one workflow.
- **Effort:** Large.
- **Files:** `static/app.js` (`renderPractice`, practice playback, the External Piano bridge and player wiring), `static/midi.js` (loop and start-from-measure support in the scheduler), `static/midi-panel.js`, `static/app.css`, `static/test-midi.js`, `index.html`.
- **Smallest first version:** Add one button in the Practice section: "Send this loop to the piano". It builds the timeline for the current measure range and hand, uses the External Piano connection if one exists, and loops the range. No new panel yet.
- **Honesty note:** The External Piano engine has only been tested with a mock MIDI device. Fixing a loop on real hardware needs a real KDP120 test.

### UI-9. "Next 10 minutes" practice session

- **What it is:** A single Start session button in the Practice room that builds a short queue from the Adaptive practice plan: warm-up section loop, Guided coach on the weakest measure, then Chord trainer or a full run through. Each block shows its goal and a timer. At the end, show a one-screen summary and update the plan.
- **Why a serious player cares:** The plan already names weak measures and the progress card already stores results. A session joins them into something a player can finish in one sitting.
- **Effort:** Medium.
- **Files:** `static/app.js` (`renderPracticePlan`, `renderPractice`, `plan-practice` click action), `static/plan.js` (`buildPracticePlan` and helpers), `static/app.css`, `static/test-plan.js`.
- **Smallest first version:** A button that starts the Guided coach on the first plan item and, when that run ends, shows a "Next: practice measures A to B" card that starts the next step. No timer yet.

### UI-10. Songs chord editing, transposition, and capo-aware chords

- **What it is:** Click a chord chip in the Songs chord chart to edit its name, add a chord, or remove it. Add a transpose control for the whole song and let the guitar chord diagrams follow the tuning and capo controls that already exist. Save the edited chords with the score.
- **Why a serious player cares:** Chord charts for real songs are estimates. A player who knows the song wants to correct two chords and transpose to their key, not use a wrong chart.
- **Effort:** Medium to large.
- **Files:** `static/app.js` (`buildChordTimeline`, `renderSongWorkspace`, song save path, `seek-chord` action), `static/instruments.js` (chord shape lookup with capo and tuning), `static/app.css`, `static/test-instruments.js`.
- **Smallest first version:** A whole-song transpose control in the song workspace that shifts the displayed and played chords by semitones (not the audio). Editing a single chord comes next.

### UI-11. Mobile layout: bottom transport bar and a phone note editor

- **What it is:** On narrow screens, pin a compact transport bar to the bottom of Studio and Practice: Play or Stop, tempo, loop, and the current measure. Move the playing status there. Open a note's editor in a bottom sheet when a note is tapped instead of asking the user to scroll a wide table.
- **Why a serious player cares:** On a phone, the play button and the notation are far apart today, and the 14-column table is hard to use. Practice on a phone should need one thumb.
- **Effort:** Medium to large.
- **Files:** `static/app.css` (the existing breakpoints near line 620), `static/app.js` (`renderStudio`, `renderNotesTable`, `renderPractice`, playback DOM updates), `index.html`.
- **Smallest first version:** Add a fixed bottom bar for phones in Studio only with **▶ Play** or **■ Stop**, the measure counter, and the External Piano mini status. Keep the table as it is for now.

### UI-12. Camera capture for sheet photos

- **What it is:** On phones, give the sheet input a direct "Take a photo" path using the camera, in addition to the gallery picker. Keep the existing image preview and retake guidance. Say plainly that printed notation gives the best result.
- **Why a serious player cares:** The fastest way to turn a page into a score is a photo taken on the spot. A generic file picker makes that harder than it should be.
- **Effort:** Small.
- **Files:** `index.html` (the `#analysis-file` input attributes), `static/app.js` (the `analysis-kind` change handler that resets `accept`), `static/app.css`, `docs/USER_GUIDE.md`.
- **Smallest first version:** For the Score kind on a touch device, show a second button "Take photo" that opens a hidden file input with `accept="image/*"` and `capture="environment"`. Both inputs feed the same file handler.

---

## 2. Accuracy ideas

Accuracy work needs a fixed reference before code changes. The evaluation harness in `eval/` already scores audio cases (onset F1, offset F1, rhythm score, tuplet recall, key match) and MusicXML and score-page cases (pitch, beat, and duration F1, rhythm score, staff, voice, and part preservation). The starter audio cases are synthetic. Real value needs more public-domain pages and the owner's own recordings in the ignored `eval/private/` folder with hand-made ground truth.

Always remember the limits: Audiveris reads printed notation, not handwriting, and Basic Pitch hears notes as an estimate from one mixed signal. No idea below claims exact truth. Each one names a number that can prove it helped or did not.

### ACC-1. Measured sheet preprocessing profiles

- **What it is:** Add one or two preprocessing profiles to `preprocess_score_image`, chosen by simple image statistics (contrast range, resolution, background colour, skew estimate). For example: "phone photo" gets stronger local contrast and rotation correction; "clean PDF page" stays untouched. Keep the old pipeline reachable as a comparison. Record which profile ran in the result so review can show it.
- **Why a serious player cares:** Most failed or wrong OMR comes from a photo that is dim, tilted, or too low in resolution. Better input is the cheapest accuracy win.
- **Effort:** Medium.
- **Files:** `server/score_preprocessing.py`, `server/main.py` (`recognize_score`, already uses the helper and collects review flags), `eval/generate_page.py` and `eval/cases/manifest.json` (new page cases, including tilted and low-contrast renders), `server/test_main.py` or `server/test_score_preprocessing.py`.
- **Smallest first version:** Add deskew for small angles (0 to 5 degrees) with a test image and measure it on the score cases before adding anything else.
- **What to measure:** pitch F1, beat F1, duration F1, and the number of duplicate noteheads after cleanup on the same fixed set of page images, old pipeline versus new. Nothing merges unless the F1 does not drop and at least one case improves.
- **Status: built in Desktop 1.2.13.** Public-domain page cases added first (Ode to Joy, Twinkle Twinkle Little Star; clean, photo, low-contrast, low-resolution; `eval/reports/acc1-cases-2026-12-29/`) with page renderer fixes: `waltz-photo` score F1 0.4 to 1.0, `key-change-photo` 0.2 to 0.4, mean OMR F1 0.4977 over 9 page cases (Audiveris 5.11). Profiles in `server/score_preprocessing.py`: `photo` (deskew by the estimated angle, up to 5 degrees) and `lowres` (up to five times enlargement plus 1 to 99 percent contrast stretch). Clean and dim pages keep the old pipeline because contrast stretch and thresholding did not raise the dim page score. End to end: OMR mean F1 0.4977 to 0.6764 (`ode-to-joy-photo` 0.28 to 0.6545, `twinkle-star-photo` 0.5106 to 0.7451, `ode-to-joy-lowres` 0.2222 to 0.5455), mean score F1 0.6233 to 0.7647, gate passed (`eval/reports/acc1-profiles-2026-12-29/`). `preprocessProfile` and a review note record which profile ran. `pedaled-chords-photo` is still unreadable (one 4/4 bar with 8 beats of chords) and stays unavailable.

### ACC-2. Rhythm and measure repair with flags, not silent guesses

- **What it is:** A post-OMR pass that checks every measure against the time signature and common note values. It fixes only clear mechanical errors (a beam interpreted as an extra dot, a note crossing a bar line, a voice that overruns by one sixteenth) and turns the rest into named review flags with the measure number. It corrects nothing it cannot explain.
- **Why a serious player cares:** Wrong rhythms and wrong note lengths make playback sound broken, even when the pitches are right. A flag that says "measure 7 is one sixteenth too long" is easier to check than a red note.
- **Effort:** Medium to large.
- **Files:** `server/main.py` (`parse_musicxml` around line 194, `_split_note_across_bars`, OMR cleanup near line 412), `server/notation_meta.py`, `server/music_fidelity.py`, `eval/` score and MusicXML cases, `server/test_main.py`.
- **Smallest first version:** Keep the existing cleanup. Add a check that lists measures where the sum of note and rest lengths does not match the meter and add one review flag per bad measure. Show the measure number in the flag.
- **What to measure:** the count of measures whose length matches the ground truth exactly (the harness "exact-measure rhythm score") and the number of remaining overfull or underfull measures in the MusicXML and score cases.

### ACC-3. Instrument-aware audio transcription settings

- **What it is:** Instead of one Basic Pitch threshold set for every file, pick settings from the instrument guess: piano allows a wider pitch range and longer minimum note length for held notes; flute, violin, and guitar get tighter pitch ranges and shorter minimum length for fast lines. Filter out notes below the instrument's real range (for example flute below C4) before quantization. Keep every setting in one table so the eval suite can compare choices.
- **Why a serious player cares:** Spurious low notes from a flute recording or dropped fast notes in a violin run are the errors a player notices first. The current call in `transcribe_audio` uses the same thresholds for all instruments.
- **Effort:** Small to medium.
- **Files:** `server/main.py` (`transcribe_audio` near line 895), `server/instruments.py` (instrument ranges and detection), `eval/cases/manifest.json` (instrument-tagged cases), `eval/reports/` (new baseline report), `server/test_transcribers.py` or `server/test_instruments.py`.
- **Smallest first version:** Add a small settings table keyed by resolved instrument and use it in `predict`. Add range rejection for flute. Run the eval suite and save the report.
- **What to measure:** pitch F1 and onset F1 per case and on the whole suite compared with the saved baseline, plus the count of detected notes outside the chosen instrument's range (should go to zero).
- **Status: built in Desktop 1.2.10.** `TRANSCRIPTION_SETTINGS` in `server/instruments.py` holds one row per instrument (thresholds plus sounding range), and `transcribe_audio` drops notes outside the resolved instrument's range. Thresholds stay at the old values because candidate values did not raise the eval scores. New cases `flute-melody`, `violin-study`, `guitar-arpeggio`; report in `eval/reports/acc3-2026-12-27/`. Flute onset F1 0.875 to 1.0 with 0 out-of-range notes; suite onset F1 0.9261, gate passed. Desktop 1.2.12 also estimates tempo and meter from the in-range events only, and Auto-detect falls back to Other with a review flag when the guessed range holds no note.

### ACC-4. Beat and tempo tracking that sets the quantization grid

- **What it is:** The beat grid is the weak link between detected note times and the score. Add a lightweight beat tracker on the audio (or improve `estimate_tempo` and `estimate_meter` in `music_fidelity.py`) and use its beat times and phase to place notes in measures, with a check for gradual tempo change. Let the review panel show the first detected beat offset so a user can nudge the grid by a fraction of a beat when the first bar is off.
- **Why a serious player cares:** When the grid is off by half a beat, every note lands in the wrong place even if the pitch and onset are right. A nudge control fixes a whole score in one click.
- **Effort:** Large.
- **Files:** `server/music_fidelity.py` (`estimate_tempo`, `estimate_meter`, `quantize_note`), `server/main.py` (`transcribe_audio` beat mapping), `static/app.js` (a grid nudge control on audio scores, re-quantize action), `eval/metrics.py` and audio cases with known tempo, `server/test_main.py` (music fidelity tests).
- **Smallest first version:** Add a "Grid offset" control in Studio for audio-based scores: shifting it from -0.5 to +0.5 beats re-quantizes the existing source times without calling the model again. Keep the raw source times already stored on notes.
- **What to measure:** exact-measure rhythm score and tuplet recall on the audio suite, tempo error in BPM against the case tempo, and the first-beat offset error in milliseconds on generated cases with a known beat.

### ACC-5. Calibrated confidence and an honest "worth checking" list

- **What it is:** Turn the raw model activation into a probability-like confidence that means the same thing across instruments, using recorded outcomes (how often notes above 0.5 were right). Show it as a plain word next to the number: "High", "Medium", or "Check this". Make the review threshold per instrument and explain each flag in one line: "low activation", "outside flute range", "measure too long". For sheet music, keep saying there is no calibrated score.
- **Why a serious player cares:** Today "45%" has no settled meaning, so players cannot tell whether to check five notes or fifty. A flag list earns trust only if most flagged notes are really wrong.
- **Effort:** Medium to large. The hard part is data: calibration needs labelled wrong notes, which requires the owner to mark mistakes on a set of public-domain and own recordings, or a proxy labelled set built from the eval ground truth.
- **Files:** `server/main.py` (`_activation_for_note`, `transcribe_audio`, confidence payload), `server/config.py` (thresholds as settings), `static/app.js` (`uncertainNotes`, the review panel near line 1771, confidence cards), `eval/metrics.py` (calibration and flag precision and recall), `docs/USER_GUIDE.md` (what the labels mean).
- **Smallest first version:** Add flag-reason text to existing review chips and expose the current 0.45 threshold in one place so tests can check which notes are flagged. Calibrate only after at least 50 labelled notes exist.
- **What to measure:** on the labelled set, the share of flagged notes that are wrong (precision) and the share of wrong notes that are flagged (recall), plus a calibration score (Brier score or a simple reliability table) before and after calibration. A flag list that flags 40% of notes is not useful even with high recall; state a target such as at least 60% precision at a recall of at least 50% before shipping a new threshold.
- **Status: first half built in Desktop 1.2.11.** One review threshold (`NOTE_REVIEW_THRESHOLD = 0.45` in `server/config.py`, sent to the browser), a one-line reason on every flagged note (`static/review.js`, review chips, note table, and server `reviewReasons`), and plain-word confidence card text (High, Medium, Check this) with no calibration claim. Desktop 1.2.12 makes the review reasons and score checks use each note's part instrument (for example "Outside the guitar range (F#2 to F#6)" with capo 2) and fixes the Studio review sorter crash found in the browser check. The labelled set and the precision and recall numbers are not started.

### ACC-6. One-click suggested fixes for common errors

- **What it is:** Extend the review panel with suggestions for the errors that can be detected by rule: a note that is one octave off its neighbours, an exact duplicate notehead, a note outside the instrument range, a note that crosses a bar line, a chord split across bars. Each suggestion shows the current value and the proposed value with an Accept and a Reject button, and accepts go through undo as one step.
- **Why a serious player cares:** Finding the error is half the work; typing the corrected pitch, bar, and length is the slow half.
- **Effort:** Medium.
- **Files:** `server/main.py` (a suggestion list built during OMR import and audio transcription), `static/app.js` (review panel and accept action, `snapshot` undo), `static/app.css`, `server/test_main.py`.
- **Smallest first version:** Detect exact duplicates and out-of-range notes, show them as review flags with a "Remove" or "Move into range" button. Measure how often the suggestion is right on the eval cases.
- **What to measure:** the share of accepted suggestions that match the ground-truth fix on the eval cases, and the number of review flags resolved without opening the note table. Reject rate above about half means the rule is not ready.

### ACC-7. Video: better audio and clearer failure messages

- **What it is:** Check the extracted audio before the model runs (loudness, clipping, silence), warn when the soundtrack is quiet or distorted, and reuse the same instrument-aware settings and beat grid as audio. Offer to analyze the video's audio only when the picture is not needed. Report the actual cause when a video fails, including the tool name and the step.
- **Why a serious player cares:** A phone video of a recital has room noise and distance. Most "transcription failed" video cases are really audio-quality cases, and the user should know that before trying again.
- **Effort:** Medium.
- **Files:** `server/main.py` (`extract_video_audio` near line 714, `_run_video_job`), `server/media.py` (stream checks), `eval/generate_cases.py` and `eval/cases/manifest.json` (a video case built from a synthetic WAV plus a still image), `server/test_main.py`.
- **Smallest first version:** After extraction, measure peak level with ffmpeg and add a review flag when it is very low or clipped. Run the existing audio metrics on the video path.
- **What to measure:** pitch F1 and onset F1 on the video cases compared with the same audio fed directly, and the share of low-audio videos that get a warning before transcription runs.

### ACC-8. Honest instrument detection with an "unsure" state

- **What it is:** Keep the existing detector but add an uncertainty band: when the top two instrument scores are close, show "Instrument unclear" with the two candidates and ask the user to pick, instead of showing a confident wrong guess that sets the wrong range and chart. Show the evidence in one line (pitch range, number of notes sounding at once, attack sharpness). Remember the user's pick for similar files in the same session.
- **Why a serious player cares:** A wrong instrument guess quietly changes the fingering, range checks, and practice screen. An "unclear" question is better than wrong diagrams.
- **Effort:** Medium.
- **Files:** `server/instruments.py` (`detect_instrument`, `resolve_instrument`), `server/main.py` (`transcribe_audio` detection block), `static/app.js` (`instrumentDetectionHtml`, the Instrument guess card), `static/test-instruments.js`, `server/test_instruments.py`.
- **Smallest first version:** Add a confidence threshold in `detect_instrument` and a new `uncertain` flag in the result. Show "Instrument unclear: Piano or Guitar" with two buttons in the guess card. Keep the current behavior when one candidate clearly leads.
- **What to measure:** accuracy on labelled instrument cases in the eval set, reported as a confusion matrix before and after, and the share of "unclear" answers that were close calls (verified by the ground-truth label). "Unclear" should not become a way to avoid a wrong answer; track both accuracy and coverage.

### ACC-9. Chord recognition that uses bass and key

- **What it is:** Replace the rule-only chord timeline with a small template matcher that scores candidate chords against the notes sounding at each beat: bass note first, then the chord tones, with the estimated key as a tie breaker. Fall back to the current code when fewer than three pitch classes are present. Show the three best candidates for a chord in the review panel so the player can pick the right one.
- **Why a serious player cares:** Chord names on the Songs screen and the Study chord chart drive the arrangement and practice tips. A wrong chord name sends the player to the wrong shape.
- **Effort:** Medium.
- **Files:** `server/main.py` (chord timeline builder and `chord_timeline`), `server/songs.py` (if the timeline lives there), `static/app.js` (`buildChordTimeline`, chord chart rendering), `eval/` (new chord cases: simple progressions with known truth in `eval/cases/manifest.json`), `static/test-parts.js` or a new chord test.
- **Smallest first version:** Add the bass-note and key preference to chord naming in a pure helper with unit tests, and show runner-up chords in the chord chart tooltip. Measure root accuracy on 20 synthetic progressions.
- **What to measure:** chord root accuracy and full-chord accuracy per chord segment against the known progression, before and after. Full mixes with vocals will stay low; report them separately from clean piano and guitar cases.

---

## 3. Known rough edges to fold in as fixes

These five came up while writing `docs/USER_GUIDE.md`. Each is a real user-visible problem found in the code, not a guess.

### FIX-1. Discover screen has code but no way in

The function `renderDiscover` exists in `static/app.js` (around line 2708) with **Find scores and recordings**, **Search catalogs**, **Choose audio file**, and **Choose video file**, and the renderer still accepts a view named `discover`. But `index.html` has no sidebar button for it, and no action sets `state.view = "discover"`. The guide had to tell the user the screen is unreachable.

- **Fix:** Add a **Discover** sidebar button (`data-view="discover"`) in `index.html`, make `render()` call `renderDiscover()` for that view, and make the two file buttons open the Analyze dialog with the right kind. Check the button highlight and the breadcrumb title in `render()` (near line 3634) and `setView()` (near line 3657). If the owner prefers fewer screens, remove the dead code and keep only the Songs search tab; do not leave it in between.
- **Effort:** Small.
- **Files:** `index.html`, `static/app.js` (`render`, `setView`, the click handler for `open-audio-analysis` and `open-video-analysis`), `static/app.css`, `sw.js` only if a new asset is added, `docs/USER_GUIDE.md`, `README.md`.
- **Measure of success:** A user can reach **Discover** in one click from the sidebar, run a catalog search, and open the audio or video Analyze dialog from its buttons; a Node or Python test or a small DOM test checks the sidebar entry exists and that `renderDiscover` is used.

### FIX-2. Analyze job is lost if the dialog closes or the page reloads

**Status: built in Desktop 1.2.7.** The job record now survives reloads and a closed dialog. See sprint step 1 below.

`pollJob` (around line 885) only runs while the Analyze dialog is open. Progress text says "You can close this page; Sonora keeps working and the score will appear here." That is false in this build: the job id lives in memory, and no code reconnects on load. A server restart also drops jobs from the queue list.

- **Fix:** Save the active job id and its kind in `localStorage` when a job is created and clear it when the result lands. On app start, and when the Analyze dialog opens, fetch the job by id: show progress again if it is still running, apply the result if finished, and show "That job was not found. It may have expired." with a Retry button if the server forgot it. On the server, `GET /api/jobs/{id}` already returns the owner's job while it is in memory; keep that. If the server restarts, the user gets a clear message instead of a silent loss. Fix the progress text or make it true.
- **Effort:** Medium.
- **Files:** `static/app.js` (`pollJob`, `runAnalysis`, `analyzeSongUpload`, `analyzeArchiveSong`, `setAnalysisProgress`, init at the bottom), `index.html` (a small "Recent analysis" strip in the Analyze dialog), `server/main.py` only if a job lookup for the owner needs changing, `server/test_deploy.py` or `server/test_phase1.py` (job survives and is returned for the owner), `static/test-auth.js` or a new pure job-state helper test, `docs/USER_GUIDE.md`.
- **Measure of success:** Reload the page while a job is running 10 times: in every trial the progress returns and the finished score lands in the library without a new upload. After a server restart, the dialog shows the expired message and a Retry button. Cancel still works after a reload.

### FIX-3. AI status badge is hidden on narrow phones

**Status: built in Desktop 1.2.8.** The badge stays visible at 360 px and 390 px in a two-row phone top bar. See sprint step 2 below.

`static/app.css` hides `.ai-status` below 640 px (`@media (max-width: 640px) { .ai-status { display: none; } }`). On a phone the user loses the only place that says **AI server offline**, **Models unavailable**, or **Sign in to analyze**. The account button partially covers it, but the account button is also clipped at small widths.

- **Fix:** Keep the badge visible on phones as a compact dot or short text, or move the status into the account button and a small line under the top bar. Do not rely on color alone: keep a short word. Check 360 px and 390 px widths with no horizontal scroll.
- **Effort:** Small.
- **Files:** `static/app.css` (the media query near line 631 and `.ai-status` rules near line 497), `static/app.js` (`updateAuthUi`, `checkBackend`), `index.html`, `static/test-auth.js` (a source test like the existing one for `auth-state.js`).
- **Measure of success:** On a 390 px viewport the status text (**AI server ready**, **Sign in to analyze**, **AI server offline**) is visible and readable, the page has no horizontal scroll, and the account button is not cut off.

### FIX-4. Built-in playback has Play, Stop, and Restart but no Pause

**Status: built in Desktop 1.2.9.** The Studio play deck has **Pause** and **Resume**. See sprint step 3 below.

Only the External Piano card has **Pause** and **Resume**. The Web Audio player in Studio stops fully when you press Stop, so a player cannot pause at a hard bar and resume in place. The guide had to list this as a missing feature.

- **Fix:** Add a Pause button and a Resume button to the Studio **Play & practice** deck. Pause records the playhead and stops future notes and holds. Resume continues from the recorded position. Stop keeps its current full reset. Do not copy the MIDI scheduler blindly; test the audio path separately. Keep the practice loop and speed behavior unchanged after resume.
- **Effort:** Medium.
- **Files:** `static/app.js` (`playPlayback`, `stopPlayback`, the playback scheduler and animation frame, the Studio play deck markup, the click handler for `play` and `stop`), `static/app.css`, `index.html` if a dialog or new control needs markup, a new pure helper or test in `static/test-practice.js` (pause position math), `static/test-midi.js` only if shared helpers change, `docs/USER_GUIDE.md`.
- **Measure of success:** Pause at 10 seconds, wait 5 seconds, then Resume: playback continues from the same musical position (within the scheduler tick), no note is repeated from the start, and Stop after Resume clears all sound. A looped section and 0.5× speed still work after one pause and resume. Automated tests cover the position math; the real sound needs one manual check.

### FIX-5. Songs shows the YouTube tab even when YouTube is off

`renderSongTools` (around line 2763) always shows the **YouTube link** tab. The server reports `youtube_download.enabled` in `/api/health` and it is `false` by default. A user who pastes a link gets a 503 message after the fact.

- **Fix:** Read `state.apiHealth.youtube_download.enabled` in `renderSongTools`. When it is false, hide the tab or show it disabled with one line: "YouTube links are off on this server. Use Upload a song or Analyze instead." Keep it visible again when the owner enables it on the server. Update the guide when done.
- **Effort:** Small.
- **Files:** `static/app.js` (`renderSongTools`, `checkBackend`, the `song-tab` action), `static/app.css`, `index.html` if a static note is needed, `docs/USER_GUIDE.md`.
- **Measure of success:** With YouTube off, the Songs screen has two tabs, upload and search, and no link form; with `SONORA_ENABLE_YTDLP=true`, the tab and form return. A simple source or DOM test checks both states.

---

## 4. Ranked list of every idea

Ranked best first by value for a serious player against effort and risk. The total is 26 ideas: 12 UI ideas, 9 accuracy ideas, and 5 fixes.

| Rank | ID | Idea | One-line reason |
|---|---|---|---|
| 1 | FIX-2 | Resume and keep Analyze jobs | Stops a finished transcription from disappearing and makes the current progress promise true. |
| 2 | FIX-4 | Pause and Resume in the built-in player | Daily playback control that is missing today and is cheap to add next to Stop. |
| 3 | FIX-3 | Show the AI status badge on phones | One CSS line removes the phone user's main clue about offline and sign-in states. |
| 4 | ACC-3 | Instrument-aware transcription settings | Directly cuts false low notes and missed fast notes across the most-used input. |
| 5 | ACC-5 | Calibrated confidence and honest flags | Turns the "worth checking" list into a tool the player can trust. Requires labelled data. |
| 6 | UI-1 | Analyze preflight summary | Ends avoidable upload errors and sets the limit expectations before the wait. |
| 7 | ACC-1 | Measured sheet preprocessing profiles | Better photos and skewed scans are the biggest source of OMR errors. |
| 8 | UI-3 | Review mode with step-through flags | Makes checking a flagged score fast and gives a clear finish line. |
| 9 | FIX-1 | Link the Discover screen | Removes dead code or restores a written feature; the guide cannot stay honest otherwise. |
| 10 | ACC-9 | Chord recognition with bass and key | Chord charts drive Songs and practice, and the current labels are rule-only. |
| 11 | UI-5 | Note table filter, sort, and bulk edit | Large scores need fewer clicks to fix a whole part or hand. |
| 12 | FIX-5 | Hide the YouTube tab when off | Stops a confusing 503 path and matches the server's real settings. |
| 13 | UI-4 | Notation highlight, click-to-seek, and zoom | Keeps the player's eyes on the music and jumps to a bar without guessing. |
| 14 | ACC-4 | Beat grid tracking and a grid offset control | A wrong grid ruins every bar, and a nudge control fixes a score in one click. |
| 15 | UI-12 | Camera capture for sheet photos | Makes the main phone input path one tap shorter. |
| 16 | UI-2 | Replace or add after analysis | Prevents near-duplicate scores when re-scanning pages of the same piece. |
| 17 | ACC-6 | Suggested fixes in the review panel | Turns a flag into a one-click correct value for the most common errors. |
| 18 | UI-6 | Keyboard shortcuts and help sheet | Lets a player work with hands on the keys and makes the keys discoverable. |
| 19 | ACC-8 | Honest instrument detection with "unclear" | A guessed wrong instrument quietly corrupts charts and range checks. |
| 20 | UI-9 | "Next 10 minutes" practice session | Joins the plan, coach, and chord trainer into one finishable routine. |
| 21 | UI-11 | Mobile bottom transport bar and note sheet | Fixes the worst phone layout pain, the distance between Play and the score. |
| 22 | UI-10 | Songs chord editing and transpose | Lets a player correct and transpose a song chart to their key. |
| 23 | ACC-7 | Video audio checks and clearer failures | Phone recital videos fail on audio quality, and clear warnings save retries. |
| 24 | ACC-2 | Rhythm and measure repair with flags | Wrong note lengths break playback, but the repair must be careful and flagged. |
| 25 | UI-7 | Waveform and click-to-seek for audio scores | The fastest way to judge a transcription, but it is the largest UI build. |
| 26 | UI-8 | Practice on the real piano from the Practice room | Strong payoff for a player with the KAWAI, but it needs real hardware testing. |

Ordering notes: the top three are small or medium fixes with immediate trust gains. ACC-5 sits high because it unlocks trust, but its real work depends on collecting labelled mistakes first, so the sprint below starts with the part that needs no new data: clearer flag reasons and one threshold. ACC-1 and ACC-2 depend on adding more public-domain page cases to the eval suite before any result can be believed.

---

## 5. First sprint: top five, in build order

Each item is small enough to finish and check before the next starts. Keep app code and docs in the same small commits. Run `npm test` and the eval suite after the accuracy item.

### Sprint step 1: FIX-2, keep and resume Analyze jobs

**Status: done in Desktop 1.2.7.** New helper `static/job-store.js` with `static/test-job-store.js`. The record is saved on upload, resumed on load and when Analyze opens, cleared on finish, fail, cancel or expiry, and Retry opens the file picker again.

- **Scope:** Save the job id with its kind and started time in `localStorage`. Resume polling on load and when the Analyze dialog opens. Apply a completed result once. Show a clear expired message with a Retry button when the server no longer has the job. Correct the progress text so it matches real behavior.
- **Also:** Keep Cancel working after a reload. Clear the saved id when a job finishes, fails, or is cancelled.
- **Measure of success:** 10 out of 10 reloads during a running job restore the progress bar and add the finished score to the library without a new upload. A simulated server restart shows "That job was not found. It may have expired." plus Retry. No duplicate score appears after reload. New automated tests cover the stored job helper and the owner-only job lookup.

### Sprint step 2: FIX-3, show the AI status badge on phones

**Status: done in Desktop 1.2.8.** The 640 px rule that hid `.ai-status` is gone. The phone top bar wraps with a `topbar-break` element, and `static/test-auth.js` fails if the badge is ever hidden again. Browser check at 360 px and 390 px: badge visible, account button full text, no horizontal scroll.

- **Scope:** Change the small-screen CSS and the top bar layout so the status word stays visible at 360 px and 390 px. Keep the account button readable. Update `static/test-auth.js` so the rule cannot silently return.
- **Measure of success:** At 360 px and 390 px widths, the status text is visible, the page has no horizontal scroll, and the account button shows its full text. Check with a real phone viewport in the browser panel, not only by reading CSS.

### Sprint step 3: FIX-4, Pause and Resume in the built-in player

**Status: done in Desktop 1.2.9.** Pure helpers `pausePosition` and `resumeTimeline` in `static/practice.js` with 6 new tests in `static/test-practice.js`. Pause stops all sound and keeps the playhead; Resume rebuilds the same plan and continues from that point. Browser check: pause at 0:01 held, resume advanced to 0:02 and finished; Stop while paused reset to 0:00; 0.5× speed, count-in, and a looped section each resumed correctly.

- **Scope:** Add Pause and Resume to the Studio **Play & practice** deck. Pause records the playhead and stops audio. Resume continues from there. Stop still resets fully. Loop, count-in, and speed keep working.
- **Measure of success:** Unit tests pass for the pause position helper. A manual check plays a score, pauses for 5 seconds, resumes at the same bar, and stops cleanly with no stuck sound. Loop and 0.5× speed each pass one pause and resume cycle. Update the guide and remove the "no Pause" rough edge.

### Sprint step 4: ACC-3, instrument-aware transcription settings

- **Scope:** Add the per-instrument settings table and use it in `transcribe_audio`. Add range rejection for flute. Add at least three instrument-tagged audio cases if the suite lacks them, then run the eval suite and save the report.
- **Measure of success:** On the full audio suite, pitch F1 and onset F1 do not drop below the baseline, and at least two cases improve by 0.03 or more. The count of notes outside the instrument range drops to zero for flute, violin, and guitar cases. The `--compare ... --fail-under 0.05` gate passes. Report the real numbers in `CHANGELOG.md`; if nothing improves, keep the old settings and say so.
- **Status: done in Desktop 1.2.10.** Settings table and range rejection built; three instrument-tagged audio cases added. Eval (14 cases) passed the gate: onset F1 0.9261 (baseline 0.8059), offset F1 0.9094, rhythm 0.8182, tuplet 0.9545, ornament 1.0. Only `flute-melody` improves (0.875 to 1.0, from range rejection); violin and guitar thresholds did not improve, so the old thresholds stay. Out-of-range notes are 0 for all three instrument cases. Report: `eval/reports/acc3-2026-12-27/`.

### Sprint step 5: ACC-5, first half of calibrated confidence

- **Scope:** Add a one-line reason to every flagged note ("low activation", "outside range", "measure too long", "exact duplicate"). Put the flag threshold in one settings value. Make the confidence card say what the number means in plain words. Do not claim calibration until labelled data exists.
- **Also:** Start the labelled set: a small private folder with the owner's own recordings and marked wrong notes, and public-domain pages with known MusicXML. Never commit copyrighted material.
- **Measure of success:** Every flag in the review panel and note table has a reason. On at least 50 labelled notes (from the eval cases or the owner's private set), record how many flagged notes are actually wrong and how many wrong notes are flagged. Publish those two numbers in the plan's next revision. A target for the next sprint is at least 60% precision at 50% recall; below that, retune thresholds before changing the model.
- **Status: first half done in Desktop 1.2.11.** Flag reasons and one threshold (0.45) shipped; confidence card uses plain words and says it is not calibrated. Tests: 9 in `static/test-review.js`, 3 in `server/test_instruments.py`. The labelled set and the two published numbers remain for the next half; do not claim calibration before they exist.

### Cross-instrument fixes (Desktop 1.2.12)

- **Status: done in Desktop 1.2.12.** Non-piano audit and fixes: MusicXML `<transpose>` and per-part instruments, guitar E6 at fret 24 with a 24-fret scrollable practice fretboard, corrected flute high-register fingerings (D6 to C7) on the server and in the browser, per-part review reasons, note table, score checks, guidance, target diagram, and practice chart, mixed-instrument Next up, part-default instrument, Songs upload instrument list, note edit and transpose re-annotation, capo and tuning re-annotation, and target auto-scroll for guitar and violin. Browser checks covered guitar, violin plus flute, and flute scores, including the review panel and confidence card. ACC-8 (an "unclear" state in `detect_instrument`) is still open.

**What is hard and should not be promised**

- OMR accuracy on dense, handwritten, or badly photographed music is limited by Audiveris. Preprocessing and repair help at the edges; they will not make handwriting reliable.
- Polyphonic audio transcription of full mixes with vocals stays an estimate. Report clean single-instrument results separately from full mixes.
- Confidence calibration needs labelled mistakes. Until that set exists, the honest labels are "activation" and "worth checking", not "probability".
- Practice on the real piano needs a real KAWAI KDP120 and a real phone. Mock MIDI tests prove message logic only.
- Every accuracy gain must be shown on the same fixed files before and after. If the eval set grows, save a new baseline and compare against both.
