# Sonora Music Score Studio

Sonora Music Score Studio turns sheet music, photos, PDFs, audio, and video into an editable score you can fix, save, play, and practise. It is for players, students, and teachers on a Windows computer or in a phone browser.

This guide covers the phone browser and Windows. It describes the app as it is in this repository right now.

## Contents

- [Quick reference: five common jobs](#quick-reference-five-common-jobs)
- [1. What Sonora is](#1-what-sonora-is)
- [2. What you need before you start](#2-what-you-need-before-you-start)
- [3. Getting started](#3-getting-started)
  - [Where Sonora runs](#where-sonora-runs)
  - [Sign in](#sign-in)
- [4. Every screen and what it is for](#4-every-screen-and-what-it-is-for)
  - [Left sidebar](#left-sidebar)
  - [Top bar](#top-bar)
  - [Analyze dialog](#analyze-dialog)
  - [Studio](#studio)
  - [Practice room](#practice-room)
  - [Songs](#songs)
  - [Discover](#discover)
- [5. Step by step: analyze, fix, save, and play](#5-step-by-step-analyze-fix-save-and-play)
  - [5.1 Analyze a sheet image or PDF](#51-analyze-a-sheet-image-or-pdf)
  - [5.2 Analyze an audio file](#52-analyze-an-audio-file)
  - [5.3 Analyze a video](#53-analyze-a-video)
  - [5.4 Correct wrong notes](#54-correct-wrong-notes)
  - [5.5 Save the song](#55-save-the-song)
  - [5.6 Open and play a saved song](#56-open-and-play-a-saved-song)
- [6. Play on the KAWAI piano](#6-play-on-the-kawai-piano)
  - [6.1 Wired USB on a laptop](#61-wired-usb-on-a-laptop)
  - [6.2 Wireless (Bluetooth MIDI)](#62-wireless-bluetooth-midi)
  - [6.3 Which browsers can see MIDI](#63-which-browsers-can-see-midi)
  - [6.4 If the piano does not appear](#64-if-the-piano-does-not-appear)
- [7. The External Piano controls](#7-the-external-piano-controls)
- [8. Practice features](#8-practice-features)
  - [Practice section](#practice-section)
  - [Guided coach](#guided-coach)
  - [Microphone grading](#microphone-grading)
  - [Chord trainer](#chord-trainer)
  - [Loop and slow down](#loop-and-slow-down)
- [9. Instruments](#9-instruments)
- [10. Troubleshooting](#10-troubleshooting)
- [11. Host it yourself (short version)](#11-host-it-yourself-short-version)
- [12. What is not done yet](#12-what-is-not-done-yet)
- [13. Build the Windows desktop app](#13-build-the-windows-desktop-app)
- [What is new](#what-is-new)

---

Some words in this guide need a short explanation:

| Word | What it means here |
|---|---|
| Score | The sheet music inside Sonora. It is a list of notes with pitch, timing, hand, and other details. |
| Library | Your saved scores. They are stored in this browser and can also sync to your Sonora account. |
| Server | The Sonora program that reads uploaded files and finds the notes. It runs on your computer or on a hosted computer. |
| Analyze | Send a sheet image, PDF, audio file, or video file to the server and get a score back. |
| MIDI | The messages that make a digital piano play notes. A MIDI cable or wireless MIDI link carries these messages. |
| MIDI output | A piano or device that your computer or phone can send MIDI messages to. |
| Web MIDI | The browser feature that lets a web page list MIDI outputs and send MIDI messages to them. |
| Studio | The main editor screen for one score. |
| External Piano | The Studio card that plays a Piano score on a real MIDI piano. |

## Quick reference: five common jobs

| Job | The three clicks |
|---|---|
| 1. Sign in | Click **Sign in** in the top bar. Type your email and password. Click **Sign in**. |
| 2. Analyze a sheet photo or PDF | Click **Analyze**. Choose **Score** and pick the file. Click **Analyze score**. |
| 3. Analyze an audio file | Click **Analyze**. Choose **Audio** and pick your MP3, WAV, or M4A file. Click **Transcribe performance**. |
| 4. Play on the KAWAI piano | Open a Piano score. In **Play on your KAWAI KDP120**, pick the device and click **Connect piano**. Click **▶ Play on piano**. |
| 5. Play on the computer | Open a score. In Studio, find **Play & practice** and click **▶ Play**. Or open **Practice** and click **▶ Play section**. |

To keep a copy of your work: click **Export**, then **Download Sonora backup (.json)**.

---

## 1. What Sonora is

Sonora turns music into an editable score and helps you play it.

You can upload a photo or scan of sheet music, a PDF, an audio recording, or a video. The server finds the notes. Sonora shows the notes on a score and in a table. You review the notes and correct any that are wrong. Then you save the song to your library.

You can play a saved score in three ways:

- On the computer with the built-in instrument sounds.
- In the Practice room with slower speed, a loop, and a metronome.
- On a real digital piano, such as the KAWAI KDP120, over MIDI. This last option works for Piano scores only.

Sonora does not promise a perfect result on the first try. Always check the notes by ear before you rely on them.

---

## 2. What you need before you start

- **A device:** a Windows computer, or a phone with a modern browser.
- **A browser:** Chrome or Edge on Windows. On Android, Chrome works well. Safari on iPhone and iPad can use Sonora for editing and playing built-in sounds, but it cannot use MIDI (see section 6).
- **An account, for new files on a hosted server:** when the server is set to require sign-in (the setup in DEPLOY.md), you need a free Sonora account with an email and password to analyze new files. You make the account inside Sonora with **Create account**. The account is separate from the Supabase dashboard login.
- **For piano play:** a digital piano with USB MIDI or Bluetooth MIDI, and a USB cable or a working wireless MIDI connection. For a phone, a USB cable also needs a USB-C or micro-USB OTG adapter.

The server does the heavy work. On the laptop, the desktop app or Docker starts the server. On a hosted site, the server runs on the internet. A hosted site does not need your laptop to be on.

---

## 3. Getting started

### Where Sonora runs

There are three ways to open Sonora:

1. **The desktop app on Windows.** This is the Electron app in `desktop/`. It shows the same website and starts its own local server inside the app window. The build steps are in section 13 and `README.md`.
2. **The website from a server on your computer.** Start the server with Docker Compose, then open `http://localhost:8000` in your browser. The first page has an **Open studio** button. The studio itself is at `/studio`.
3. **A hosted website.** After you deploy the server (see section 11 and `DEPLOY.md`), open the public `https://` address in your browser. The phone should use this copy. Nothing is deployed yet.

The landing page shows a small status on the right: it checks `/api/health` and shows if the AI is ready or needs setup. Click **Open studio** to enter the app. You can also use **Download desktop app** on the landing page to get the Windows installer from the project releases.

On a phone, open the hosted address in Chrome and save it as a bookmark or on the home screen with your browser menu.

### Sign in

1. Look at the top bar. Click **Sign in**. When the server requires an account, the button reads **Sign in to analyze** instead.
2. The **Account & cloud scores** dialog opens.
3. Type your email and password.
4. Click **Sign in**. If you do not have an account, click **Create account** first. You may need to confirm your email before the first sign-in.
5. When you are signed in, the button shows your email. Your scores also sync to your account library.

If you forget your password, type your email, click **Reset password**, and check your inbox. Click **Sync now** to pull changes from another device. Click **Sign out** to sign out.

When the server requires an account and you are not signed in, the top bar badge reads **Sign in to analyze**, and the Analyze dialog shows a blue notice with a **Sign in** button. The **Analyze score** button is disabled until you sign in. This is expected behavior on a hosted site.

On a phone, the badge stays visible in the top bar. The top bar uses two rows: the page name and the badge on the first row, and the account button with Analyze, Import and Export on the second row.

---

## 4. Every screen and what it is for

### Left sidebar

- **New score** button: creates a blank score and opens it in Studio.
- **Studio**: the editor for the selected score. Also the place to play the score on an external piano.
- **My scores**: the library of saved scores. It has a **Search your scores...** box, a **＋ New score** button, an **Import score** button, and one card per score. Each card has a **×** button to delete the score.
- **Practice**: the practice room for the selected score. The details are in section 8.
- **Songs**: the song workspace with the tabs **Upload a song**, **Search songs**, and **YouTube link**.
- **Recent scores**: a short list of your latest scores. Click one to open it.
- **Sidebar note**: "Saved on this device." Your scores are stored in this browser. Export a JSON backup to move them.

The delete dialog says **Delete this score?** with the buttons **Keep score** and **Delete score**.

### Top bar

From left to right:

- The breadcrumb, such as **Sonora / Studio**.
- The save state: **Saved on this device**, **Saved locally · syncing...**, or **Cloud synced**.
- The AI status badge: **AI server ready**, **Sign in to analyze**, **AI server offline**, or **Models unavailable**.
- The account button: **Sign in**, **Sign in to analyze**, or your email.
- **Analyze**: opens the Analyze dialog.
- **Import**: opens the Import dialog for MusicXML or a Sonora JSON backup.
- **Export**: opens the Export dialog.

### Analyze dialog

The heading is **Analyze a page or recording**. The dialog has four steps listed at the top: **Choose input**, **Timing**, **Review**, and **Edit & export**.

- **Choose your file**: tabs **Score**, **Audio**, and **Video** change the file picker. Click **Browse** to pick a file. Score accepts images (PNG, JPG, TIF, BMP), PDF, and MusicXML/XML. A MusicXML or XML file is read in your browser and does not use the server. Audio accepts WAV, MP3, M4A, FLAC, OGG, AIFF, and AIF. Video accepts MP4, MOV, M4V, MKV, WebM, and AVI.
- **Input and timing**: choose **Input type**, **Instrument** (Auto-detect, Piano, Guitar, Violin, Flute, Other), **Tempo · BPM**, and **Time signature**. Tick **Auto-detect tempo and meter** to let Sonora estimate them. This is best for audio and video.
- **Instrument range**: after transcription, Sonora removes notes outside the chosen instrument's sounding range: Piano A0 to C8, Guitar E2 to E6, Violin G3 to G7, Flute C4 to C7. **Other** keeps every note. **Auto-detect** uses the range of the instrument it guesses. If every detected note is outside the range, the job stops with a message and asks you to choose **Auto-detect** or **Other**.
- The main button says **Analyze score** for a score file and **Transcribe performance** for audio or video.
- While the job runs, a progress bar shows the stage, percent, queue position, and time estimate. **Cancel** stops the job, and it still works after a reload.
- A blue sign-in notice appears here when the server requires an account and you are not signed in.

You can close the dialog or close the page while a job runs. When you come back, or when you open **Analyze** again, Sonora checks the saved job. If it is still running, the progress bar returns. If it finished, the score is added to your library once. If the server restarted and no longer has the job, you see "That job was not found. It may have expired." with a **Retry** button. Click **Retry** to choose the file again.

### Studio

Studio is the editor for one score. From top to bottom it contains:

- **Score heading**: the title, instrument pills (instrument, BPM, key, time signature, note count), and **Analyze another file**. A song project also shows **Song player & chords**.
- **Analysis review** panel, for scores that came from a file: **Check the recognized notes before you export**. It shows counted notes, measures, tied notes, slurred notes, and a list of notes worth checking. Each chip shows the note and its reason: **Low activation**, **Outside the ... range**, **Exact duplicate**, or **Extends past the bar line**. Buttons: **Hide review** and **Show analysis review**. Click a note chip to jump to that note.
- **Score settings**: **Score title**, **Composer**, **Instrument** (Piano, Guitar, Violin, Flute, Other), **Tempo · BPM**, **Measures**, **Time**, and **Key**.
- **Instrument guess** card, when the server guessed an instrument from audio or video. You can keep the guess or pick another instrument.
- **Instrument parts** panel: each part has a name, an **Instrument**, a **Sound**, a **Mute** or **Muted** button, and a **Solo** or **Solo on** button. **＋ Add part** adds another part. Muted parts do not play, and solo wins over mute.
- **Play on your KAWAI KDP120** card, only on Piano scores. Section 7 covers it.
- **Note guide**: shows the selected note or chord with the key, finger, hand position, and the next notes. It follows your selection and advances during playback.
- **Notation preview**: the score drawn in fixed-size measure boxes. The buttons are **Show note names** or **Show symbols**, **Fingers**, **Dynamics**, **Marks**, undo, redo, **−½** (transpose down), and **+½** (transpose up).
- **Play & practice** deck: **▶ Play** or **■ Stop**, restart (**↺**), **Pause** or **Resume**, speed **0.5× / 0.75× / 1× / 1.25×**, playback sound **Piano / Guitar / Violin / Flute / Synth**, a volume slider, a progress bar, and a **Practice loop** strip with **From**, **To**, **Loop**, **Metronome**, **Count-in**, and **Tempo**.
- **Pause** stops the sound and keeps your place. **Resume** continues from there. **■ Stop** resets playback to the start. A note that was already sounding when you pause is not played again on resume; the next note starts normally. Pause and Resume work with a loop, a count-in, and slower speeds such as 0.5×.
- **Every note** table: edits for each note. Columns are **#**, **Pitch**, **Bar**, **Beat**, **Length**, **Articulation**, **Connect**, **Ornament**, **Part**, **Hand** (RH or LH on piano), the fingering column (Finger on piano, String / fret on guitar, String / finger on violin, Fingering on flute), **Dyn.**, **AI**, and a delete button. Flagged notes are highlighted and show their reason under the AI value. Buttons below: **＋ Add note**, **＋ Chord tone**, **＋ Add measure**, **Squeeze overflow**, and rest buttons such as **＋ Quarter rest** and **＋ 4-bar rest**. Long lists use **Previous notes** and **Next notes**.
- **Chord chart**: estimated chord names by measure and beat.
- **Analysis confidence**: the model word for audio files (**High**, **Medium**, or **Check this**), the average note activation, the key estimate, and review flags. The word is a plain guide to how strongly the model heard the notes, not a calibrated probability. Sheet recognition has no calibrated score.
- **Score checks**: advisory meter and instrument-range flags.

The **Export** dialog has **Download score sheet (.svg)**, **Download MusicXML (.musicxml)**, **Download MIDI (.mid)**, **Download Sonora backup (.json)**, and **Print score / Save as PDF**.

The **Import** dialog has a file picker for a MusicXML (.musicxml or .xml) score or a Sonora JSON backup, a text box for a note sequence such as `C4:1 D4:1 E4:2`, and an **Add notes** button. MusicXML and JSON imports happen in the browser and do not upload the file.

### Practice room

Practice has three tabs at the top: **Practice section**, **Guided coach**, and **Chord trainer**. Above the tabs is the **Adaptive practice plan** card. The side panel shows **Practice progress**. Section 8 explains each one.

### Songs

Songs is for whole recordings. The heading says **Play the song. Learn it your way.**

- **Upload a song**: **Song title**, **Instrument** (Auto-detect, Piano, Guitar, Violin, Flute, Synth), an **Audio file** picker (audio or video files), and an **Analyze song** button. The uploaded audio stays in this browser so you can play it back later.
- **Search songs**: type a title into **Search public recordings** and click **Search full songs**. Results come from the Internet Archive. Click **Play / choose tracks** to open an item, then use **Preview** or **Get chords & modes** on a track.
- **YouTube link**: paste a link and click **Preview link**. Tick **I own or am authorized to use this video** before **Download MP4** or **Analyze & create score**. This is off by default on the server. When it is off, you see "YouTube downloading is turned off on this Sonora server. Upload the audio or video file instead."

When a song is analyzed, the **Song workspace** opens below:

- **Play the song** card: **▶ Play song** or **■ Pause song**, a seek slider, **Speed**, **Volume**, **Loop**, **1-bar count-in**, **Loop from**, and **Loop to**. You can also click a chord in the chord chart to jump to that moment.
- **Chord chart**: estimated chords for the song.
- **Arrangement preview** with the title, for example **Medium arrangement preview**. A long song shows the first 48 measures with a **Show all N measures** button. For guitar you can switch between **TAB** and **Staff**.
- **Choose difficulty & instrument**: buttons **Easy** (melody and bass roots), **Medium** (melody plus broken chords), and **Hard** (all detected notes). Instrument buttons: **Piano**, **Guitar**, **Violin**, **Flute**, **Synth**. Below them are **▶ Play arrangement** or **■ Stop arrangement**, and **Save as score**.

Known rough edge: full songs with vocals are hard to transcribe. Treat the notes, chords, and modes as a draft and check them by ear.

### Discover

The older README and code mention a **Discover** screen with **Find scores and recordings**, **Search catalogs** (MusicBrainz and the Internet Archive), and a **Create a score from audio or video** card with **Choose audio file** and **Choose video file** buttons.

Known rough edge: in this build the Discover screen is not linked in the sidebar. Its code exists but no button opens it. Use **Analyze** to choose an audio or video file, and use **Songs → Search songs** to search Internet Archive recordings. The catalog search buttons are not reachable from the menu.

---

## 5. Step by step: analyze, fix, save, and play

### 5.1 Analyze a sheet image or PDF

1. Click **Analyze** in the top bar. If you have a score open, you can also click **Analyze another file**.
2. Keep the **Score** tab selected. Click **Browse** and pick your image or PDF.
3. Choose the **Instrument** if you know it. Leave **Auto-detect tempo and meter** ticked for audio, or enter the tempo and time signature if your sheet shows them.
4. Click **Analyze score**.
5. Wait for the progress bar. You can click **Cancel** to stop.
6. When the job finishes, Studio opens the new score. Read the **Analysis review** panel and check the highlighted notes.

Limits for a score upload: 100 MB by default, 20 PDF pages, and images up to 10000 by 10000 pixels.

### 5.2 Analyze an audio file

1. Click **Analyze**.
2. Click the **Audio** tab. Pick an MP3, WAV, M4A, FLAC, OGG, or AIFF file.
3. Choose **Instrument**, or leave **Auto-detect**. Enter **Tempo · BPM** and **Time signature**, or keep **Auto-detect tempo and meter** ticked.
4. Click **Transcribe performance**.
5. Wait for the job. The first audio job is slower because the server loads the note model.
6. Check the **Instrument guess** card, the **Analysis review** panel, the confidence card, and the notes. Each flagged note gives its reason. The word **High**, **Medium**, or **Check this** and the average note activation are hints, not a proof that a note is right.

Limits for audio: 100 MB and 15 minutes by default.

### 5.3 Analyze a video

1. Click **Analyze**.
2. Click the **Video** tab. Pick an MP4, MOV, M4V, MKV, WebM, or AVI file.
3. Choose the instrument and timing, or use Auto-detect.
4. Click **Transcribe performance**.
5. The server takes the audio out of the video with ffmpeg, then finds the notes.
6. Check the result the same way as audio.

Limits for video: 100 MB and 15 minutes by default. The video must have a picture and an audio track.

### 5.4 Correct wrong notes

1. In Studio, look at **Analysis review**. Each chip shows why the note is flagged. Click a note chip to jump to that note. The **Note guide** shows the detail for the selected note.
2. In the **Every note** table, change **Pitch**, **Bar**, **Beat**, **Length**, **Part**, **Hand**, or the fingering. Changes save as you type.
3. Use **＋ Add note**, **＋ Chord tone**, or **＋ Add measure** when notes are missing. Use **＋ Quarter rest** and the other rest buttons for silent beats.
4. Use **Show note names** if you prefer pitch names over note symbols.
5. To fix the whole score key, use **−½** or **+½** to transpose by one semitone. Undo and redo are next to them.
6. Use **Squeeze overflow** when a measure has more beats than its time signature.
7. If you change the **Instrument** in Score settings, the screens and checks switch to that instrument.

### 5.5 Save the song

Sonora saves every change in this browser as you work. You do not need a Save button.

- When you are signed in, the score also syncs to your account library. The save state shows **Cloud synced** when it finishes.
- To keep a portable copy, click **Export**, then **Download Sonora backup (.json)**.
- To share or print, use **Download score sheet (.svg)**, **Download MusicXML (.musicxml)**, **Download MIDI (.mid)**, or **Print score / Save as PDF**.

A new analysis adds a new score to the top of your library. The song's audio is kept in this browser, not on the server.

### 5.6 Open and play a saved song

1. Click **My scores** in the sidebar. Click the title on a score card.
2. Studio opens the score. Click **▶ Play** in **Play & practice** to hear it with the built-in sounds. Change **Speed** or the sound list if you like.
3. For a longer practice session, open **Practice** and use the tabs there (section 8).
4. To play the score on your piano, use the External Piano card (section 7).

Saved scores also load without internet. Only new analysis needs the server.

---

## 6. Play on the KAWAI piano

The External Piano card is called **Play on your KAWAI KDP120**. It appears in Studio only when the score instrument is **Piano**. It is hidden for Guitar, Violin, Flute, Other, and Synth.

Sonora sends MIDI messages to the piano. The piano makes its own sound. Computer sound playback is separate.

### 6.1 Wired USB on a laptop

1. Connect the KAWAI KDP120 to the laptop with a USB cable. Turn the piano on.
2. Open Sonora in Chrome or Edge on the laptop (or use the Sonora desktop app).
3. Open a Piano score in Studio and scroll to **Play on your KAWAI KDP120**.
4. Click **Scan devices**.
5. Open the **MIDI output device** list and pick the KAWAI KDP120 entry. It shows a kind label such as **USB MIDI**.
6. Click **Connect piano**. If the browser asks for MIDI permission, click Allow.
7. Wait for the status **Connected** and the message "Connected to ... Ready to play."
8. Click **Test note** to send a short C4. Then click **▶ Play on piano**.

### 6.2 Wireless (Bluetooth MIDI)

A web page cannot pair a Bluetooth device by itself. Wireless playback works only when the operating system shows the piano as a MIDI output.

1. Pair the KDP120 with your computer or phone in the system settings, using Bluetooth MIDI, not Bluetooth audio.
2. Open Sonora and click **Scan devices**.
3. Pick the piano entry, which should show **Bluetooth MIDI**. Then click **Connect piano**.

What to expect on each system:

- **macOS:** open Audio MIDI Setup and pair the KDP120 under Bluetooth MIDI. Chrome can then use it.
- **ChromeOS:** use the Bluetooth MIDI pairing in system settings.
- **Windows and Linux:** the system usually needs a separate Bluetooth MIDI tool or driver before the piano shows up as a MIDI output. If the tool does not create a MIDI output, Sonora cannot see the piano.
- **Android:** Android has no standard Bluetooth MIDI pairing screen. If Android shows the piano as a MIDI output, Chrome for Android can use it, but Bluetooth audio devices are never listed. A reliable wireless phone workflow needs the native Android app, which is not built yet.

The card only lists MIDI outputs. Bluetooth speakers never appear there.

### 6.3 Which browsers can see MIDI

These are the facts for December 2026:

| Platform and browser | Web MIDI |
|---|---|
| Chrome, Edge, Opera, and Firefox on a desktop | Yes. Use Chrome or Edge on Windows. Firefox on desktop may need a permission add-on. |
| Chrome for Android | Yes, for devices Android exposes as MIDI outputs. USB needs a USB-C OTG adapter. |
| Samsung Internet | Yes. |
| Safari on macOS | No. |
| Safari on iPhone and iPad | No. All browsers on iPhone and iPad use Safari's engine and have no Web MIDI. |
| Firefox for Android | No. |

The Sonora desktop app uses the same engine as Chrome, so it supports Web MIDI on the desktop.

### 6.4 If the piano does not appear

1. Check the cable and the piano power.
2. Click **Scan devices** again. Some devices only appear after Windows or Android finishes loading the driver.
3. Close other programs that use the piano, then scan again.
4. On a phone, check that the browser is Chrome or Samsung Internet, and that you use a data-capable USB cable with an OTG adapter for USB play.
5. For Bluetooth, pair the piano as a MIDI device in the system settings first. Bluetooth audio pairing does not help.
6. Reload the page.

---

## 7. The External Piano controls

Each line explains one control in the **Play on your KAWAI KDP120** card.

- **Status pill**: shows the connection state. Possible labels are **Not connected**, **Waiting for permission...**, **Connecting...**, **Connected**, **Disconnected**, **No piano found**, **MIDI permission denied**, **Web MIDI unavailable**, and **Connection error**. When connected, it shows the device name.
- **MIDI output device**: the list of MIDI outputs. Pick your KAWAI KDP120 here.
- **Connect piano**: opens the selected output and connects. The button reads **Reconnect** when a piano is already connected.
- **Scan devices**: asks the browser for the current list of MIDI outputs.
- **Disconnect**: stops playback and closes the connection.
- **Test note**: sends one short C4 note (350 ms) so you can check the sound.
- **▶ Play on piano**: starts sending the score from the beginning. It is enabled only when a piano is connected and the selection has notes.
- **Pause**: stops future notes, records the playhead, and releases held notes.
- **Resume**: continues from the pause point without starting the song again.
- **Stop**: stops playback, sends Note Off for every active note, and sends All Notes Off.
- **All notes off**: the emergency button. It sends All Notes Off and All Sound Off to the piano. Use it if a note stays stuck on.
- **Progress line**: shows the measure and beat, the time played, and the total length, as in "Measure 3 · beat 1.5 · 0:12 / 0:48".
- **Tempo · BPM**: playback speed for the piano, from 20 to 300. The score tempo is the starting value.
- **Velocity**: how hard the notes are struck, from 10% to 150%. The starting value is 100%.
- **Transpose**: shifts every note by a number of semitones, from -24 to +24. **0 · written pitch** plays the written notes.
- **Part to play**: choose **All audible parts (follows mute/solo)** or one part by name. Use it when a transcription mixed several instruments.
- **Staff to play**: **All staves**, **Staff 1 only**, or **Staff 2 only**.
- **Hands**: **Both hands**, **Left hand**, or **Right hand** buttons.
- **Summary line**: starts with "Will send:" and lists the note count, measure count, length, MIDI channel, pedal data, and any skipped notes. Pedal messages are sent only when the score already has pedal data.
- **Add or replace music**: shortcut buttons **Sheet image / PDF / MusicXML**, **Audio (MP3, WAV, M4A)**, and **Video**. Each opens the Analyze dialog with the right input type.

---

## 8. Practice features

Open a score, then click **Practice** in the sidebar. The **Practice room** heading shows the score title. Above the tabs, the **Adaptive practice plan** card suggests weak or hard measures. Click a plan item to start the Guided Coach on that range. The plan uses your Guided Coach results, and it says whether runs sync with your account.

### Practice section

1. Choose the **Practice section** tab.
2. Set **From measure** and **To measure**.
3. On a Piano score, choose **Hands**: **Both hands**, **Right hand**, or **Left hand**.
4. Choose **Practice speed** (Slow · 0.5×, Steady · 0.75×, Score tempo · 1×, Quick · 1.25×) or type a **Tempo override** from 20 to 300.
5. Tick **Metronome**, **1-bar count-in**, or **Repeat this section** as needed.
6. Click **▶ Play section** in the top right. It changes to **■ Stop** while playing.
7. Tap a note in the list to hear it alone. The guide shows the current note with key, finger, and hand move, plus a **Next up** strip.

### Guided coach

1. Click the **Guided coach** tab.
2. Set the measure range and hand, then click **Start coach run**.
3. Sonora shows one note or chord at a time and waits. Play it on the on-screen keys, with the computer keys (**Z X C V B N M** for C4 to B4, and **Q W E R T Y U** for C5 to B5), on a MIDI keyboard after **Connect MIDI keyboard**, or with the microphone.
4. Use **Hear target** to listen, **Skip step** to pass a step, and **End run** to finish early.
5. At the end you see a grade, your first-try accuracy, and saved progress. Results are stored on this device and shown on score cards. They also sync with your account when you are signed in.

### Microphone grading

1. In Guided coach, click **Start microphone** and allow microphone access in the browser.
2. Play one note at a time on your real instrument.
3. Sonora hears the pitch and marks the step. It also compares how long you hold each note with the written length and shows a mic timing grade.

Browsers allow the microphone only on `https://` pages or on `localhost`. If access fails, you see a message that begins "Microphone access failed" and tells you to use the on-screen keys, MIDI, or the computer keyboard. Click **Stop microphone** when you are done.

### Chord trainer

1. Click the **Chord trainer** tab.
2. Each round has 8 chord questions. Read the chord name and build it on the chart by tapping the notes. Any octave is correct.
3. Click **Check chord**. **Hear chord** plays the answer, **Clear** removes your picks, and **Next chord** moves on.
4. At the end you see the round grade, accuracy, and best streak. Click **Play another round** to start again.

### Loop and slow down

- In **Practice section**, use **Repeat this section**, **1-bar count-in**, **Metronome**, **Practice speed**, and **Tempo override** to loop a passage slowly.
- In Studio, the **Play & practice** deck has its own **Practice loop** strip with **From**, **To**, **Loop**, **Metronome**, **Count-in**, and **Tempo**.
- In **Songs**, the song player has **Speed**, **Loop**, **1-bar count-in**, **Loop from**, and **Loop to**. The arrangement playback follows the same settings.

---

## 9. Instruments

You choose the score instrument in Studio under **Score settings → Instrument**, or in the Analyze dialog. The playback sound is chosen separately in **Play & practice → sound list**.

| Choice | What the screens show |
|---|---|
| **Piano** | A piano keyboard chart, right-hand (RH) and left-hand (LH) labels, and finger numbers 1 to 5. The **External Piano** card appears only here. Practice has a **Hands** selector. |
| **Guitar** | A guitar fretboard, TAB with string and fret numbers, chord shape diagrams, a **Tuning** menu (Standard, Drop D, DADGAD, Half step down, Open G), and a **Capo** menu from No capo to Fret 9. In Songs you can switch between **TAB** and **Staff**. Guitar sounds one octave below written pitch. |
| **Violin** | A violin fingerboard. Notes show string, finger, and position. |
| **Flute** | A flute fingering chart with the keys to cover from C4 to C7. The flute plays one note at a time, so chords are shown in order. |
| **Synth** | Synth is a playback sound option, not a score instrument. It plays synthesized tones instead of samples and uses the same chart as the score's instrument. A Piano score still shows the External Piano card when its playback sound is Synth. |
| **Other** | A general score instrument for mixed music. It uses the piano-style keyboard chart and the full MIDI note range. |

You can also set a **Sound** for each part in **Instrument parts**. Available sounds are Piano, Guitar, Violin, Flute, and Synth.

---

## 10. Troubleshooting

| What you see | Why it happens | What to do |
|---|---|---|
| **No piano found** or "No MIDI output device found. Connect the piano by USB, or pair Bluetooth MIDI in your system settings, then press Scan devices." | The browser has no MIDI output to choose. | Check the cable and piano power. Pair Bluetooth MIDI in system settings. Click **Scan devices**. Use Chrome or Edge. On a phone, use Chrome for Android and a USB OTG adapter for USB. |
| **MIDI permission denied** or "MIDI permission was denied. Allow MIDI access for this site in browser settings and try again." | You clicked Block on the MIDI prompt, or the site is not allowed to use MIDI. | Open the browser site settings for Sonora. Allow MIDI. Reload the page and click **Connect piano** again. |
| **Web MIDI unavailable** or "Web MIDI is not available in this browser..." | This browser cannot use MIDI. Safari on iPhone and iPad, and Firefox on Android, have no Web MIDI. | Use Chrome or Edge on Windows, the Sonora desktop app, or Chrome or Samsung Internet on Android. |
| A note stays stuck on | A note-on message did not get a matching note-off, or the piano lost the link. | Click **All notes off** in the External Piano card. You can also click **Stop** or **Disconnect**. The message "All notes off sent to the piano." confirms the button worked. |
| "Piano disconnected mid-song. Playback stopped and held notes were released. Reconnect when the piano is available again." | The cable was pulled or the piano turned off. | Connect the piano again. The card reconnects automatically when the same output returns, or click **Reconnect**. |
| **Upload too large**: "That file is larger than 100 MB, which is Sonora's upload limit. Try a smaller or shorter file." or "That file is 123.4 MB. Sonora accepts files up to 100 MB. Try a smaller or shorter file." | The file is over the server limit. | Choose a smaller or shorter file. The site owner can raise `SONORA_MAX_UPLOAD_MB` on the server. |
| "That recording is 20.0 minutes long. Sonora accepts recordings up to 15 minutes. Trim the recording and try again." | The audio is longer than the server limit. | Trim the audio. The owner can raise `SONORA_MAX_AUDIO_SECONDS` or `SONORA_MAX_VIDEO_SECONDS`. |
| "That PDF has 30 pages. Sonora accepts up to 20 pages per upload. Upload fewer pages at a time." | The PDF is too long. | Split the PDF or upload fewer pages. The owner can raise `SONORA_MAX_PDF_PAGES`. |
| **Analysis failed** with a server message, or "The analysis failed. Try a clearer or shorter file." | The input could not be read, the model found nothing usable, or the job hit a time limit. | Read the message under the progress bar. For sheet music, use a straight, sharp, high-contrast page. For audio, use one clear instrument. Try a shorter file. Then try again. |
| "Score recognition timed out after 300 seconds. Try a smaller image or a PDF with fewer pages." | Audiveris took too long. | Use fewer pages or a smaller image. |
| "Video transcription requires ffprobe and ffmpeg. Use the provided Docker setup." or "Video transcription requires ffmpeg. Use the provided Docker setup." or "Sonora could not inspect this media file because ffprobe is unavailable. Use the Docker setup or install ffmpeg." | The server machine is missing ffmpeg or ffprobe. | Use the Docker image (it includes both), or install FFmpeg on the server and restart it. On Windows, set `SONORA_FFMPEG_BIN` and `SONORA_FFPROBE_BIN` to the full program paths. |
| **Sign in required**: "Sign in to use Sonora's analysis services." | The server requires an account and you are not signed in. | Click **Sign in** (or **Sign in to analyze**), sign in, and run the job again. |
| "Your Sonora session expired. Sign in again." or "Could not verify your Sonora account. Try again shortly." | The login token is old, or the server could not reach Supabase. | Sign out and sign in again. If you still see the second message, wait a moment and retry. |
| **Offline**: badge shows **AI server offline**, or "Sonora's analysis service could not be reached. Check your connection and try again." | There is no internet, or the server is down. | Check the connection and reload the page. Saved scores still open and play without internet. New analysis needs the server. |
| **Old saved score will not load**: "2 saved scores were unreadable and skipped. Your other scores are available." | One or more saved scores are damaged. The other scores still load. | Keep working with the other scores. Import your JSON backup with **Import** if you have one. |
| "Saved scores could not be loaded: ... The original saved data was left untouched." and the save state shows **Recovery score · original data untouched** | The whole saved library is damaged. Sonora did not overwrite it. | Do not clear the browser data. Export or import a recent Sonora backup JSON. |

More detail on limits and server settings is in `README.md` and `DEPLOY.md`.

---

## 11. Host it yourself (short version)

Nothing is deployed yet. These are the steps from `DEPLOY.md` for one recommended host, Render. Render builds the `Dockerfile`, gives you an HTTPS address, and sets `PORT` for you.

1. Push this repository to GitHub on your deploy branch (`main`).
2. Sign in at `https://render.com`. Click **New +**, then **Web Service**. Connect the repository `Samedh-Bhargava/Music-AI`.
3. Set **Runtime** to **Docker**, branch `main`, and leave the root folder empty.
4. Choose **Instance Count** 1 and an always-on plan with at least 2 GB RAM. 4 GB RAM and 2 vCPU are recommended. Temporary disk: 5 to 10 GB.
5. Set **Health Check Path** to `/api/health`.
6. Add these environment variables: `SONORA_REQUIRE_AUTH=true`, `SONORA_ENABLE_YTDLP=false`, and `SONORA_JOB_TEMP_DIR=/tmp/sonora-jobs`. Optional limits: `SONORA_MAX_UPLOAD_MB`, `SONORA_MAX_AUDIO_SECONDS`, `SONORA_MAX_VIDEO_SECONDS`, `SONORA_MAX_PDF_PAGES`, `SONORA_ANALYSIS_CONCURRENCY`, `SONORA_ANALYSIS_QUEUE_LIMIT`.
7. Click **Create Web Service**. The first build takes several minutes.
8. In Supabase, open **Authentication**, then **URL Configuration**. Set **Site URL** to `https://<your-service>.onrender.com` and add the same address to **Redirect URLs**.
9. Open `https://<your-service>.onrender.com/api/health`. Check for `"status": "ok"` and `"authentication": {"required": true}`. Then open `/studio` on the phone and sign in.

Rules for the cloud: do not set `PORT` (the host sets it). Do not set `SONORA_ALLOW_INSECURE_PUBLIC_BIND=true`; that is only for local Docker Compose. Never add a Supabase service-role key; Sonora does not use one on the server or in the browser. Keep one instance only, because jobs live in server memory and are lost on restart. Keep `SONORA_ENABLE_YTDLP=false` unless you have checked the rules and copyright.

The Docker image already includes Audiveris, Basic Pitch, ffmpeg, ffprobe, Tesseract, and Java. You do not install them on the host.

### Run the server without Docker

The direct server install needs Python 3.11. Basic Pitch 0.4.0 is the latest release and requires TensorFlow <2.15.1, which has no Python 3.12 packages. The Docker image also uses Python 3.11.

On Linux or macOS:

```bash
python3.11 -m venv .venv
. .venv/bin/activate
python -m pip install -r server/requirements.txt
python -m server.main --host 127.0.0.1
```

On Windows, install Python 3.11 from https://www.python.org/downloads/, then use `py -3.11 -m venv .venv` and `.venv\Scripts\activate` in place of the first two commands. Open `http://127.0.0.1:8000`. Video analysis also needs FFmpeg and ffprobe, and score recognition needs Audiveris with Java. The Docker image includes both.

---

## 12. What is not done yet

- **Nothing is deployed yet.** You must create the host service with your own account. No server address is live from this repository.
- **The Android app is not built.** The Capacitor Android app with the native Bluetooth MIDI bridge is still to come. For now, the phone uses the website in Chrome.
- **Real KAWAI hardware and a real phone are not tested.** The playback code and panel were tested with a mock MIDI device only. Wired and wireless play on a real KAWAI KDP120 and a real phone still need a hands-on check.
- **The Docker image has not been built or run here.** The first real build happens on your host.
- **Offline sync is not built.** Saved scores stay in the browser and load without internet. Sync with other devices uses the Supabase account library. New AI analysis always needs the server.
- **The Discover screen is not linked in this build** (see section 4).
- **A job is lost after a server restart.** A page reload resumes the job. After a server restart, the Analyze dialog shows "That job was not found. It may have expired." with a **Retry** button, and you choose the file again.

---

## 13. Build the Windows desktop app

The Windows desktop app is the Electron app in `desktop/`. It shows the same website and starts its own local server inside the app window.

1. Install Node.js 20 or newer (LTS) from https://nodejs.org. The installer gives you `npm`.
2. Install Python 3.12 from https://www.python.org/downloads/. In the installer, tick **Add python.exe to PATH**. You do not need to create a virtual environment.
3. Install FFmpeg for video analysis: open a terminal and run `winget install Gyan.FFmpeg`, or set `SONORA_FFPROBE_BIN` and `SONORA_FFMPEG_BIN` to the full `ffprobe.exe` and `ffmpeg.exe` paths.
4. Open a terminal in your project folder and run these commands:

```bat
cd desktop
npm install --ignore-scripts
npm run build:python
npm run build:win
```

The installer is written to `desktop\dist\Sonora-Setup.exe`. If `npm` is not recognized, open **Node.js command prompt** from the Start menu, or use `"C:\Program Files\nodejs\npm.cmd"` instead of `npm`.

`npm run build:python` creates `desktop\python\dist\` with the local Python runtime that the app uses for the local server. `npm run build:win` runs `npm run sync:web` first, which copies the current website and `server\` into `desktop\`, and then packs the app.

To install a new desktop version over an older app or project copy, follow `desktop/UPGRADE.md`.

---

## What is new

Desktop version 1.2.11 includes these recent changes:

- **Pause and Resume in the Studio player.** In **Play & practice**, **Pause** stops the sound and keeps your place. **Resume** continues from there. **■ Stop** resets playback to the start. Loop, count-in, and slower speeds such as 0.5× still work after one pause and resume.
- **Analyze jobs that resume after a reload.** Close the dialog or reload the page while a job runs. When you come back, or open **Analyze** again, Sonora checks the saved job, resumes the progress bar, and adds a finished score to your library once. If the server restarted, you see "That job was not found. It may have expired." with a **Retry** button.
- **The AI status badge on phones.** The AI status badge (**AI server ready**, **Sign in to analyze**, **AI server offline**, or **Models unavailable**) stays visible on narrow phone screens. The top bar wraps into two rows, and the account button keeps its full text.
- **Review reasons on flagged notes.** Every flagged note in **Analysis review** and in the **Every note** table shows a one-line reason: **Low activation**, **Outside the ... range**, **Exact duplicate**, or **Extends past the bar line**. The review threshold is one setting (0.45).
- **Per-instrument audio settings.** Audio transcription reads one settings table per instrument and removes notes outside the chosen instrument's sounding range: Piano A0 to C8, Guitar E2 to E6, Violin G3 to G7, Flute C4 to C7. **Other** keeps every note. The confidence card uses plain words (**High**, **Medium**, **Check this**) and does not claim a calibrated probability.
