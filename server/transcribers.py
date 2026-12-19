"""Abstract transcription interface and engine wrappers.

The transcription interface lets Sonora swap or compare audio-to-score
engines (Basic Pitch, future engines, etc.) behind a single contract.
"""

from __future__ import annotations

import math
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from server.main import transcribe_audio


@dataclass
class TranscriptionResult:
    """Outcome of a single transcription pass."""

    engine: str
    score: dict[str, Any]
    confidence: dict[str, Any]
    duration_seconds: float
    available: bool = True
    error: str | None = None


class Transcriber(ABC):
    """Abstract interface for audio-to-score transcription engines."""

    @property
    @abstractmethod
    def name(self) -> str:
        """Human-readable engine name."""

    @abstractmethod
    def is_available(self) -> bool:
        """Whether this engine can run in the current environment."""

    @abstractmethod
    def transcribe(
        self,
        source: Path,
        title: str,
        tempo: int | None = None,
        meter: str | None = None,
        instrument: str = "Piano",
    ) -> TranscriptionResult:
        """Transcribe an audio file into a schema-v2 score dict."""


class BasicPitchTranscriber(Transcriber):
    """Basic Pitch engine wrapped behind the Transcriber interface."""

    @property
    def name(self) -> str:
        return "Basic Pitch"

    def is_available(self) -> bool:
        try:
            from basic_pitch import ICASSP_2022_MODEL_PATH  # noqa: F401
            from basic_pitch.inference import Model, predict  # noqa: F401
            return True
        except Exception:
            return False

    def transcribe(
        self,
        source: Path,
        title: str,
        tempo: int | None = None,
        meter: str | None = None,
        instrument: str = "Piano",
    ) -> TranscriptionResult:
        start = time.perf_counter()
        try:
            score, confidence = transcribe_audio(
                source, title, tempo, meter, instrument
            )
            duration = time.perf_counter() - start
            return TranscriptionResult(
                engine=self.name,
                score=score,
                confidence=confidence,
                duration_seconds=round(duration, 4),
                available=True,
            )
        except Exception as error:  # noqa: BLE001
            duration = time.perf_counter() - start
            return TranscriptionResult(
                engine=self.name,
                score={},
                confidence={},
                duration_seconds=round(duration, 4),
                available=False,
                error=str(error)[:300],
            )


def compare_transcribers(
    transcribers: list[Transcriber],
    source: Path,
    title: str,
    tempo: int | None = None,
    meter: str | None = None,
    instrument: str = "Piano",
) -> dict[str, Any]:
    """Run multiple transcribers on the same source and compare results.

    Returns a dict with per-engine results plus an aggregate comparison,
    including a pairwise note-set overlap (Jaccard-ish) measure between
    each pair of engines to quantify engine disagreement.
    """
    results: list[dict[str, Any]] = []
    available = [t for t in transcribers if t.is_available()]

    for engine in available:
        result = engine.transcribe(source, title, tempo, meter, instrument)
        results.append(
            {
                "engine": result.engine,
                "available": result.available,
                "durationSeconds": result.duration_seconds,
                "error": result.error,
                "noteCount": len(result.score.get("notes", [])),
                "tempo": result.score.get("tempo"),
                "meter": result.score.get("meter"),
                "key": result.score.get("key"),
                "keyConfidence": result.score.get("keyConfidence"),
                "tempoConfidence": result.score.get("tempoConfidence"),
                "meterConfidence": result.score.get("meterConfidence"),
                "notes": [
                    {
                        "pitch": n.get("pitch"),
                        "measure": n.get("measure"),
                        "beat": n.get("beat"),
                        "duration": n.get("duration"),
                    }
                    for n in result.score.get("notes", [])
                ],
            }
        )

    # Pairwise note-set overlap between engines.
    def _note_key(note: dict[str, Any]) -> tuple[Any, ...]:
        return (
            note.get("pitch"),
            round(float(note.get("beat", 0)), 3),
            round(float(note.get("duration", 0)), 3),
        )

    comparisons: list[dict[str, Any]] = []
    for i in range(len(results)):
        for j in range(i + 1, len(results)):
            left = {_note_key(n) for n in results[i]["notes"]}
            right = {_note_key(n) for n in results[j]["notes"]}
            union = left | right
            overlap = len(left & right) / len(union) if union else 1.0
            comparisons.append(
                {
                    "engineA": results[i]["engine"],
                    "engineB": results[j]["engine"],
                    "noteOverlap": round(overlap, 4),
                    "notesA": len(left),
                    "notesB": len(right),
                    "sharedNotes": len(left & right),
                }
            )

    return {
        "source": str(source),
        "title": title,
        "tempo": tempo,
        "meter": meter,
        "instrument": instrument,
        "engines": results,
        "comparisons": comparisons,
    }


__all__ = [
    "TranscriptionResult",
    "Transcriber",
    "BasicPitchTranscriber",
    "compare_transcribers",
]
