"""Deployment-readiness tests: PORT/HOST binding, cloud auth, cleanup, docs.

Covers the Part 3 requirements: the server reads PORT, public binds still
require authentication, unauthenticated job/analysis requests return a clear
401, health stays public and reports auth, upload limits and temp cleanup still
work, and the Docker/deploy files match the code.
"""

from __future__ import annotations

import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from server.config import get_settings, reset_settings_cache, resolve_bind
from server.main import app, run_server
from server.media import MediaValidationError

ROOT = Path(__file__).resolve().parent.parent
SCORE = {
    "title": "Piece",
    "instrument": "Piano",
    "tempo": 120,
    "meter": "4/4",
    "key": "C major",
    "measureCount": 1,
    "notes": [{"pitch": "C4", "measure": 1, "beat": 0, "duration": 1, "hand": "R"}],
}
CLEANED_KEYS = {
    "PORT",
    "HOST",
    "SONORA_REQUIRE_AUTH",
    "SONORA_ALLOW_INSECURE_PUBLIC_BIND",
    "SONORA_JOB_TEMP_DIR",
    "SONORA_ENABLE_YTDLP",
}


def _env(**overrides: str) -> dict[str, str]:
    env = {key: value for key, value in os.environ.items() if key not in CLEANED_KEYS}
    env.update(overrides)
    return env


class _FakeResponse:
    def __init__(self, status_code: int, payload: dict | None = None) -> None:
        self.status_code = status_code
        self._payload = payload or {}

    def json(self) -> dict:
        return self._payload


class _FakeSupabase:
    """Stand-in for httpx.AsyncClient used by the Supabase token checks."""

    def __init__(self, users: dict[str, str] | None = None, error: Exception | None = None) -> None:
        self.users = users if users is not None else {"token-a": "user-a", "token-b": "user-b"}
        self.error = error

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return False

    async def get(self, _url, headers=None):
        if self.error is not None:
            raise self.error
        authorization = (headers or {}).get("Authorization", "")
        token = authorization.removeprefix("Bearer ").strip()
        if token not in self.users:
            return _FakeResponse(401)
        return _FakeResponse(200, {"id": self.users[token]})


class BindTests(unittest.TestCase):
    def setUp(self):
        reset_settings_cache()

    def tearDown(self):
        reset_settings_cache()

    def test_defaults_to_all_interfaces_on_port_8000(self):
        self.assertEqual(resolve_bind(env={}), ("0.0.0.0", 8000))

    def test_port_environment_variable_binds_all_interfaces(self):
        self.assertEqual(resolve_bind(env={"PORT": "10000"}), ("0.0.0.0", 10000))

    def test_host_environment_variable_overrides_the_interface(self):
        self.assertEqual(resolve_bind(env={"PORT": "10000", "HOST": "127.0.0.1"}), ("127.0.0.1", 10000))

    def test_explicit_cli_values_win_over_the_environment(self):
        self.assertEqual(resolve_bind("0.0.0.0", 9000, env={"PORT": "10000", "HOST": "127.0.0.1"}), ("0.0.0.0", 9000))
        self.assertEqual(resolve_bind(port=9000, env={"PORT": "10000"}), ("0.0.0.0", 9000))

    def test_invalid_port_falls_back_to_8000(self):
        self.assertEqual(resolve_bind(env={"PORT": "not-a-port"}), ("0.0.0.0", 8000))
        self.assertEqual(resolve_bind(env={"PORT": "70000"}), ("0.0.0.0", 8000))

    def test_run_server_passes_port_and_host_to_uvicorn(self):
        with patch.dict(os.environ, _env(PORT="10000", SONORA_REQUIRE_AUTH="true"), clear=True), patch(
            "uvicorn.run"
        ) as run:
            run_server([])
        run.assert_called_once()
        self.assertIs(run.call_args.args[0], app)
        self.assertEqual(run.call_args.kwargs["host"], "0.0.0.0")
        self.assertEqual(run.call_args.kwargs["port"], 10000)

    def test_run_server_refuses_public_port_without_auth(self):
        with patch.dict(os.environ, _env(PORT="10000"), clear=True):
            with self.assertRaisesRegex(RuntimeError, "refuses to bind"):
                run_server([])

    def test_run_server_cli_host_and_port_work(self):
        with patch.dict(os.environ, _env(PORT="10000"), clear=True), patch("uvicorn.run") as run:
            run_server(["--host", "127.0.0.1", "--port", "9001"])
        self.assertEqual(run.call_args.kwargs["host"], "127.0.0.1")
        self.assertEqual(run.call_args.kwargs["port"], 9001)

    def test_desktop_mode_always_binds_loopback(self):
        with patch.dict(os.environ, _env(PORT="10000"), clear=True), patch("uvicorn.run") as run:
            run_server(["--desktop", "--host", "0.0.0.0"])
        self.assertEqual(run.call_args.kwargs["host"], "127.0.0.1")
        self.assertEqual(run.call_args.kwargs["port"], 10000)


class CloudAuthTests(unittest.TestCase):
    def setUp(self):
        reset_settings_cache()

    def tearDown(self):
        reset_settings_cache()

    def _client(self, client: TestClient, fake: _FakeSupabase):
        return patch("server.main.httpx.AsyncClient", lambda *args, **kwargs: fake)

    def test_job_and_analysis_routes_refuse_anonymous_requests(self):
        fake = _FakeSupabase()
        with patch.dict(os.environ, _env(SONORA_REQUIRE_AUTH="true"), clear=True), self._client(None, fake):
            with TestClient(app, raise_server_exceptions=False) as client:
                created = client.post(
                    "/api/jobs",
                    files={"file": ("clip.wav", b"RIFF....WAVE", "audio/wav")},
                    data={"kind": "audio"},
                )
                status = client.get("/api/jobs/any-job-id")
                cancel = client.post("/api/jobs/any-job-id/cancel")
                score = client.post(
                    "/api/analyze/score",
                    files={"file": ("page.png", b"\x89PNG\r\n\x1a\n", "image/png")},
                )
                audio = client.post(
                    "/api/analyze/audio",
                    files={"file": ("clip.wav", b"RIFF....WAVE", "audio/wav")},
                )
                video = client.post(
                    "/api/analyze/video",
                    files={"file": ("clip.mp4", b"\x00\x00\x00\x18ftypisom", "video/mp4")},
                )
                search = client.get("/api/search", params={"q": "piano"})
                songs = client.get("/api/songs/search", params={"q": "piano"})
        for response, route in (
            (created, "POST /api/jobs"),
            (status, "GET /api/jobs/{id}"),
            (cancel, "POST /api/jobs/{id}/cancel"),
            (score, "POST /api/analyze/score"),
            (audio, "POST /api/analyze/audio"),
            (video, "POST /api/analyze/video"),
            (search, "GET /api/search"),
            (songs, "GET /api/songs/search"),
        ):
            self.assertEqual(response.status_code, 401, f"{route}: {response.text}")
            self.assertIn("sign in", response.json()["detail"].lower(), route)

    def test_health_stays_public_and_reports_auth_required(self):
        with patch.dict(os.environ, _env(SONORA_REQUIRE_AUTH="true"), clear=True):
            with TestClient(app, raise_server_exceptions=False) as client:
                response = client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "ok")
        self.assertTrue(payload["authentication"]["required"])
        text = json.dumps(payload).lower()
        self.assertNotIn("service_role", text)
        self.assertNotIn("sb_secret", text)

    def test_signed_in_user_can_run_and_cancel_own_job_only(self):
        fake = _FakeSupabase()
        score = dict(SCORE)
        with patch.dict(os.environ, _env(SONORA_REQUIRE_AUTH="true"), clear=True), self._client(None, fake), patch(
            "server.main.check_content_signature"
        ), patch("server.main.check_media_duration", return_value=1.0), patch(
            "server.main.transcribe_audio", return_value=(score, {"score": 0.9})
        ):
            with TestClient(app, raise_server_exceptions=False) as client:
                owner = {"Authorization": "Bearer token-a"}
                other = {"Authorization": "Bearer token-b"}
                created = client.post(
                    "/api/jobs",
                    headers=owner,
                    files={"file": ("clip.wav", b"RIFF....WAVE", "audio/wav")},
                    data={"kind": "audio", "instrument": "Piano"},
                )
                self.assertEqual(created.status_code, 200, created.text)
                job_id = created.json()["id"]
                self.assertEqual(client.get(f"/api/jobs/{job_id}", headers=other).status_code, 404)
                self.assertEqual(client.post(f"/api/jobs/{job_id}/cancel", headers=other).status_code, 404)
                current = client.get(f"/api/jobs/{job_id}", headers=owner)
                self.assertEqual(current.status_code, 200)
                for _ in range(80):
                    current = client.get(f"/api/jobs/{job_id}", headers=owner).json()
                    if current["stage"] in {"completed", "failed", "cancelled"}:
                        break
                    time.sleep(0.1)
                self.assertEqual(current["stage"], "completed", json.dumps(current))
                self.assertEqual(current["result"]["score"]["title"], "Piece")

    def test_expired_session_gets_a_clear_401(self):
        fake = _FakeSupabase()
        with patch.dict(os.environ, _env(SONORA_REQUIRE_AUTH="true"), clear=True), self._client(None, fake):
            with TestClient(app, raise_server_exceptions=False) as client:
                response = client.get("/api/jobs/x", headers={"Authorization": "Bearer expired-token"})
        self.assertEqual(response.status_code, 401)
        self.assertIn("expired", response.json()["detail"].lower())

    def test_supabase_outage_returns_503_not_success(self):
        fake = _FakeSupabase(error=httpx.ConnectError("offline"))
        with patch.dict(os.environ, _env(SONORA_REQUIRE_AUTH="true"), clear=True), self._client(None, fake):
            with TestClient(app, raise_server_exceptions=False) as client:
                response = client.get("/api/jobs/x", headers={"Authorization": "Bearer token-a"})
        self.assertEqual(response.status_code, 503)
        self.assertIn("could not verify", response.json()["detail"].lower())

    def test_duration_limit_is_still_enforced_server_side(self):
        fake = _FakeSupabase()
        with tempfile.TemporaryDirectory() as temp_root:
            with patch.dict(
                os.environ,
                _env(SONORA_REQUIRE_AUTH="true", SONORA_MAX_AUDIO_SECONDS="1", SONORA_JOB_TEMP_DIR=temp_root),
                clear=True,
            ), self._client(None, fake), patch("server.main.check_content_signature"), patch(
                "server.main.check_media_duration", side_effect=MediaValidationError("That recording is 12 minutes long.")
            ):
                with TestClient(app, raise_server_exceptions=False) as client:
                    response = client.post(
                        "/api/jobs",
                        headers={"Authorization": "Bearer token-a"},
                        files={"file": ("long.mp3", b"ID3\x03\x00\x00\x00\x00\x00\x00", "audio/mpeg")},
                        data={"kind": "audio", "instrument": "Piano"},
                    )
                self.assertEqual(response.status_code, 422)
                self.assertIn("12 minutes", response.json()["detail"])
                self.assertEqual(list(Path(temp_root).iterdir()), [])

    def test_uploaded_source_is_removed_after_processing(self):
        fake = _FakeSupabase()
        score = dict(SCORE)
        with tempfile.TemporaryDirectory() as temp_root:
            with patch.dict(
                os.environ,
                _env(SONORA_REQUIRE_AUTH="true", SONORA_JOB_TEMP_DIR=temp_root),
                clear=True,
            ), self._client(None, fake), patch("server.main.check_content_signature"), patch(
                "server.main.check_media_duration", return_value=1.0
            ), patch("server.main.transcribe_audio", return_value=(score, {"score": 0.9})):
                with TestClient(app, raise_server_exceptions=False) as client:
                    owner = {"Authorization": "Bearer token-a"}
                    created = client.post(
                        "/api/jobs",
                        headers=owner,
                        files={"file": ("secret-name.wav", b"RIFF....WAVE", "audio/wav")},
                        data={"kind": "audio", "instrument": "Piano"},
                    )
                    self.assertEqual(created.status_code, 200, created.text)
                    job_id = created.json()["id"]
                    current = created.json()
                    for _ in range(80):
                        current = client.get(f"/api/jobs/{job_id}", headers=owner).json()
                        if current["stage"] in {"completed", "failed", "cancelled"}:
                            break
                        time.sleep(0.1)
                    self.assertEqual(current["stage"], "completed", json.dumps(current))
                    self.assertEqual(list(Path(temp_root).iterdir()), [])
                    payload = json.dumps(current)
                    self.assertNotIn(temp_root, payload)
                    self.assertNotIn("source.wav", payload)
                    self.assertEqual(current["result"]["source"]["filename"], "secret-name.wav")


class DeploymentFileTests(unittest.TestCase):
    def test_dockerfile_uses_port_and_the_guarded_start_command(self):
        text = (ROOT / "Dockerfile").read_text(encoding="utf-8")
        self.assertIn('CMD ["python", "-m", "server.main"]', text)
        self.assertIn("PORT=8000", text)
        self.assertIn("HEALTHCHECK", text)
        self.assertIn("/api/health", text)
        self.assertIn("SONORA_JOB_TEMP_DIR=/tmp/sonora-jobs", text)
        self.assertIn("SONORA_REQUIRE_AUTH", text)
        self.assertNotIn("SONORA_ENABLE_YTDLP=true", text)
        self.assertIn("sonora", text)
        self.assertIn("Audiveris-5.7.0", text)
        self.assertIn("ffmpeg", text)
        self.assertIn("default-jre-headless", text)
        requirements = (ROOT / "server" / "requirements.txt").read_text(encoding="utf-8")
        self.assertIn("basic-pitch", requirements)
        self.assertIn("uvicorn", requirements)

    def test_basic_pitch_install_requires_python_311_in_requirements_and_docs(self):
        requirements = (ROOT / "server" / "requirements.txt").read_text(encoding="utf-8")
        self.assertIn("Python 3.11 is required", requirements)
        self.assertIn("TensorFlow <2.15.1", requirements)
        dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
        self.assertIn("FROM python:3.11", dockerfile)
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("python3.11 -m venv", readme)
        self.assertIn("Python 3.11", readme)
        guide = (ROOT / "docs" / "SONORA_GUIDE.md").read_text(encoding="utf-8")
        self.assertIn("python3.11 -m venv", guide)
        self.assertIn("TensorFlow <2.15.1", guide)

    def test_compose_stays_loopback_only(self):
        text = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
        self.assertIn("127.0.0.1:8000:8000", text)
        self.assertIn("SONORA_REQUIRE_AUTH", text)
        self.assertIn("SONORA_JOB_TEMP_DIR", text)

    def test_deploy_doc_lists_required_steps_and_variables(self):
        text = (ROOT / "DEPLOY.md").read_text(encoding="utf-8")
        for needle in (
            "/api/health",
            "SONORA_REQUIRE_AUTH=true",
            "PORT",
            "SONORA_JOB_TEMP_DIR",
            "Audiveris",
            "Basic Pitch",
            "ffmpeg",
            "ffprobe",
            "service-role",
            "docker build",
            "python -m server.main",
            "Render",
            "https://",
            "SONORA_ALLOW_INSECURE_PUBLIC_BIND",
            "SONORA_ENABLE_YTDLP",
            "SUPABASE_SERVICE_ROLE_KEY",
        ):
            self.assertIn(needle, text, needle)

    def test_required_public_environment_variables_are_documented_in_readme(self):
        text = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("| `PORT` |", text)
        self.assertIn("| `HOST` |", text)
        self.assertIn("DEPLOY.md", text)


if __name__ == "__main__":
    unittest.main()
