# Changelog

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
