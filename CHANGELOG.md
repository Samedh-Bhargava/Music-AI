# Changelog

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
