# Deploy Sonora's cloud server (Part 3)

This guide puts Sonora's Python server on a permanent cloud host so the website and phone work without your Windows laptop running. The same server and process serve the website (`index.html`, `/static/`) and the API from one HTTPS address.

**What is in this repository and ready to use**

- `Dockerfile` builds one image with everything the server needs: Python 3.11, FastAPI/uvicorn, Spotify Basic Pitch, Pillow, pypdf, ffmpeg and ffprobe, Audiveris 5.7.0 with a headless Java runtime, and Tesseract OCR.
- The container start command is `python -m server.main`. The server reads `PORT` and binds `0.0.0.0` on that port. It refuses a public bind unless `SONORA_REQUIRE_AUTH=true` (or the local-only override in `docker-compose.yml`).
- The frontend is served from the same origin: `/` (landing page), `/studio` (the app), `/static/*`, `/api/*`.
- No cloud account is connected to this repository. You must create the host service yourself with the steps below. Nothing here claims a live deployment.

## Recommended host: Render (Docker web service)

Render is the simplest fit for a non-expert: it builds a repository `Dockerfile`, gives the service a public `https://…onrender.com` address with a valid certificate, sets `PORT` for you, and checks a health path. Other Docker hosts (Fly.io, Railway, a small VPS with Docker) also work if they run the same image with the same variables.

### What the service needs

| Resource | Minimum | Recommended | Why |
|---|---|---|---|
| CPU | 1 vCPU | 2 vCPU | Basic Pitch runs on CPU; Audiveris uses a JVM. A GPU is not needed. |
| RAM | 2 GB | 4 GB | Basic Pitch (TensorFlow) and Audiveris/JVM both load models. 2 GB works for one small job at a time; 4 GB avoids out-of-memory kills. |
| Temporary disk | 5 GB | 10 GB | Uploads up to 100 MB plus extracted WAV, Audiveris output, and the Basic Pitch model cache. Nothing on this disk needs to survive a restart. |
| Instances | 1 | 1 | **Do not scale to more than one instance.** Jobs are held in memory by one process. |
| Availability | always on | always on | A host plan that sleeps or spins down loses running jobs. Use a paid always-on instance; free trial instances are not suitable. |
| HTTPS | required | required | Supabase sessions and browser uploads need the HTTPS address. Render provides it. |

### What gets installed in the image

You do not install these on the host. The `Dockerfile` installs them during the build:

- **ffmpeg and ffprobe** — from Debian packages (`apt-get install ffmpeg`). They check audio/video duration and extract audio from video.
- **Audiveris 5.7.0** — the official Ubuntu 22.04 `.deb` is downloaded from GitHub, verified with SHA-256, and installed with `default-jre-headless`, fontconfig and DejaVu fonts. The server looks it up through `AUDIVERIS_BIN=/opt/audiveris/bin/Audiveris`.
- **Tesseract OCR** — Debian packages `tesseract-ocr` and `tesseract-ocr-eng`, used with Audiveris.
- **Spotify Basic Pitch 0.4.0** — installed by pip from `server/requirements.txt` with numpy, FastAPI, uvicorn, python-multipart, httpx, defusedxml, Pillow, pypdf and yt-dlp.

The first audio job is slower because Basic Pitch loads its model. The first image build takes several minutes because it downloads the Audiveris package and Python packages.

### Step 1 — Push the code

The deploy branch must contain this version of the repository. The repository's connected branch is `main`; merge or push the changes there before connecting Render (Render deploys the branch you choose).

### Step 2 — Create the Render web service

1. Go to <https://render.com> and sign up or sign in (a GitHub account works).
2. Click **New +** → **Web Service**.
3. Choose **Build and deploy from a Git repository** and connect the GitHub repository `Samedh-Bhargava/Music-AI`. Allow Render to read that repository if GitHub asks.
4. Set these fields:
   - **Name:** `sonora` (or any name you like; the address becomes `https://<name>.onrender.com`).
   - **Branch:** `main` (or your deploy branch).
   - **Root Directory:** leave empty (the `Dockerfile` is in the repository root).
   - **Runtime / Language:** **Docker**. Render detects the `Dockerfile`; no custom build or start command is needed.
   - **Region:** the one closest to you.
   - **Instance Type:** choose a plan with at least 2 GB RAM; 4 GB (2 vCPU) is recommended. Choose an always-on paid plan.
   - **Instance Count:** 1.
   - **Health Check Path:** `/api/health`.
   - **Auto-Deploy:** Yes (deploys when you push to the branch).
5. Open **Environment Variables** (Advanced) and add the variables in the next section.
6. Click **Create Web Service**. The first build runs the `Dockerfile` and starts `python -m server.main`.

If a host asks for commands directly instead of a `Dockerfile`:

- Build command: `docker build -t sonora .`
- Start command inside the container: `python -m server.main` (the container listens on `$PORT` and `0.0.0.0`).
- Manual local test of the image: `docker build -t sonora .` then `docker run --rm -p 8000:8000 -e PORT=8000 -e SONORA_REQUIRE_AUTH=true sonora` and open `http://127.0.0.1:8000`.

### Step 3 — Environment variables

Set these in the Render service's **Environment** page (or the host's secret/environment page). Values are plain text; there are no secret keys to paste.

**Required**

| Variable | Value | Meaning |
|---|---|---|
| `SONORA_REQUIRE_AUTH` | `true` | Every job, analysis, catalog and song route checks the signed-in Supabase session. Without this the server refuses a public bind. |
| `SONORA_ENABLE_YTDLP` | `false` | Keep YouTube downloading off unless you have reviewed the terms and copyright rules. The image also defaults to `false`. |
| `SONORA_JOB_TEMP_DIR` | `/tmp/sonora-jobs` | Per-job upload working folders. Cleaned after each job and swept on startup. The image sets this too. |

**Provided by the host — do not set it yourself**

| Variable | Value | Meaning |
|---|---|---|
| `PORT` | set by Render (or your host) | The server reads `PORT` and binds `0.0.0.0` on that port. Default is `8000` when unset. |

**Optional limits and tuning** (defaults are already conservative)

| Variable | Default | Meaning |
|---|---|---|
| `HOST` | `0.0.0.0` | Interface to bind. Leave unset in the cloud. |
| `SONORA_MAX_UPLOAD_MB` | `100` | Maximum upload size; rejected during streaming (HTTP 413). |
| `SONORA_MAX_AUDIO_SECONDS` | `900` | Maximum audio length checked with ffprobe (HTTP 422). |
| `SONORA_MAX_VIDEO_SECONDS` | `900` | Maximum video length checked with ffprobe (HTTP 422). |
| `SONORA_MAX_PDF_PAGES` | `20` | Maximum PDF pages per upload. |
| `SONORA_MAX_IMAGE_DIMENSION` | `10000` | Maximum image width/height in pixels. |
| `SONORA_MAX_PDF_DIMENSION` | `20000` | Maximum PDF page width/height in points. |
| `SONORA_ANALYSIS_CONCURRENCY` | `1` | Parallel analysis workers. Keep `1` on 2 GB RAM; `2` only on a larger instance. |
| `SONORA_ANALYSIS_QUEUE_LIMIT` | `25` | Maximum queued plus running jobs before HTTP 429. |
| `SONORA_JOB_RETENTION_SECONDS` | `3600` | How long finished job results stay readable in memory. |
| `SONORA_AUDIVERIS_TIMEOUT_SECONDS` | `300` | Audiveris time limit per page/PDF. |
| `SONORA_FFMPEG_TIMEOUT_SECONDS` | `300` | ffmpeg/ffprobe time limit. |
| `SONORA_YTDLP_TIMEOUT_SECONDS` | `180` | yt-dlp time limit (only if `SONORA_ENABLE_YTDLP=true`). |
| `SONORA_SUBPROCESS_OUTPUT_LIMIT_KB` | `2048` | Cap on captured tool logs. |
| `SONORA_FFMPEG_BIN`, `SONORA_FFPROBE_BIN`, `AUDIVERIS_BIN` | image paths | Override tool locations only if you replace the image. The image sets `AUDIVERIS_BIN=/opt/audiveris/bin/Audiveris`. |

**Never set these in the cloud**

- `SONORA_ALLOW_INSECURE_PUBLIC_BIND=true` — this turns off the public-bind authentication guard. It exists only for the loopback-published `docker-compose.yml` on a home computer.
- `SUPABASE_SERVICE_ROLE_KEY` or any Supabase secret key — Sonora does not use one. The server checks Supabase access tokens with the public publishable key that is already in `server/main.py`; the browser uses the same public key. A service-role key would bypass row-level security and must never be placed in the server environment, the frontend, or Git.

### Step 4 — Supabase settings for the public address

The Supabase project URL and public publishable key are already in the app. In the Supabase dashboard for that project:

1. Open **Authentication** → **URL Configuration**.
2. Set **Site URL** to `https://<your-service>.onrender.com`.
3. Add `https://<your-service>.onrender.com` (and `https://<your-service>.onrender.com/studio`) to **Redirect URLs**. This makes email-confirmation and password-reset links return to the cloud site.
4. Keep row-level security enabled on `public.sonora_libraries` (the schema in `supabase/schema.sql` already enables it). Do not add a service-role key anywhere.

### Step 5 — Check the deployment

1. Open `https://<your-service>.onrender.com/api/health` in a browser. You should see JSON with `"status": "ok"`, `"authentication": {"required": true}`, and the model flags. This is the health check URL Render calls.
2. Run a quick anonymous check from a terminal:
   ```bash
   curl -i -X POST https://<your-service>.onrender.com/api/jobs
   curl -i https://<your-service>.onrender.com/api/jobs/anything
   ```
   Both must return **401** with a "Sign in…" message. `GET /api/health` must stay **200**.
3. Open `https://<your-service>.onrender.com/studio` on the laptop and on the phone.
4. Before signing in, the top bar shows **Sign in to analyze**. Open **Analyze** and check that the sign-in notice and **Sign in** button appear instead of a silent failure.
5. Click **Sign in**, create or use your Sonora account, then open **Analyze** again. The badge changes to **AI server ready**.
6. Upload a small score image or a short MP3. Check the upload percent, job stage, progress bar, ETA, and **Cancel** on the phone and the laptop.
7. Confirm a job can be cancelled: start a longer audio file, press **Cancel**, and check that the job stops and the progress closes.
8. Optional: use **Play on Piano** as before. MIDI playback still runs in the browser and does not use the cloud server.

### Security and reliability notes

- **HTTPS:** Render terminates HTTPS for the `onrender.com` address. Use only that `https://` URL. If you use a custom domain, enable its certificate before sharing the link.
- **No unauthenticated public processing:** `SONORA_REQUIRE_AUTH=true` makes `POST /api/jobs`, `GET /api/jobs/{id}`, `POST /api/jobs/{id}/cancel`, the legacy `/api/analyze/*` routes, `/api/search`, `/api/youtube*`, and `/api/songs/*` return 401 without a valid Supabase access token. Jobs are tied to the signed-in user; another user gets 404 for someone else's job.
- **Server-side limits:** upload size (100 MB), audio/video duration (15 minutes), PDF pages (20) and image dimension limits are enforced on the server before Audiveris, ffmpeg or Basic Pitch read the file. The browser shows the server's message.
- **Temporary cleanup:** each job streams its upload into a per-job folder under `SONORA_JOB_TEMP_DIR`. The folder (source file, extracted audio, OMR output) is removed when the job finishes, fails, is cancelled, or shuts down; expired jobs are removed after the retention window; orphaned folders are swept on the next startup. Source uploads are not stored permanently and are not put in the cloud score library. Saved scores live in Supabase through the existing library sync, not on the server disk.
- **One instance only:** the job queue is in memory. A restart clears queued or running jobs (the client shows an error and you can upload again). Do not enable horizontal scaling or multiple instances.
- **Supabase auth verification:** if Supabase is unreachable, protected routes return 503 rather than allowing the request. An invalid or expired token returns 401 and the browser reopens the sign-in dialog.

### Updating and rollback

- Push to the deploy branch; Render rebuilds and restarts automatically.
- A restart clears running jobs. Wait for jobs to finish before deploying.
- To roll back, redeploy an earlier commit from Render's **Deploys** page.

### Troubleshooting

| Symptom | What to do |
|---|---|
| Build fails downloading Audiveris | Rebuild the service; the `Dockerfile` retries the download five times and then verifies its SHA-256. |
| Server log says "refuses to bind" | `SONORA_REQUIRE_AUTH=true` is missing. Add it and redeploy. Do not add the insecure override in the cloud. |
| Top bar stays "AI server offline" | The service is still building, crashed, or the health check is failing. Open `/api/health` and the Render logs. |
| Top bar says "Sign in to analyze" | Expected before sign-in. Press **Sign in** and use your Sonora account. |
| "Your Sonora session expired" | Sign out and sign in again. |
| "Could not verify your Sonora account" (503) | Supabase could not be reached from the server; try again shortly. |
| First audio upload is slow | Basic Pitch loads its model on the first job. Later jobs are faster. |
| Out of memory during audio analysis | Use a larger instance (4 GB) and keep `SONORA_ANALYSIS_CONCURRENCY=1`. |

### What could not be verified in this environment

The build VM for this change has no Docker (or Podman/Buildah) installed, so the image was not built and no container was started here. The server start path, `PORT` handling, bind guard, auth responses, limits and cleanup are covered by automated tests, and the `Dockerfile` was checked by text assertions. The first real image build happens on the host when you create the service.

Offline score caching/sync (Part 8) and the Capacitor Android app are not part of this guide and remain separate later work.
