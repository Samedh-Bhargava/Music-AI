# Upgrade Sonora Desktop to version 1.2.5

This guide replaces an older Sonora desktop app or source checkout with the new version. The new version keeps the same app id (`com.sonora.musicstudio`), so your saved scores stay in the app profile when you install over the old app.

**What is new in 1.2.5:** Piano scores get an **External Piano** section in Studio. Connect a KAWAI KDP120 or another MIDI piano over Web MIDI, scan devices, send a test note, then play the score with pause, resume, stop and emergency All notes off. Tempo, velocity, transpose, left/right/both hands, part and staff selection are included. The shared `static/midi.js` and `static/midi-panel.js` modules serve the website, desktop app and mobile web, using absolute timing, a single look-ahead scheduler, correct tie and pedal handling, and guaranteed note release. Uploads now show real upload progress, sessions keep the last view and MIDI preferences, and saved scores load offline from the service worker cache (`sonora-shell-v24`). The desktop MIDI permission allows only `midi` (no SysEx) and only for the bundled local page.

**Hardware limits:** a real KAWAI KDP120 and a real Android phone were not available for this release. Mock MIDI tests prove the message logic and panel flow, not KAWAI compatibility. Wired USB MIDI works when the OS exposes the piano as a MIDI output; Bluetooth MIDI works only when the OS exposes the KDP120's BLE MIDI port (browsers cannot pair raw BLE MIDI themselves). Android Chrome can use devices Android exposes, but a reliable wireless phone workflow still needs the later native Android app.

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
- This version adds External Piano playback for Piano scores (Web MIDI note output, with connect, scan, device select, test note, play, pause, resume, stop, All notes off, progress, measure/beat, tempo, velocity, transpose, hands, part and staff selection), upload progress, session persistence, and offline cached scores. The desktop static bundle includes `midi.js` and `midi-panel.js` plus the existing `guidance.js`, `mic.js`, `samples.js`, `parts.js`, `plan.js` modules and `static/samples/*.wav`. The service worker cache is `sonora-shell-v24`. It also keeps the 1.2.4 professional practice guidance and 1.2.0–1.2.3 features.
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
