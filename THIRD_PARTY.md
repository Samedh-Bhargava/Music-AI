# Third-party components and licences

Sonora bundles or calls the components below. Anything added later (piano
transcription models, beat trackers, soundfonts, homr) must be recorded here
with its licence **before** it is merged.

| Component | Version (pinned) | Licence | Role |
|---|---|---|---|
| Spotify Basic Pitch | 0.4.0 (`basic-pitch==0.4.0`) | Apache-2.0 | Audio-to-MIDI transcription |
| Audiveris | 5.7.0 | AGPL-3.0-or-later | Score-image/PDF optical music recognition |
| Bravura music font | current (eval/fonts/Bravura.otf) | SIL Open Font License 1.1 | Drawing SMuFL music symbols for the evaluation pages |
| FFmpeg / ffprobe | distribution package | LGPL/GPL components depending on build | Audio extraction from video |
| yt-dlp | 2026.12.6 | Unlicense | Optional authorized YouTube download/transcription (off by default) |
| FastAPI / Uvicorn / Starlette | 0.115.12 / 0.34.0 | MIT / BSD-3-Clause | Web server |
| httpx | 0.28.1 | BSD-3-Clause | Supabase auth verification and catalog search |
| defusedxml | 0.7.1 | PSF-style (Python Software Foundation) | Safe MusicXML parsing |
| Pillow | 13.0.0 | MIT-CMU (HPND-style) | Image dimension checks today; preprocessing later |
| pypdf | 7.3.1 | BSD-3-Clause | PDF handling reserved for typed page checks |
| numpy | 1.26.4 | BSD-3-Clause | Audio/model numerics |
| Supabase | hosted service | service terms | Accounts and cloud sync (`sb_publishable_` key is public by design) |

## Notes

- **Basic Pitch** is Apache-2.0; keep its licence notice when redistributing.
- **Audiveris is AGPL-3.0-or-later.** If you host Sonora as a network service
  that includes Audiveris, review the AGPL source-sharing obligations for
  network use and consult a lawyer before a public launch. The container
  downloads the official 5.7.0 Ubuntu package and verifies its SHA-256
  (`2a825e39ceeecaa6679ec8720ca2d74544532fed85f26656f258ce22f78b3e51`) at
  build time.
- **Never** place a Supabase `service_role` key in frontend code, the Docker
  image, or logs. The publishable key in `static/app.js` / `server/main.py` is
  designed to be public; authorization comes from the signed-in user's token
  plus row-level security.
- No copyrighted scores or recordings are bundled. Test material must be
  public-domain, self-recorded, or synthetic (see `eval/README.md` when the
  evaluation suite lands in Phase 2).
- Playback tones are synthesized with Web Audio; no sampled instrument
  libraries are bundled yet. Any future samples must be licence-checked here.
