# Sonora Music Score Studio

Sonora is a score editor with optional local AI processing and opt-in Supabase accounts for cloud score sync.

New to Sonora? Read the [User Guide](docs/USER_GUIDE.md) for the full step-by-step guide for Windows and the phone browser.

## Run the full app

The recommended setup is Docker Desktop with Docker Compose:

1. Open a terminal in this folder.
2. Run `docker compose up --build`.
3. Open `http://localhost:8000`.

The first build downloads Python dependencies, the Basic Pitch model package, and the Audiveris installer. Audio inference runs locally on the server CPU and can take time; a GPU is not required. The compose port is bound to the local computer only by default.

To run the server directly without Docker, use a Python 3.11 environment. Basic Pitch 0.4.0 is the latest release and requires TensorFlow <2.15.1, which has no Python 3.12 packages. The Docker image also uses Python 3.11.

```bash
python3.11 -m venv .venv
. .venv/bin/activate
python -m pip install -r server/requirements.txt
python -m server.main --host 127.0.0.1
```

On Windows, install Python 3.11 from https://www.python.org/downloads/, then use `py -3.11 -m venv .venv` and `.venv\Scripts\activate` in place of the first two commands. Video analysis also needs FFmpeg and ffprobe, and score recognition needs Audiveris with Java (both are included in the Docker image). The server reads `PORT` and `HOST` and binds `0.0.0.0` on that port; a public bind is refused unless `SONORA_REQUIRE_AUTH=true`. Use `python -m server.main --host 127.0.0.1` for a local-only run. To run Sonora on a permanent cloud host so the website and phone do not need this computer, follow [DEPLOY.md](DEPLOY.md).

Open `index.html` directly if you only need the score editor. The analysis server address is not user-configurable; when served by Docker or a hosted deployment, the app connects to that same server.

## Desktop app

The Electron desktop app in `desktop/` serves the same website and starts the local Python server inside the app window. It loads the studio from the local server, so fonts, service worker assets, and API calls work the same way as the web version.

Windows (install Node.js LTS from https://nodejs.org and Python 3.12 from https://www.python.org/downloads/ with **Add python.exe to PATH**; no virtual environment is needed):

```bat
cd desktop
npm install --ignore-scripts
npm run build:python
npm run build:win
```

If `npm` is not recognized, open **Node.js command prompt** from the Start menu, or use `"C:\Program Files\nodejs\npm.cmd"` instead of `npm`. The installer is written to `desktop\dist\Sonora-Setup.exe`.

Linux and macOS:

```bash
cd desktop
npm install --ignore-scripts
npm run build:python   # bundles the Python runtime the app uses for the local server
npm run build:linux    # or build:mac on macOS
```

`npm run sync:web` copies the current `index.html`, `landing.html`, `sw.js`, `static/`, and `server/` into `desktop/`. The build scripts run this sync step first, so the desktop package always uses the current website. Installers are written to `desktop/dist/`. Set `SONORA_PYTHON` to use a specific Python executable when running the app without a bundled runtime. To install the new desktop version over an older app or project copy, follow [desktop/UPGRADE.md](desktop/UPGRADE.md).

Run the backend tests with `python -m unittest discover -s server -p "test_*.py"` (or `npm test`). Analysis runs as background jobs: `POST /api/jobs` returns a job id immediately, `GET /api/jobs/{id}` reports stage/percent/ETA/result, and `POST /api/jobs/{id}/cancel` cancels queued work.

## Included features

- Create, edit, play, and save scores in this browser.
- Sign in with email/password through Supabase Auth and sync a merged score library across devices.
- Delete scores from **My scores**; the starter example is added only when a browser has no saved library yet, so deleting the last score stays deleted.
- Practice a selected measure range with left-hand/right-hand filtering, slower playback, repeat, and individual note previews.
- Toggle the score preview between standard note symbols and written pitch names. The preference is saved in this browser.
- Choose sampled piano, guitar, violin or flute playback, or synth-style Web Audio tones, for each score. Bundled instrument samples are in `static/samples/`, with synth filling any gap.
- **Play on an external piano (Piano scores only):** in Studio, the External Piano card sends the score to a KAWAI KDP120 or another MIDI piano through the Web MIDI API. It supports USB MIDI and Bluetooth MIDI only when the operating system and browser expose the piano as a MIDI output. Chrome 43+, Edge 79+, Opera 30+ and Firefox 108+ on desktop, Chrome for Android and Samsung Internet expose Web MIDI; Safari (macOS, iOS, iPadOS) and Firefox for Android do not. Bluetooth MIDI (BLE MIDI service `03B80E5A-EDE8-4B33-A751-6CE34EC4C700`) needs OS-level pairing, and a reliable wireless Android phone workflow still needs the later native Android app. See `CHANGELOG.md` for details.
- Playback follows notes across the entire score, including measures with no notes at the end.
- Enter notes or import/export MusicXML and Sonora JSON.
- Import score photographs or PDFs. The server calls the Audiveris OMR command-line application and imports its MusicXML output. Smaller images are enlarged to a 4500 px long edge with mild sharpening, exact repeated OMR noteheads are removed, and duplicate or rhythm warnings are shown as review flags.
- MusicXML import preserves all instrument parts and exported measures, including empty trailing measures. Parts keep their own instrument, sound, mute and solo controls, and note rows keep part and staff identifiers.
- Transcribe WAV, MP3, M4A, FLAC, OGG, and AIFF audio files with Spotify Basic Pitch using stricter onset/frame and note-length settings. Uploads are limited by default (100 MB, 15 minutes of audio/video, 20 PDF pages — all configurable; see Configuration).
- The Studio has no application-defined note or measure cap. The **Measures** field supports free-handed completion of incomplete recognition results or scores with skipped/resting passages.
- MusicXML part, voice, staff, tie, tuplet, ornament, key, meter, and tempo-map metadata are retained in the version-2 score data and MusicXML export. The editor displays these in one editable note list.
- Heavy score/audio/video analysis runs as background jobs (`POST /api/jobs`): the browser shows stage, percent, ETA, and queue position, and you can close the page and come back. Jobs queue instead of failing when the server is busy; concurrency is configurable (default 1).
- Cloud requests have a 15-second timeout. If an individual saved score is damaged, it is skipped without preventing the other scores from loading.
- Transcribe user-provided MP4, MOV, M4V, MKV, WebM, and AVI performance videos by extracting their audio locally with FFmpeg (same size/duration limits as audio).
- Estimate measure timing using the tempo and meter selected in the Analyze dialog; note events are quantized to binary subdivisions or triplet grids when the timing supports them. Raw detected audio times are retained in the score data for later review.
- Estimate audio key and spell accidentals from pitch-class profiles; the key result is an uncalibrated review hint.
- Search recording and public archive catalogs through MusicBrainz and the Internet Archive.
- Preview a YouTube video using its official embed and metadata endpoint.
- Authorized YouTube links can also be downloaded or transcribed directly from the **Songs** screen (**YouTube link** tab) when the operator enables it (`SONORA_ENABLE_YTDLP=true`; off by default). The app requires an explicit owner/authorization confirmation and does not bypass restrictions or paid/copyright-protected content.
- Start an audio/video-to-score transcription from the **Analyze** dialog. Choose a file you have the right to use. The server rejects mislabeled score files, unreadable score pages, videos without audio, and recordings with no detected notes. This is format and transcription validation, not an intent detector for prank/troll uploads.

MusicBrainz and Internet Archive searches require an internet connection. Catalog results point to their original sources; check rights and availability there. Authorized YouTube downloads/transcriptions require the explicit confirmation shown in the **Songs** YouTube link tab and the **Analyze** dialog. Sonora does not bypass paywalls or restrictions. Video processing uses FFmpeg and yt-dlp, included in the Docker image.

## Accounts and cloud sync

The Supabase project URL and public publishable key are configured in the app code, so users do not need to enter developer settings. The public key is intended to be visible to browsers; it is not a secret. The library table uses row-level security to restrict data to each signed-in account. Never place a Supabase secret/service-role key in the frontend.

The Sonora account is separate from the Supabase dashboard account. Create or sign into a Sonora account using **Sign in**. Existing local scores merge into the account library, and edits and deletions sync automatically. **Sync now** also checks for changes made on another device. Cloud sync stores structured score data, not uploaded audio, video, or sheet files.

## Confidence and limitations

Audio note scores show mean Basic Pitch model activation. This is an uncalibrated review aid, **not** a probability that a note is correct. Audiveris's MusicXML export does not supply calibrated confidence values, so sheet recognition is explicitly marked as unscored. Review recognized scores before relying on them.

Polyphonic transcription is an estimate, not a guaranteed exact score. Dense ensemble mixes, overlapping instruments, reverberation, and an incorrect tempo or meter can cause missed, merged, or misaligned notes. The supplied tempo and meter determine how audio events are assigned to measures; review those settings and the resulting notes before exporting. Audio key and pitch spelling are estimated from pitch-class profiles; the key estimate is not a calibrated probability. For best results, use a clear recording with one prominent instrument.

The app does not separate orchestral sources, perform harmonic verification with a generative AI, infer fingering automatically, or retrieve full copyrighted scores. Chord labels and instrument-range checks in the editor are basic rule-based helpers.

## Deployment and privacy

Uploaded image, PDF, audio, and video files are processed by the configured Sonora server in a per-job temporary directory that is removed when the job finishes, fails, is cancelled, or expires (orphaned directories from a crash are swept on startup). Without a cloud account, scores are saved in browser local storage. With Supabase configured, score data is also stored in the signed-in account’s cloud library. Use **Export → Download Sonora backup (.json)** for a portable copy.

The browser app and API are served from the same origin; cross-origin API calls are not enabled. Opening `index.html` directly is supported for score editing, but use the server URL for analysis and cloud-backed features. A damaged top-level local-storage library is not automatically replaced with the starter score; an unreadable individual score is skipped while the remaining library stays available.

The Compose file binds only to `127.0.0.1`. The server also refuses to bind a non-loopback interface unless authentication is required (`SONORA_REQUIRE_AUTH=true`) or you explicitly set `SONORA_ALLOW_INSECURE_PUBLIC_BIND=true`. The Docker image starts `python -m server.main`, reads `PORT` from the host, binds `0.0.0.0` on that port, and runs as the non-root `sonora` user; the image sets `SONORA_ENABLE_YTDLP=false`. [DEPLOY.md](DEPLOY.md) gives the full cloud steps for one recommended host (Render), including CPU, RAM, temporary storage, the health check URL, and all environment variables. Before exposing a server outside your computer:

1. Set `SONORA_REQUIRE_AUTH=true` in the deployment environment. This makes analysis and catalog endpoints verify the signed-in Supabase session.
2. Put the service behind HTTPS and configure the Supabase Auth site URL/redirect allowlist for the public site URL.
3. Configure host-level request limits and an always-on container with enough memory and CPU for Basic Pitch and Audiveris.
4. Do not expose an unauthenticated analysis server to the public internet. The in-app developer controls are removed; the frontend uses its same-origin server.
5. Keep `SONORA_ENABLE_YTDLP=false` (the default) unless you have reviewed the terms-of-service and copyright implications of downloading YouTube media. Even when enabled, Sonora requires an explicit authorization confirmation and does not bypass restrictions.

The browser-facing Supabase publishable key is intentionally public and is not an authentication secret. The hosted backend checks Supabase access tokens when `SONORA_REQUIRE_AUTH=true`; keep the service behind HTTPS and apply request-size/rate limits at the host.

## Configuration

All settings are environment variables with conservative defaults (see `server/config.py`):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8000` | Port to listen on. Read from the environment, or use `--port`. Common cloud hosts set it. |
| `HOST` | `0.0.0.0` | Interface to bind. Read from the environment, or use `--host`. Public binds require auth. |
| `SONORA_REQUIRE_AUTH` | `false` | Require a signed-in Supabase session for analysis/catalog endpoints. Required for public binds. The frontend shows a sign-in state when the server reports this is on. |
| `SONORA_ALLOW_INSECURE_PUBLIC_BIND` | `false` | Deliberate override allowing a public bind without auth (not recommended). |
| `SONORA_MAX_UPLOAD_MB` | `100` | Maximum upload size; rejected during streaming. |
| `SONORA_MAX_AUDIO_SECONDS` | `900` | Maximum audio duration (ffprobe-verified). |
| `SONORA_MAX_VIDEO_SECONDS` | `900` | Maximum video duration (ffprobe-verified). |
| `SONORA_MAX_PDF_PAGES` | `20` | Maximum PDF pages per upload. |
| `SONORA_MAX_IMAGE_DIMENSION` | `10000` | Maximum image width/height in pixels. |
| `SONORA_MAX_PDF_DIMENSION` | `20000` | Maximum PDF page width/height in points. |
| `SONORA_ANALYSIS_CONCURRENCY` | `1` | Parallel analysis workers. |
| `SONORA_ANALYSIS_QUEUE_LIMIT` | `25` | Maximum queued+running jobs before new submissions get HTTP 429. |
| `SONORA_JOB_RETENTION_SECONDS` | `3600` | How long finished jobs/results are kept. |
| `SONORA_JOB_TEMP_DIR` | system temp | Root for per-job working directories. |
| `SONORA_AUDIVERIS_TIMEOUT_SECONDS` | `300` | Audiveris wall-clock timeout. |
| `SONORA_FFMPEG_TIMEOUT_SECONDS` | `300` | ffmpeg/ffprobe wall-clock timeout. |
| `SONORA_YTDLP_TIMEOUT_SECONDS` | `180` | yt-dlp wall-clock timeout. |
| `SONORA_SUBPROCESS_OUTPUT_LIMIT_KB` | `2048` | Cap on captured subprocess stdout/stderr. |
| `SONORA_ENABLE_YTDLP` | `false` | Enable YouTube download/transcription. |

`GET /api/health` stays public (so hosts can check it) and reports the effective limits, feature flags, and whether authentication is required. Cloud hosts should set `SONORA_REQUIRE_AUTH=true`, keep `SONORA_ENABLE_YTDLP=false`, set `SONORA_JOB_TEMP_DIR` to a writable temporary folder, and run one instance only. No Supabase secret or service-role key is used by the server or the frontend; never add one.

## Known limitations

- Timing quantization supports quarter-beat subdivisions and common triplet ratios when their timing is clear; unusual tuplets, rubato, tempo changes during audio, and grace-note timing may still be inaccurate. Audio transcription continues to use the tempo and meter supplied in Analyze; automatic beat, tempo, and meter detection is not implemented.
- MusicXML part, voice, staff, tie, tuplet, ornament, key, meter, and tempo-map metadata are preserved in the version-2 score data and MusicXML round trips. The editor still presents a combined note list and does not preserve slurs, pedal markings, clef changes, or every MusicXML notation construct.
- Audio pitches are spelled according to a heuristic major/minor key estimate. Review enharmonic spelling and the estimated key; it is not a calibrated confidence score.
- Audiveris handles printed notation only; raster scans receive contrast normalization, upscaling up to a 4500 px long edge, and mild sharpening, but are not deskewed or dewarped. Dense chords, ties, and rhythm can still be misread; duplicate noteheads are removed only when they match exactly in part, staff, voice, measure, beat, and pitch. Review flagged results before export.
- Treat every transcription as a draft to review and correct; automated accuracy measurements are available in the evaluation harness, but the synthetic baseline does not represent all real-world recordings.
- The Studio renders every measure into the DOM, so very large scores may be slow.
- Web Audio playback uses bundled instrument samples with synth fallback. External Piano playback sends MIDI messages and does not use Web Audio.

## Model versions and licenses

The container and direct server installs use Python 3.11, Basic Pitch 0.4.0, and the official Audiveris 5.7.0 Ubuntu 22.04 package (SHA-256 verified at build time). Basic Pitch 0.4.0 needs TensorFlow <2.15.1, so a direct server install must use Python 3.11; the desktop build uses Python 3.12 with the Basic Pitch ONNX model path instead. Basic Pitch is Apache-2.0; Audiveris is AGPL-3.0-or-later. Review their licenses and source-distribution obligations before redistributing a container that includes either program. See `THIRD_PARTY.md` for the full component list and `CHANGELOG.md` for release notes.
