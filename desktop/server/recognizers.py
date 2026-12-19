"""Abstract score-recognition (OMR) interface and engine wrappers.

The recognizer interface lets Sonora swap or compare OMR engines (Audiveris,
future engines such as HOMR, etc.) behind a single contract.
"""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class RecognitionResult:
    """Outcome of a single score-recognition pass."""

    engine: str
    score: dict[str, Any]
    confidence: dict[str, Any]
    duration_seconds: float
    available: bool = True
    error: str | None = None


class Recognizer(ABC):
    """Abstract interface for score-recognition (OMR) engines."""

    @property
    @abstractmethod
    def name(self) -> str:
        """Human-readable engine name."""

    @abstractmethod
    def is_available(self) -> bool:
        """Whether this engine can run in the current environment."""

    @abstractmethod
    def recognize(
        self,
        source: Path,
        fallback_title: str,
    ) -> RecognitionResult:
        """Recognize a score image/PDF into a schema-v2 score dict."""


class AudiverisRecognizer(Recognizer):
    """Audiveris OMR engine wrapped behind the Recognizer interface."""

    def __init__(self) -> None:
        from server.main import recognize_score

        self._recognize_score = recognize_score

    @property
    def name(self) -> str:
        return "Audiveris"

    def is_available(self) -> bool:
        try:
            command = self._command()
            return command is not None
        except Exception:
            return False

    def _command(self) -> str | None:
        import os
        import shutil

        command = os.getenv("AUDIVERIS_BIN", "audiveris")
        resolved = shutil.which(command)
        if resolved:
            return resolved
        from pathlib import Path

        if Path(command).is_file():
            return command
        return None

    def recognize(
        self,
        source: Path,
        fallback_title: str,
    ) -> RecognitionResult:
        start = time.perf_counter()
        try:
            score = self._recognize_score(source, fallback_title)
            duration = time.perf_counter() - start
            return RecognitionResult(
                engine=self.name,
                score=score,
                confidence={},
                duration_seconds=round(duration, 4),
                available=True,
            )
        except Exception as error:  # noqa: BLE001
            duration = time.perf_counter() - start
            return RecognitionResult(
                engine=self.name,
                score={},
                confidence={},
                duration_seconds=round(duration, 4),
                available=False,
                error=str(error)[:300],
            )


def compare_recognizers(
    recognizers: list[Recognizer],
    source: Path,
    fallback_title: str,
) -> dict[str, Any]:
    """Run multiple recognizers on the same source and compare results.

    Returns a dict with per-engine results plus a pairwise score-match
    comparison between engines to quantify OMR disagreement.
    """
    from eval.metrics import match_score_events

    results: list[dict[str, Any]] = []
    available = [r for r in recognizers if r.is_available()]

    for engine in available:
        result = engine.recognize(source, fallback_title)
        notes = result.score.get("notes", [])
        results.append(
            {
                "engine": result.engine,
                "available": result.available,
                "durationSeconds": result.duration_seconds,
                "error": result.error,
                "noteCount": len(notes),
                "tempo": result.score.get("tempo"),
                "meter": result.score.get("meter"),
                "key": result.score.get("key"),
                "notes": [
                    {
                        "pitch": n.get("pitch"),
                        "measure": n.get("measure"),
                        "beat": n.get("beat"),
                        "duration": n.get("duration"),
                    }
                    for n in notes
                ],
            }
        )

    # Pairwise score-match overlap between engines.
    comparisons: list[dict[str, Any]] = []
    for i in range(len(results)):
        for j in range(i + 1, len(results)):
            left = results[i]["notes"]
            right = results[j]["notes"]
            if not left or not right:
                overlap = 0.0
            else:
                match = match_score_events(left, right)
                overlap = match.f1
            comparisons.append(
                {
                    "engineA": results[i]["engine"],
                    "engineB": results[j]["engine"],
                    "scoreOverlap": round(overlap, 4),
                    "notesA": len(left),
                    "notesB": len(right),
                }
            )

    return {
        "source": str(source),
        "title": fallback_title,
        "engines": results,
        "comparisons": comparisons,
    }


__all__ = [
    "RecognitionResult",
    "Recognizer",
    "AudiverisRecognizer",
    "compare_recognizers",
]
