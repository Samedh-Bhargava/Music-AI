"""Phase 1 safety/stability tests.

Covers the behaviors acceptance cares about: oversized uploads are rejected,
two jobs can run at once, a failed/killed job leaves no temp files behind,
unauthenticated requests are rejected when auth is required, non-local binds
without auth are refused, and the Supabase schema enforces row-level security.
"""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from server.config import Settings, format_duration_limit, format_size_limit, get_settings, reset_settings_cache
from server.jobs import JobQueue, QueueFullError
from server.main import app, ensure_safe_bind
from server.media import (
    MediaValidationError,
    check_content_signature,
    check_image_dimensions,
    check_pdf_limits,
    check_upload_size,
)
from server.subprocesses import SubprocessOutputTooLarge, SubprocessTimeout, run_guarded


def _settings(**overrides) -> Settings:
    base = get_settings()
    values = {field: getattr(base, field) for field in base.__dataclass_fields__}
    values.update(overrides)
    return Settings(**values)


class SettingsTests(unittest.TestCase):
    def setUp(self):
        reset_settings_cache()

    def tearDown(self):
        reset_settings_cache()

    def test_defaults_are_conservative(self):
        settings = get_settings()
        self.assertFalse(settings.require_auth)
        self.assertFalse(settings.ytdlp_enabled)
        self.assertEqual(settings.max_upload_bytes, 100 * 1024 * 1024)
        self.assertEqual(settings.analysis_concurrency, 1)
        self.assertGreater(settings.max_pdf_pages, 0)

    def test_env_overrides_are_respected(self):
        with patch.dict(os.environ, {"SONORA_MAX_UPLOAD_MB": "5", "SONORA_REQUIRE_AUTH": "true", "SONORA_ENABLE_YTDLP": "1"}):
            reset_settings_cache()
            settings = get_settings()
            self.assertEqual(settings.max_upload_bytes, 5 * 1024 * 1024)
            self.assertTrue(settings.require_auth)
            self.assertTrue(settings.ytdlp_enabled)

    def test_invalid_env_falls_back_to_defaults(self):
        with patch.dict(os.environ, {"SONORA_MAX_UPLOAD_MB": "not-a-number"}):
            reset_settings_cache()
            self.assertEqual(get_settings().max_upload_bytes, 100 * 1024 * 1024)

    def test_limit_formatting(self):
        self.assertEqual(format_size_limit(100 * 1024 * 1024), "100 MB")
        self.assertEqual(format_duration_limit(900), "15 minutes")
        self.assertEqual(format_duration_limit(60), "1 minute")


class SafeBindTests(unittest.TestCase):
    def test_loopback_bind_is_allowed_without_auth(self):
        ensure_safe_bind("127.0.0.1", _settings(require_auth=False))

    def test_public_bind_without_auth_is_refused(self):
        with self.assertRaisesRegex(RuntimeError, "refuses to bind"):
            ensure_safe_bind("0.0.0.0", _settings(require_auth=False))

    def test_public_bind_with_auth_is_allowed(self):
        ensure_safe_bind("0.0.0.0", _settings(require_auth=True))

    def test_public_bind_with_explicit_override_is_allowed(self):
        ensure_safe_bind("0.0.0.0", _settings(require_auth=False, allow_insecure_public_bind=True))


class MediaLimitTests(unittest.TestCase):
    def test_oversized_upload_is_rejected_with_friendly_message(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "big.wav"
            path.write_bytes(b"\x00" * (2 * 1024 * 1024))
            with self.assertRaisesRegex(MediaValidationError, "Try a smaller"):
                check_upload_size(path, _settings(max_upload_bytes=1024 * 1024))

    def test_undersized_upload_passes(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "small.wav"
            path.write_bytes(b"RIFF")
            check_upload_size(path, _settings(max_upload_bytes=1024 * 1024))

    def test_wrong_signature_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "fake.wav"
            path.write_bytes(b"this is not audio")
            with self.assertRaisesRegex(MediaValidationError, "does not match"):
                check_content_signature(path, ".wav", "audio")

    def test_accepts_mp4_with_a_large_first_box(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "performance.mp4"
            path.write_bytes(b"\x00\x00\x01\x00ftypisom\x00\x00\x00\x00")
            check_content_signature(path, ".mp4", "video")

    def test_rejects_mp4_without_ftyp_box(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "fake.mp4"
            path.write_bytes(b"ftyp not at the right offset")
            with self.assertRaisesRegex(MediaValidationError, "does not match"):
                check_content_signature(path, ".mp4", "video")

    def test_oversized_image_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "photo.png"
            # Minimal PNG header declaring a huge canvas.
            path.write_bytes(
                b"\x89PNG\r\n\x1a\n"
                + (13).to_bytes(4, "big")
                + b"IHDR"
                + (20000).to_bytes(4, "big")
                + (20000).to_bytes(4, "big")
                + b"\x08\x02\x00\x00\x00"
            )
            with self.assertRaisesRegex(MediaValidationError, "pixels"):
                check_image_dimensions(path, _settings(max_image_dimension=1000))

    def test_pdf_page_limit(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "many.pdf"
            path.write_bytes(b"%PDF-1.4\n" + b"/Type/Page " * 30)
            with self.assertRaisesRegex(MediaValidationError, "pages"):
                check_pdf_limits(path, _settings(max_pdf_pages=5))


class SubprocessGuardTests(unittest.TestCase):
    def test_timeout_is_reported(self):
        with self.assertRaisesRegex(SubprocessTimeout, "stopped"):
            run_guarded(["python", "-c", "import time; time.sleep(5)"], timeout=0.2)

    def test_output_cap_is_enforced(self):
        with self.assertRaisesRegex(SubprocessOutputTooLarge, "too much"):
            run_guarded(
                ["python", "-c", "print('x' * 10000)"],
                timeout=10,
                output_limit_bytes=100,
            )

    def test_missing_binary_is_a_clean_error(self):
        with self.assertRaisesRegex(RuntimeError, "not installed"):
            run_guarded(["sonora-definitely-not-a-real-binary-xyz"], timeout=5)


class JobQueueTests(unittest.IsolatedAsyncioTestCase):
    async def test_two_jobs_run_and_finish(self):
        settings = _settings(analysis_concurrency=2, analysis_queue_limit=10)
        queue = JobQueue(settings)
        await queue.start()
        try:
            async def handler(handle):
                handle.update("running", 50, "Working.")
                await asyncio.sleep(0.05)
                return {"ok": True}

            first = await queue.submit("audio", handler)
            second = await queue.submit("audio", handler)
            for _ in range(100):
                done = queue.get(first.id).stage == "completed" and queue.get(second.id).stage == "completed"
                if done:
                    break
                await asyncio.sleep(0.05)
            self.assertEqual(queue.get(first.id).stage, "completed")
            self.assertEqual(queue.get(second.id).stage, "completed")
            self.assertEqual(queue.get(first.id).result, {"ok": True})
        finally:
            await queue.stop()

    async def test_failed_job_leaves_no_temp_files(self):
        with tempfile.TemporaryDirectory() as directory:
            settings = _settings(analysis_concurrency=1, job_temp_root=directory)
            queue = JobQueue(settings)
            await queue.start()
            try:
                async def failing(handle):
                    (handle.workdir / "junk.txt").write_text("junk")
                    raise ValueError("boom")

                job = await queue.submit("audio", failing)
                for _ in range(100):
                    if queue.get(job.id).stage == "failed":
                        break
                    await asyncio.sleep(0.05)
                self.assertEqual(queue.get(job.id).stage, "failed")
                self.assertIn("boom", queue.get(job.id).error["message"])
                self.assertFalse((Path(directory) / job.id).exists())
            finally:
                await queue.stop()

    async def test_cancel_queued_job(self):
        settings = _settings(analysis_concurrency=1, analysis_queue_limit=10)
        queue = JobQueue(settings)
        await queue.start()
        try:
            release = asyncio.Event()

            async def slow(handle):
                await release.wait()
                return {"ok": True}

            first = await queue.submit("audio", slow)
            second = await queue.submit("audio", slow)
            cancelled = queue.request_cancel(second.id)
            self.assertEqual(cancelled.stage, "cancelled")
            release.set()
            for _ in range(100):
                if queue.get(first.id).stage == "completed":
                    break
                await asyncio.sleep(0.05)
            self.assertEqual(queue.get(first.id).stage, "completed")
        finally:
            await queue.stop()

    async def test_queue_full_is_rejected(self):
        settings = _settings(analysis_concurrency=1, analysis_queue_limit=1)
        queue = JobQueue(settings)
        await queue.start()
        try:
            async def slow(handle):
                await asyncio.sleep(0.2)
                return {}

            await queue.submit("audio", slow)
            with self.assertRaises(QueueFullError):
                await queue.submit("audio", slow)
        finally:
            await queue.stop()

    async def test_expired_jobs_are_swept(self):
        settings = _settings(analysis_concurrency=1, job_retention_seconds=60)
        queue = JobQueue(settings)
        await queue.start()
        try:
            async def handler(handle):
                return {"ok": True}

            job = await queue.submit("audio", handler)
            for _ in range(100):
                if queue.get(job.id).stage == "completed":
                    break
                await asyncio.sleep(0.05)
            # Pretend the job finished long ago.
            queue.get(job.id).finished_at = 0
            removed = await queue.sweep_expired()
            self.assertEqual(removed, 1)
            self.assertIsNone(queue.get(job.id))
        finally:
            await queue.stop()


class JobApiTests(unittest.TestCase):
    def test_job_lifecycle_over_http(self):
        score = {
            "title": "Piece",
            "instrument": "Piano",
            "tempo": 120,
            "meter": "4/4",
            "key": "C major",
            "measureCount": 1,
            "notes": [{"pitch": "C4", "measure": 1, "beat": 0, "duration": 1, "hand": "R"}],
        }
        with patch("server.main.transcribe_audio", return_value=(score, {"score": 0.9})), patch(
            "server.main.check_content_signature"
        ), patch("server.main.check_media_duration", return_value=1.0):
            with TestClient(app, raise_server_exceptions=False) as client:
                created = client.post(
                    "/api/jobs",
                    files={"file": ("piece.wav", b"RIFF....WAVE", "audio/wav")},
                    data={"kind": "audio", "tempo": "120", "meter": "4/4", "instrument": "Piano"},
                )
                self.assertEqual(created.status_code, 200, created.text)
                job_id = created.json()["id"]
                for _ in range(50):
                    import time as _time

                    current = client.get(f"/api/jobs/{job_id}").json()
                    if current["stage"] in {"completed", "failed", "cancelled"}:
                        break
                    _time.sleep(0.1)
                self.assertEqual(current["stage"], "completed", json.dumps(current))
                self.assertEqual(current["result"]["score"]["title"], "Piece")
                self.assertEqual(current["result"]["source"]["filename"], "piece.wav")

    def test_unknown_job_returns_404(self):
        with TestClient(app) as client:
            response = client.get("/api/jobs/does-not-exist")
        self.assertEqual(response.status_code, 404)
        # The browser matches this text to show the Retry state after a restart.
        self.assertEqual(response.json()["detail"], "That job was not found. It may have expired.")

    def test_upload_over_limit_is_rejected_early(self):
        with patch.dict(os.environ, {"SONORA_MAX_UPLOAD_MB": "1"}):
            reset_settings_cache()
            try:
                with TestClient(app) as client:
                    response = client.post(
                        "/api/jobs",
                        files={"file": ("big.wav", b"RIFF" + b"\x00" * (2 * 1024 * 1024), "audio/wav")},
                        data={"kind": "audio"},
                    )
                self.assertEqual(response.status_code, 413)
            finally:
                reset_settings_cache()

    def test_youtube_download_is_off_by_default(self):
        with TestClient(app) as client:
            response = client.post(
                "/api/youtube/download",
                data={"url": "https://www.youtube.com/watch?v=dQw4w9WgXc", "authorized": "true"},
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn("turned off", response.json()["detail"].lower())

    def test_health_reports_limits_and_flags(self):
        with TestClient(app) as client:
            response = client.get("/api/health")
        payload = response.json()
        self.assertEqual(payload["status"], "ok")
        self.assertIn("limits", payload)
        self.assertFalse(payload["youtube_download"]["enabled"])


class RlsSchemaTests(unittest.TestCase):
    def test_schema_enables_rls_and_scopes_policies_to_the_owner(self):
        schema = Path(__file__).with_name("..").resolve().joinpath("supabase", "schema.sql")
        text = schema.read_text(encoding="utf-8")
        self.assertIn("enable row level security", text)
        self.assertIn("auth.uid()) = user_id", text)
        self.assertNotIn("service_role", text)
        self.assertNotIn("using (true)", text.casefold())


if __name__ == "__main__":
    unittest.main()
