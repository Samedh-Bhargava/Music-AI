"""Configurable Trinity piano practice exercises.

This module provides the Grade 6 technical exercise definitions referenced
in the master development prompt. It intentionally does not claim that every
piece labelled Grade 6 is an official Trinity examination piece.

The syllabus is configuration-driven so that future Trinity syllabus updates
can replace or extend the exercise definitions without changing engine code.
"""

from __future__ import annotations

from copy import deepcopy
from typing import Any


TRINITY_GRADE6: dict[str, Any] = {
    "name": "Trinity College London Grade 6",
    "year": "configurable",
    "scales": [
        {"name": "B-flat major", "root": "Bb", "octaves": 2, "type": "major", "fingers": "both"},
        {"name": "D major", "root": "D", "octaves": 2, "type": "major", "fingers": "both"},
        {"name": "B-flat harmonic minor", "root": "Bb", "octaves": 2, "type": "harmonic_minor", "fingers": "both"},
        {"name": "B-flat melodic minor", "root": "Bb", "octaves": 2, "type": "melodic_minor", "fingers": "both"},
        {"name": "D harmonic minor", "root": "D", "octaves": 2, "type": "harmonic_minor", "fingers": "both"},
        {"name": "D melodic minor", "root": "D", "octaves": 2, "type": "melodic_minor", "fingers": "both"},
        {"name": "Chromatic scale", "root": "C", "octaves": 2, "type": "chromatic", "fingers": "both"},
        {"name": "C major in thirds", "root": "C", "octaves": 2, "type": "thirds", "fingers": "both"},
    ],
    "arpeggios": [
        {"name": "B-flat major arpeggio", "root": "Bb", "type": "major"},
        {"name": "D major arpeggio", "root": "D", "type": "major"},
        {"name": "B-flat minor arpeggio", "root": "Bb", "type": "minor"},
        {"name": "D minor arpeggio", "root": "D", "type": "minor"},
    ],
}


def get_grade6_profile() -> dict[str, Any]:
    """Return a copy so callers cannot mutate the built-in syllabus."""
    return deepcopy(TRINITY_GRADE6)


def list_exercises(profile: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """List exercises as lightweight choices for the practice UI."""
    source = profile or get_grade6_profile()
    exercises: list[dict[str, Any]] = []
    for item in source.get("scales", []):
        exercises.append({"kind": "scale", "name": item["name"], "root": item["root"]})
    for item in source.get("arpeggios", []):
        exercises.append({"kind": "arpeggio", "name": item["name"], "root": item["root"]})
    return exercises
