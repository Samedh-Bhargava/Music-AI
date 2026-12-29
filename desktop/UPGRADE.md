# Upgrade Sonora Desktop to version 1.2.13

This guide replaces an older Sonora desktop app or source checkout with the new version. The new version keeps the same app id (`com.sonora.musicstudio`), so your saved scores stay in the app profile when you install over the old app.

**What is new in 1.2.13:** Sheet pages from a tilted phone photo are deskewed before recognition, low-resolution uploads are enlarged further with a contrast stretch, and the review flags say when that preprocessing ran. Public-domain page cases and renderer fixes raise the measured OMR suite. **What arrived in 1.2.12:** Non-piano instrument audit. MusicXML transpose and per-part instruments, guitar E6 at fret 24 with a 24-fret fretboard, corrected flute fingerings for the high register, a Studio crash in the review sorter fixed, per-part review reasons and guidance, and Auto-detect falls back to Other when the guessed range holds no note. **What arrived in 1.2.11:** Finish the first UI and accuracy sprint (1.2.7 to 1.2.11). Analyze jobs are saved in the browser and resume after a reload or a reopened dialog, with a Retry button when the server no longer has the job (1.2.7). The AI status badge stays visible on phones at 360 px and 390 px (1.2.8). The Studio player has **Pause** and **Resume** while **■ Stop** still resets to the start (1.2.9). Audio transcription is instrument-aware: notes outside the chosen instrument range are removed before the score is built (1.2.10). Every flagged note now shows a one-line reason (low activation, outside the instrument range, exact duplicate, or past the bar line), the review threshold is one setting (0.45), and the confidence card uses plain words (**High**, **Medium**, **Check this**) without a calibration claim (1.2.11). The service worker cache is `sonora-shell-v31`. Everything from 1.2.6 remains: cloud sign-in state, `PORT`/`HOST` server binding, External Piano MIDI playback, upload progress, session persistence, and offline cached scores.

**Hardware limits:** a real KAWAI KDP120 and a real Android phone were not available for this release. Mock MIDI tests prove the message logic and panel flow, not KAWAI compatibility. Docker is not installed in the build VM, so the cloud image build and container start were not run there; see `DEPLOY.md`.

## 1. Back up your scores first

1. Open the old Sonora app.
2. Open **My scores** and use **Export → Download Sonora backup (.json)**.
3. Keep the JSON file somewhere safe.

Desktop scores are stored in the app's local profile, not in the project folder. Installing the new app should keep them, but the JSON backup is your fallback.

## 2. Get the new project files

If you use Git, pull the new commit into your existing project folder:

```bash
git pull
```

If you copy the folder by hand, replace the old project files with the new project files, but keep your own notes and backups outside the folder.

## 3. Build the desktop app on your operating system

### Windows

1. Install Node.js 20 or newer (LTS) from https://nodejs.org. The installer gives you `npm`. If `npm` is not recognized in a terminal, open **Node.js command prompt** from the Start menu, or use the full path `"C:\Program Files\nodejs\npm.cmd"` in place of `npm` below.
2. Install Python 3.12 from https://www.python.org/downloads/. In the installer, tick **Add python.exe to PATH**. You do not need to create a virtual environment.
3. Install FFmpeg for video analysis: open a terminal and run `winget install Gyan.FFmpeg`, or set `SONORA_FFPROBE_BIN` and `SONORA_FFMPEG_BIN` to the full `ffprobe.exe` and `ffmpeg.exe` paths.
4. Open a terminal in your project folder and run these commands:

```bat
cd desktop
npm install --ignore-scripts
npm run build:python
npm run build:win
```

The Windows installer is written to `desktop\dist\Sonora-Setup.exe`.

- `npm install --ignore-scripts` installs Electron and the packaging tools into `desktop\node_modules`.
- `npm run build:python` creates `desktop\python\dist\` with Python 3.12 and the server packages. It finds `py -3`, `python`, or `python3`, and installs `uv` with pip if needed. The installed app uses this runtime to start the local server and analyze audio and video. Without this step, the app needs a system Python that already has the server packages.
- `npm run build:win` runs `npm run sync:web` first, copies the current website and `server/` into `desktop\`, and packs the app, server, website, and Python runtime.

If `npm` is not recognized, run the same three commands with the full npm path:

```bat
cd desktop
"C:\Program Files\nodejs\npm.cmd" install --ignore-scripts
"C:\Program Files\nodejs\npm.cmd" run build:python
"C:\Program Files\nodejs\npm.cmd" run build:win
```

### Linux and macOS

```bash
cd desktop
npm install --ignore-scripts
npm run build:python
npm run build:linux    # Linux
# npm run build:mac    # macOS
```

- `npm run build:python` creates `desktop/python/dist/` with the local Python runtime, including the updated OMR, ffprobe lookup, and song analysis server code.
- This version adds `static/job-store.js` (saved Analyze jobs) and `static/review.js` (flag reasons and plain-word confidence), Pause and Resume in the Studio player, the phone top bar wrap, instrument-aware audio transcription with range rejection, and one review threshold (`NOTE_REVIEW_THRESHOLD = 0.45`). It keeps the 1.2.6 cloud sign-in state (`auth-state.js`, top-bar **Sign in to analyze**, Analyze dialog notice, 401 handling), `PORT`/`HOST` server binding, and the guarded container start command. The desktop static bundle includes `job-store.js` and `review.js` plus `auth-state.js`, `midi.js`, `midi-panel.js`, `guidance.js`, `mic.js`, `samples.js`, `parts.js`, `plan.js`, `practice.js`, and `static/samples/*.wav`. The service worker cache is `sonora-shell-v29`. It also keeps the 1.2.5 External Piano playback, upload progress, session persistence, offline cached scores, and the 1.2.4 professional practice guidance.
- The build command runs `npm run sync:web` first. It copies the current website and `server/` into `desktop/`.
- Build the Windows installer on Windows and the macOS disk image on macOS. The Linux AppImage builds on Linux.
- Output files go to `desktop/dist/`:
  - Windows: `Sonora-Setup.exe`
  - Linux: `Sonora-Linux.AppImage`
  - macOS: `Sonora-macOS.dmg`

`desktop/dist/` and `desktop/python/dist/` are not stored in Git. Build them again after each pull.

## 4. Install the new version over the old app

Close the old Sonora app completely before installing.

### Linux (AppImage)

1. Make the new file executable:
   ```bash
   chmod +x desktop/dist/Sonora-Linux.AppImage
   ```
2. Replace your old AppImage with this file, or run it directly.
3. Start the new AppImage.

### Windows

1. Run `desktop\dist\Sonora-Setup.exe`.
2. Choose the same installation folder as the old app, or keep the default folder.
3. Finish the installer and start Sonora from the Start menu or desktop shortcut.

### macOS

1. Open `desktop/dist/Sonora-macOS.dmg`.
2. Drag **Sonora** to **Applications**.
3. Choose **Replace** when macOS asks what to do with the old copy.
4. Start Sonora from Applications.

Do not delete the old app profile or browser site data. The profile stores your local scores and settings.

## 5. Check your scores

1. Start the new app.
2. Open **My scores** and check that your old scores are still there.
3. If a score is missing, use **Import** and choose your Sonora JSON backup.
4. If you use cloud sync, sign in and press **Sync now**.
5. If the interface looks stale, quit the app fully and start it again. In a browser, press `Ctrl+Shift+R` (`Cmd+Shift+R` on macOS). Do not clear local storage.

## 6. Check the ffprobe fix and Songs features

1. Start Sonora and open **Studio → Analyze**.
2. Choose **Audio**, upload a WAV or MP3 file, and run the analysis. The upload should not show "ffprobe is unavailable". On Windows, Sonora now checks WinGet packages such as `Gyan.FFmpeg*` and the usual install folders. If ffmpeg is in a custom folder, set `SONORA_FFPROBE_BIN` and `SONORA_FFMPEG_BIN` to the full `ffprobe.exe` and `ffmpeg.exe` paths.
3. Open **Songs**. In **Upload a song**, pick a full song (with or without vocals), keep **Auto-detect** or choose an instrument, and press **Analyze song**. After the job finishes, check the instrument guess card and change the instrument if needed. For Guitar, check the chord shapes, TAB / Staff switch, tuning, and capo. Then check **Play song**, the chord chart, Easy / Medium / Hard, the instrument buttons, and **Play arrangement**.
4. In **Search songs**, search for a public recording, choose a track, preview it, and press **Get chords & modes** to test the full-song path.
5. Open **Practice** with a Piano, Guitar, Violin, or Flute score. Check **Practice section**, **Guided Coach**, and **Chord Trainer**: the current note or chord shows the exact key, string/fret/capo, or flute keys; the finger and hand; whether to press/pluck/bow/tongue or hold/sustain; how long in beats and seconds; any keys still held from an earlier step; the order-numbered passage score; and the Next up grid. Press **Play section** and check that the highlighted step and Next up advance with the music. In **Studio**, the Note guide above the score follows the selected note and advances during playback. Check that the Guitar TAB and fretboard, Violin fingerboard, or Flute key chart replace the piano keyboard.
6. Open **Studio** again and check that dense measure cards keep the same width and fit their notes inside the box.

Full-song transcription with vocals is an estimate. Check the notes and chords by ear. For better note accuracy, use a clear single-instrument recording and set the tempo and meter in Analyze.

If the interface still looks like the old version after installing, quit the app fully and start it again. The cache version was raised, and static files now load from the local server first.

Score recognition still needs review. Dense chords, ties, and faint marks can be wrong even with the new preprocessing. Compare the score with the original page before you export.

The desktop app still uses Audiveris for OMR. Install Audiveris as before, or set `AUDIVERIS_BIN` to the Audiveris executable if it is not on `PATH`.

The Windows installer must be built on Windows with `npm run build:win`. The Linux AppImage builds with `npm run build:linux`; the macOS disk image builds on macOS.

## 7. Roll back if needed

Keep the old installer or AppImage until you confirm the new version works.

1. Close Sonora.
2. Install the old app again.
3. Start the old app and import your JSON backup if your scores changed.
