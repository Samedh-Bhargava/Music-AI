"""Notation metadata shared by MusicXML parsing and exports.

Parses the MusicXML notation elements that describe how a note is played:
articulations (staccato, accent, tenuto, marcato), ties/slurs/holds,
dynamics, and pedal markings. The browser mirrors this in the version-2
score schema so the UI can show note sprites per articulation.
"""

from __future__ import annotations

from typing import Any


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def _find_local(element: Any, name: str) -> list[Any]:
    return [node for node in element.iter() if _local_name(node.tag) == name]


def parse_articulation(node: Any) -> list[str]:
    """Return articulation strings for one MusicXML note element."""
    found: list[str] = []
    order = ["staccato", "staccatissimo", "accent", "tenuto", "marcato", "trill", "turn", "mordent", "inverted-mordent", "appoggiatura", "acciaccatura"]
    for name in order:
        nodes = _find_local(node, name)
        if nodes:
            found.append(name)
    # Fermata / accent / tenuto are often written as <accidental> with attribute.
    accidental = node.attrib.get("accidental") or node.attrib.get("accid")
    if accidental in {"acc", "accident", "stacc", "tenut"}:
        found.append("fermata" if accidental in {"acc", "accident"} else "tenuto")
    return found


def parse_note_articulations(node: Any) -> list[str]:
    return parse_articulation(node)


def parse_tie_types(node: Any) -> list[str]:
    """Collect tie types ("start"/"stop") for a note."""
    types = []
    for tag in ("tie", "tied"):
        for local in _find_local(node, tag):
            kind = local.attrib.get("type")
            if kind in ("start", "stop"):
                types.append(kind)
    return list(dict.fromkeys(types))


def note_articulation_set(node: Any) -> set[str]:
    return set(parse_note_articulations(node))


def parse_pedal_nodes(node: Any) -> list[str]:
    """Return pedal marks on a note (e.g. "sustain", "una")."""
    found = []
    for local in _find_local(node, "pedal"):
        found.append(local.attrib.get("type", "sustain"))
    for local in _find_local(node, "unpiano"):
        found.append("una")
    return found
