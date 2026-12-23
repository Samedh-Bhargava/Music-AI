from __future__ import annotations

import os
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from server.songs import chord_timeline, detect_chord
from server.tooling import tool_available, tool_executable


class ToolingTests(unittest.TestCase):
    def test_env_override_finds_custom_tool(self):
        with tempfile.TemporaryDirectory() as directory:
            tool = Path(directory) / "ffprobe"
            tool.write_text("#!/bin/sh\n")
            tool.chmod(tool.stat().st_mode | stat.S_IEXEC)
            with patch.dict(os.environ, {"SONORA_FFPROBE_BIN": str(tool)}, clear=False):
                self.assertEqual(tool_executable("ffprobe"), str(tool))
                self.assertTrue(tool_available("ffprobe"))

    def test_missing_tool_reports_not_available(self):
        with tempfile.TemporaryDirectory() as directory:
            missing = str(Path(directory) / "not-a-tool")
            with patch.dict(os.environ, {"SONORA_FFPROBE_BIN": missing}, clear=False), patch(
                "server.tooling.shutil.which", return_value=None
            ):
                self.assertFalse(tool_available("ffprobe"))


class ChordTests(unittest.TestCase):
    def test_detect_major_minor_and_seventh(self):
        self.assertEqual(detect_chord({0: 2, 4: 1, 7: 1})["name"], "C")
        self.assertEqual(detect_chord({9: 2, 0: 1, 4: 1})["name"], "Am")
        self.assertEqual(detect_chord({7: 2, 11: 1, 2: 1, 5: 1})["name"], "G7")

    def test_chord_timeline_groups_measures(self):
        score = {
            "meter": "4/4",
            "measureCount": 2,
            "notes": [
                {"pitch": "C3", "measure": 1, "beat": 0, "duration": 4},
                {"pitch": "E4", "measure": 1, "beat": 0, "duration": 4},
                {"pitch": "G4", "measure": 1, "beat": 0, "duration": 4},
                {"pitch": "F3", "measure": 2, "beat": 0, "duration": 4},
                {"pitch": "A4", "measure": 2, "beat": 0, "duration": 4},
                {"pitch": "C5", "measure": 2, "beat": 0, "duration": 4},
            ],
        }
        timeline = chord_timeline(score)
        self.assertEqual([chord["name"] for chord in timeline], ["C", "F"])
        self.assertEqual(timeline[0]["measure"], 1)
        self.assertEqual(timeline[1]["measure"], 2)

    def test_empty_score_has_no_chords(self):
        self.assertEqual(chord_timeline({"meter": "4/4", "notes": []}), [])


class SongRouteTests(unittest.TestCase):
    def setUp(self):
        from server.main import app
        self.client = TestClient(app)

    def test_song_search_route_returns_results(self):
        results = [{"identifier": "item-1", "title": "Song", "artist": "Artist", "url": "https://archive.org/details/item-1"}]
        with patch("server.main.search_archive_songs", new=AsyncMock(return_value=results)):
            response = self.client.get("/api/songs/search", params={"q": "song"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["results"], results)

    def test_song_tracks_route_returns_tracks(self):
        payload = {"identifier": "item-1", "title": "Song", "artist": "Artist", "tracks": [{"name": "song.mp3", "streamUrl": "https://archive.org/download/item-1/song.mp3"}]}
        with patch("server.main.archive_song_tracks", new=AsyncMock(return_value=payload)):
            response = self.client.get("/api/songs/tracks", params={"identifier": "item-1"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["tracks"][0]["name"], "song.mp3")

    def test_song_tracks_rejects_invalid_identifier(self):
        response = self.client.get("/api/songs/tracks", params={"identifier": "../bad"})
        self.assertEqual(response.status_code, 422)


class AudioJobTests(unittest.IsolatedAsyncioTestCase):
    async def test_audio_job_returns_chords_and_confidence(self):
        from server.main import _run_audio_job

        class Handle:
            workdir = "."
            updates = []

            def update(self, *args):
                self.updates.append(args)

        score = {
            "meter": "4/4",
            "measureCount": 1,
            "notes": [
                {"pitch": "C3", "measure": 1, "beat": 0, "duration": 4},
                {"pitch": "E4", "measure": 1, "beat": 0, "duration": 4},
                {"pitch": "G4", "measure": 1, "beat": 0, "duration": 4},
            ],
        }
        confidence = {"kind": "estimated", "notesScored": 3}
        with patch("server.main.transcribe_audio", return_value=(score, confidence)):
            result = await _run_audio_job(Handle(), Path("song.wav"), "Song", None, None, "Piano", "song.wav")
        self.assertEqual(result["score"], score)
        self.assertEqual(result["confidence"], confidence)
        self.assertEqual([chord["name"] for chord in result["chords"]], ["C"])
        self.assertEqual(result["source"]["kind"], "audio")


if __name__ == "__main__":
    unittest.main()
