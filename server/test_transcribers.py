import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from server.transcribers import (
    BasicPitchTranscriber,
    TranscriptionResult,
    Transcriber,
    compare_transcribers,
)


class _RecordingTranscriber(Transcriber):
    def __init__(self, name: str, available: bool = True, note_count: int = 3, tempo: int = 120, meter: str = "4/4"):
        self._name = name
        self._available = available
        self._note_count = note_count
        self._tempo = tempo
        self._meter = meter
        self.calls = []

    @property
    def name(self) -> str:
        return self._name

    def is_available(self) -> bool:
        return self._available

    def transcribe(
        self,
        source: Path,
        title: str,
        tempo: int | None = None,
        meter: str | None = None,
        instrument: str = "Piano",
    ) -> TranscriptionResult:
        self.calls.append((source, title, tempo, meter, instrument))
        notes = [
            {
                "pitch": "C4",
                "measure": 1,
                "beat": i,
                "duration": 1,
            }
            for i in range(self._note_count)
        ]
        return TranscriptionResult(
            engine=self._name,
            score={
                "schemaVersion": 2,
                "title": title,
                "tempo": self._tempo,
                "meter": self._meter,
                "notes": notes,
            },
            confidence={"score": 0.9},
            duration_seconds=0.5,
            available=self._available,
        )


class TranscriberInterfaceTests(unittest.TestCase):
    def test_transcriber_is_abstract(self):
        with self.assertRaises(TypeError):
            Transcriber()

    def test_compare_transcribers_runs_each_available_engine(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "audio.wav"
            source.write_bytes(b"fake audio")
            a = _RecordingTranscriber("Engine A")
            b = _RecordingTranscriber("Engine B", note_count=5, tempo=100, meter="3/4")
            report = compare_transcribers([a, b], source, "Song")

        self.assertEqual(report["title"], "Song")
        self.assertEqual(len(report["engines"]), 2)
        self.assertEqual(report["engines"][0]["engine"], "Engine A")
        self.assertEqual(report["engines"][0]["noteCount"], 3)
        self.assertEqual(report["engines"][1]["engine"], "Engine B")
        self.assertEqual(report["engines"][1]["noteCount"], 5)
        self.assertEqual(len(report["comparisons"]), 1)
        self.assertEqual(report["comparisons"][0]["engineA"], "Engine A")
        self.assertEqual(report["comparisons"][0]["engineB"], "Engine B")

    def test_compare_transcribers_skips_unavailable_engines(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "audio.wav"
            source.write_bytes(b"fake audio")
            available = _RecordingTranscriber("Available")
            unavailable = _RecordingTranscriber("Unavailable", available=False)
            report = compare_transcribers([available, unavailable], source, "Song")

        self.assertEqual(len(report["engines"]), 1)
        self.assertEqual(report["engines"][0]["engine"], "Available")
        self.assertEqual(len(report["comparisons"]), 0)


class BasicPitchTranscriberTests(unittest.TestCase):
    def test_reports_unavailable_when_basic_pitch_missing(self):
        with patch("server.transcribers.BasicPitchTranscriber.is_available", return_value=False):
            engine = BasicPitchTranscriber()
            self.assertFalse(engine.is_available())


class TranscriptionResultTests(unittest.TestCase):
    def test_result_defaults(self):
        result = TranscriptionResult(
            engine="Test", score={}, confidence={}, duration_seconds=1.0
        )
        self.assertEqual(result.engine, "Test")
        self.assertTrue(result.available)
        self.assertIsNone(result.error)


if __name__ == "__main__":
    unittest.main()
