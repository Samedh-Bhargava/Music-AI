from __future__ import annotations

import argparse
import asyncio
import csv
import importlib.util
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
import numpy as np
from defusedxml import ElementTree as SafeXML
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, RedirectResponse, Response
from starlette.concurrency import run_in_threadpool
from fastapi.staticfiles import StaticFiles

try:
    from .config import NOTE_REVIEW_THRESHOLD, Settings, get_settings, reset_settings_cache, resolve_bind
    from .jobs import JobHandle, QueueFullError, get_job_queue, reset_job_queue
    from .music_fidelity import estimate_key, estimate_meter, estimate_tempo, quantize_note, spell_midi_pitch
    from .instruments import (
        ANALYSIS_INSTRUMENTS,
        PLAYBACK_SOUNDS,
        detect_instrument,
        is_auto_instrument,
        playback_sound_for,
        predict_settings_for,
        resolve_instrument,
        transcription_settings,
    )
    from .instrument_fingering import apply_instrument_fingering
    from .hand_assignment import apply_hand_assignments, assign_hands
    from .fingering import apply_fingering, recommend_fingering
    from .score_preprocessing import preprocess_score_image, profile_summary
    from .tooling import tool_available, tool_executable
    from .songs import ARCHIVE_AUDIO_EXTENSIONS, ARCHIVE_IDENTIFIER, archive_song_tracks, chord_timeline, download_archive_track, search_archive_songs
    from .media import (
        MediaValidationError,
        check_content_signature,
        check_image_dimensions,
        check_media_duration,
        check_pdf_limits,
        check_upload_size,
        check_video_streams,
    )
    from .subprocesses import SubprocessCancelled, SubprocessOutputTooLarge, SubprocessTimeout, run_guarded, tail_text
except ImportError:  # Running as a script (desktop bundle or `python server/main.py`)
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from server.config import NOTE_REVIEW_THRESHOLD, Settings, get_settings, reset_settings_cache, resolve_bind
    from server.jobs import JobHandle, QueueFullError, get_job_queue, reset_job_queue
    from server.music_fidelity import estimate_key, estimate_meter, estimate_tempo, quantize_note, spell_midi_pitch
    from server.instruments import (
        ANALYSIS_INSTRUMENTS,
        PLAYBACK_SOUNDS,
        detect_instrument,
        is_auto_instrument,
        playback_sound_for,
        predict_settings_for,
        resolve_instrument,
        transcription_settings,
    )
    from server.instrument_fingering import apply_instrument_fingering
    from server.hand_assignment import apply_hand_assignments, assign_hands
    from server.fingering import apply_fingering, recommend_fingering
    from server.score_preprocessing import preprocess_score_image, profile_summary
    from server.tooling import tool_available, tool_executable
    from server.songs import ARCHIVE_AUDIO_EXTENSIONS, ARCHIVE_IDENTIFIER, archive_song_tracks, chord_timeline, download_archive_track, search_archive_songs
    from server.media import (
        MediaValidationError,
        check_content_signature,
        check_image_dimensions,
        check_media_duration,
        check_pdf_limits,
        check_upload_size,
        check_video_streams,
    )
    from server.subprocesses import SubprocessCancelled, SubprocessOutputTooLarge, SubprocessTimeout, run_guarded, tail_text


def parse_args(argv: list[str] | None = None):
    parser = argparse.ArgumentParser(description='Sonora Music AI Server')
    parser.add_argument('--port', type=int, default=None, help='Port to run on (default: PORT environment variable, or 8000)')
    parser.add_argument('--host', type=str, default=None, help='Host to bind (default: HOST, or 0.0.0.0 when PORT is set)')
    parser.add_argument('--desktop', action='store_true', help='Run in desktop app mode')
    parser.add_argument('--root', type=str, default='', help='Root directory for frontend files')
    return parser.parse_args(argv)


# Only parse real CLI arguments when running as a program. Importing this
# module from tests or tooling must not consume the caller's sys.argv.
args = parse_args(sys.argv[1:] if __name__ == "__main__" else [])

# Determine root path - in desktop mode, resources are in different locations
if args.root:
    ROOT = Path(args.root)
elif args.desktop and getattr(sys, 'frozen', False):
    # Running in a PyInstaller bundle
    ROOT = Path(sys._MEIPASS)
elif args.desktop:
    # Running in development desktop mode - project root
    ROOT = Path(__file__).resolve().parent.parent.parent
else:
    # Running in Docker/server mode
    ROOT = Path(__file__).resolve().parent.parent

SUPABASE_URL = "https://wltervpxulekpwsxrope.supabase.co"
SUPABASE_PUBLIC_KEY = "sb_publishable_hweBVG6gVkRyfGc2O2DG8Q_MXl0QGxR"
ALLOWED_IMAGE = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".pdf"}
ALLOWED_AUDIO = {".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aiff", ".aif"}
ALLOWED_VIDEO = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi"}
KEY_NAMES = {
    (0, "major"): "C major", (1, "major"): "G major", (2, "major"): "D major",
    (3, "major"): "A major", (4, "major"): "E major", (5, "major"): "B major",
    (6, "major"): "F# major", (7, "major"): "C# major", (-1, "major"): "F major",
    (-2, "major"): "Bb major", (-3, "major"): "Eb major", (-4, "major"): "Ab major",
    (-5, "major"): "Db major", (-6, "major"): "Gb major", (-7, "major"): "Cb major",
    (0, "minor"): "A minor", (1, "minor"): "E minor", (2, "minor"): "B minor",
    (3, "minor"): "F# minor", (4, "minor"): "C# minor", (5, "minor"): "G# minor",
    (6, "minor"): "D# minor", (7, "minor"): "A# minor", (-1, "minor"): "D minor",
    (-2, "minor"): "G minor", (-3, "minor"): "C minor", (-4, "minor"): "F minor",
    (-5, "minor"): "Bb minor", (-6, "minor"): "Eb minor", (-7, "minor"): "Ab minor",
}
PITCH_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
VELOCITY_DYNAMICS = ((38, "pp"), (54, "p"), (70, "mp"), (88, "mf"), (106, "f"), (128, "ff"))
_musicbrainz_lock = asyncio.Lock()
_analysis_semaphore = asyncio.Semaphore(1)
_musicbrainz_last_request = 0.0


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _child(element: Any, name: str) -> Any | None:
    return next((node for node in list(element) if _local_name(node.tag) == name), None)


def _text(element: Any | None, name: str, default: str = "") -> str:
    if element is None:
        return default
    child = _child(element, name)
    if child is None or child.text is None:
        return default
    return child.text.strip()


def _float(value: str, default: float = 0.0) -> float:
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return default
    return parsed if math.isfinite(parsed) else default


def _midi_pitch(step: str, alter: float, octave: str) -> tuple[str, int] | None:
    base = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}.get(step)
    if base is None or not re.fullmatch(r"-?\d+", octave):
        return None
    accidental = int(round(alter))
    if abs(alter - accidental) > 0.01 or accidental not in (-2, -1, 0, 1, 2):
        return None
    midi = (int(octave) + 1) * 12 + base + accidental
    if midi < 0 or midi > 127:
        return None
    if accidental in (-1, 0, 1):
        pitch = f"{step}{'#' if accidental == 1 else 'b' if accidental == -1 else ''}{octave}"
    else:
        pitch = f"{PITCH_NAMES[midi % 12]}{midi // 12 - 1}"
    return pitch, midi


def _instrument_from_part_name(name: str) -> str | None:
    """Match a MusicXML part name such as "Violin I" or "Acoustic Guitar" to a part instrument."""
    tokens = [token for token in re.split(r"[^a-z]+", str(name or "").casefold()) if token]
    for instrument in ("Piano", "Guitar", "Violin", "Flute"):
        if instrument.casefold() in tokens:
            return instrument
    return None


def _sounding_pitch(pitch: str, written_midi: int, semitones: int, key: str) -> str:
    """Move a written MusicXML pitch by a part transpose (for example guitar -12)."""
    sounding_midi = written_midi + semitones
    if not 0 <= sounding_midi <= 127:
        return pitch
    match = re.fullmatch(r"([A-G](?:bb|##|b|#)?)(-?\d+)", pitch)
    if semitones % 12 == 0 and match:
        return f"{match.group(1)}{int(match.group(2)) + semitones // 12}"
    return spell_midi_pitch(sounding_midi, key)


def _extract_musicxml(data: bytes) -> bytes:
    if data.lstrip().startswith(b"<"):
        return data
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = archive.namelist()
            container = next((name for name in names if name.lower() == "meta-inf/container.xml"), None)
            if container:
                root = SafeXML.fromstring(archive.read(container))
                for element in root.iter():
                    if _local_name(element.tag) == "rootfile":
                        musicxml_path = element.attrib.get("full-path")
                        if musicxml_path in names:
                            return archive.read(musicxml_path)
            candidate = next(
                (name for name in names if name.lower().endswith((".musicxml", ".xml")) and not name.lower().startswith("meta-inf/")),
                None,
            )
            if candidate:
                return archive.read(candidate)
    except (zipfile.BadZipFile, KeyError) as error:
        raise ValueError("Audiveris produced a score that could not be opened.") from error
    raise ValueError("Audiveris did not produce a MusicXML score.")


def parse_musicxml(data: bytes, fallback_title: str, *, dedupe_omr_notes: bool = False) -> dict[str, Any]:
    try:
        root = SafeXML.fromstring(_extract_musicxml(data))
    except Exception as error:
        raise ValueError("The score output is not valid MusicXML.") from error
    if _local_name(root.tag) != "score-partwise":
        raise ValueError("Only partwise MusicXML scores are currently supported.")
    parts = [element for element in list(root) if _local_name(element.tag) == "part"]
    if not parts:
        raise ValueError("No score part was found in the MusicXML file.")
    first_part = parts[0]
    part_id = first_part.attrib.get("id", "")
    part_list = next((element for element in list(root) if _local_name(element.tag) == "part-list"), None)
    part_name = ""
    part_metadata = []
    if part_list is not None:
        for score_part in list(part_list):
            metadata = {
                "id": score_part.attrib.get("id", ""),
                "name": _text(score_part, "part-name"),
            }
            part_metadata.append(metadata)
            if metadata["id"] == part_id:
                part_name = metadata["name"]
    instrument = _instrument_from_part_name(part_name) or "Piano"
    work = next((element for element in list(root) if _local_name(element.tag) == "work"), None)
    title = _text(work, "work-title") or _text(root, "movement-title") or fallback_title[:100]
    identification = next((element for element in list(root) if _local_name(element.tag) == "identification"), None)
    composer = ""
    if identification is not None:
        composer = next(
            (element.text.strip() for element in identification.iter() if _local_name(element.tag) == "creator" and element.attrib.get("type") == "composer" and element.text),
            "",
        )

    divisions = 1.0
    numerator, denominator = 4, 4
    key = "C major"
    tempo = 96
    dynamic = "mf"
    notes: list[dict[str, Any]] = []
    measure_bar_beats: dict[tuple[str, int], float] = {}
    tempos: list[dict[str, Any]] = []
    meters: list[dict[str, Any]] = []
    keys: list[dict[str, Any]] = []
    highest_exported_measure = 0
    known_part_ids = {meta["id"] for meta in part_metadata}
    for part in parts:
        identifier = part.attrib.get("id", "")
        if identifier not in known_part_ids:
            part_metadata.append({"id": identifier, "name": ""})
            known_part_ids.add(identifier)
    # Each part keeps its own instrument. A single unnamed or unknown part
    # stays Piano, while an unknown part in an ensemble becomes Other.
    part_instruments: dict[str, str] = {}
    for meta in part_metadata:
        matched = _instrument_from_part_name(meta["name"])
        part_instruments[meta["id"]] = matched or ("Piano" if len(parts) == 1 else "Other")
    # A score-partwise file can contain many instrument parts. Reading only the
    # first part silently discarded every other instrument in ensemble scores.
    for part_index, part in enumerate(parts):
      part_divisions = divisions
      part_transpose = 0
      measures = [element for element in list(part) if _local_name(element.tag) == "measure"]
      for measure_index, measure in enumerate(measures, start=1):
        raw_number = measure.attrib.get("number", "")
        measure_number = int(raw_number) if raw_number.isdigit() and int(raw_number) > 0 else measure_index
        highest_exported_measure = max(highest_exported_measure, measure_number)
        cursor = 0.0
        previous_note_start: float | None = None
        for item in list(measure):
            kind = _local_name(item.tag)
            if kind == "attributes":
                part_divisions = max(1.0, _float(_text(item, "divisions"), part_divisions))
                key_node = _child(item, "key")
                if key_node is not None and part_index == 0:
                    fifths = int(_float(_text(key_node, "fifths"), 0))
                    mode = _text(key_node, "mode", "major").lower()
                    key = KEY_NAMES.get((fifths, mode), key)
                    keys.append({"measure": measure_number, "beat": round(cursor, 4), "key": key})
                time_node = _child(item, "time")
                if time_node is not None and part_index == 0:
                    numerator = max(1, int(_float(_text(time_node, "beats"), numerator)))
                    denominator = max(1, int(_float(_text(time_node, "beat-type"), denominator)))
                    meters.append({
                        "measure": measure_number,
                        "beat": round(cursor, 4),
                        "meter": f"{numerator}/{denominator}",
                    })
                transpose_node = _child(item, "transpose")
                if transpose_node is not None:
                    chromatic = _float(_text(transpose_node, "chromatic"), 0.0)
                    octave_change = _float(_text(transpose_node, "octave-change"), 0.0)
                    part_transpose = int(round(chromatic + 12.0 * octave_change))
            elif kind == "direction":
                per_minute = _child(item, "per-minute")
                if per_minute is not None and part_index == 0:
                    parsed_tempo = int(_float(per_minute.text or "", tempo))
                    if parsed_tempo >= 1:
                        tempo = parsed_tempo
                        tempos.append({"measure": measure_number, "beat": round(cursor, 4), "tempo": tempo})
                dynamics = next((node for node in item.iter() if _local_name(node.tag) == "dynamics"), None)
                if dynamics is not None and part_index == 0:
                    marking = next((_local_name(node.tag) for node in list(dynamics)), "")
                    if marking in {"pp", "p", "mp", "mf", "f", "ff"}:
                        dynamic = marking
            elif kind == "sound":
                parsed_tempo = int(_float(item.attrib.get("tempo", ""), tempo))
                if parsed_tempo >= 1 and part_index == 0:
                    tempo = parsed_tempo
                    tempos.append({"measure": measure_number, "beat": round(cursor, 4), "tempo": tempo})
                velocity = item.attrib.get("dynamics")
                if velocity is not None and part_index == 0:
                    try:
                        dynamic_level = max(0, min(127, int(float(velocity))))
                        dynamic = next((name for threshold, name in VELOCITY_DYNAMICS if dynamic_level < threshold), "ff")
                    except ValueError:
                        pass
            elif kind in {"backup", "forward"}:
                amount = _float(_text(item, "duration")) / part_divisions
                cursor = max(0.0, cursor + (-amount if kind == "backup" else amount))
                previous_note_start = None
            elif kind == "note":
                duration = max(0.0625, _float(_text(item, "duration"), part_divisions) / part_divisions)
                is_chord_note = _child(item, "chord") is not None
                if _child(item, "rest") is not None:
                    if not is_chord_note:
                        cursor += duration
                        previous_note_start = None
                    continue
                pitch_node = _child(item, "pitch")
                if pitch_node is None:
                    if not is_chord_note:
                        previous_note_start = cursor
                        cursor += duration
                    continue
                parsed_pitch = _midi_pitch(
                    _text(pitch_node, "step"),
                    _float(_text(pitch_node, "alter"), 0),
                    _text(pitch_node, "octave"),
                )
                if parsed_pitch is None:
                    if not is_chord_note:
                        previous_note_start = cursor
                        cursor += duration
                    continue
                pitch, written_midi = parsed_pitch
                if part_transpose:
                    pitch = _sounding_pitch(pitch, written_midi, part_transpose, key)
                staff = "L" if _text(item, "staff") == "2" else "R"
                staff_number = _text(item, "staff", "1") or "1"
                voice = _text(item, "voice", "1") or "1"
                finger_node = next((node for node in item.iter() if _local_name(node.tag) == "fingering"), None)
                finger = finger_node.text.strip() if finger_node is not None and finger_node.text else ""
                articulations = sorted(
                    node.tag.rsplit("}", 1)[-1]
                    for node in item.iter()
                    if _local_name(node.tag) in {
                        "staccato", "accent", "tenuto", "marcato", "strong-accent",
                        "detached-legato", "staccatissimo", "spiccato", "scoop", "plop",
                    }
                )
                fermata = any(_local_name(node.tag) == "fermata" for node in item.iter())
                pedal_mark = next(
                    (node.attrib.get("type", "sustain") for node in item.iter() if _local_name(node.tag) == "pedal"),
                    None,
                )
                time_modification = _child(item, "time-modification")
                tuplet = None
                if time_modification is not None:
                    actual = _text(time_modification, "actual-notes")
                    normal = _text(time_modification, "normal-notes")
                    if actual and normal:
                        tuplet = f"{actual}:{normal}"
                ornament_names = {
                    "trill-mark": "trill", "mordent": "mordent", "inverted-mordent": "inverted-mordent",
                    "turn": "turn", "inverted-turn": "inverted-turn", "tremolo": "tremolo",
                }
                ornament = next(
                    (ornament_names[_local_name(node.tag)] for node in item.iter() if _local_name(node.tag) in ornament_names),
                    None,
                )
                grace_node = _child(item, "grace")
                if grace_node is not None and ornament is None:
                    ornament = "acciaccatura" if grace_node.attrib.get("slash") == "yes" else "appoggiatura"
                ties = [
                    node.attrib.get("type", "")
                    for node in item.iter()
                    if _local_name(node.tag) in {"tie", "tied"} and node.attrib.get("type")
                ]
                slur_types = {
                    node.attrib.get("type", "")
                    for node in item.iter()
                    if _local_name(node.tag) == "slur" and node.attrib.get("type") in {"start", "stop"}
                }
                note: dict[str, Any] = {
                    "pitch": pitch,
                    "measure": measure_number,
                    "beat": round(
                        previous_note_start if is_chord_note and previous_note_start is not None else cursor,
                        4,
                    ),
                    "duration": round(duration, 4),
                    "hand": staff,
                    "finger": finger[:2],
                    "dynamic": dynamic,
                    "part": part.attrib.get("id") or f"P{part_index + 1}",
                    "voice": voice,
                    "staffNumber": staff_number,
                    "tuplet": tuplet,
                    "ornament": ornament,
                    "grace": grace_node is not None,
                    "tie": bool(ties),
                    "ties": list(dict.fromkeys(ties)),
                    "slurStart": "start" in slur_types,
                    "slurStop": "stop" in slur_types,
                    "articulations": list(dict.fromkeys(articulations)),
                    "fermata": fermata,
                    "pedal": pedal_mark,
                    "velocity": None,
                }
                notes.append(note)
                if not is_chord_note:
                    previous_note_start = cursor
                    cursor += duration
        part_key = part.attrib.get("id") or f"P{part_index + 1}"
        measure_bar_beats[(part_key, measure_number)] = numerator * 4.0 / denominator
    if not notes:
        raise ValueError("The score engine found no readable pitched notes.")

    duplicate_count = 0
    adjusted_durations = 0
    removed_notes = 0
    if dedupe_omr_notes:
        # Audiveris can detect two noteheads for one printed note, especially
        # in old scans and dense chords. Remove exact repeats with the same
        # part, staff, voice, measure, beat and pitch, keeping the longer note.
        unique_notes: dict[tuple[str, int, float, str, str, str], int] = {}
        deduped: list[dict[str, Any]] = []
        for note in notes:
            key = (
                str(note.get("part") or ""),
                int(note.get("measure", 1) or 1),
                round(float(note.get("beat", 0) or 0), 4),
                str(note.get("voice") or ""),
                str(note.get("staffNumber") or ""),
                str(note.get("pitch") or ""),
            )
            existing_index = unique_notes.get(key)
            if existing_index is None:
                unique_notes[key] = len(deduped)
                deduped.append(note)
            else:
                duplicate_count += 1
                if float(note.get("duration", 0) or 0) > float(deduped[existing_index].get("duration", 0) or 0):
                    deduped[existing_index] = note
        notes = deduped

        # Audiveris can invent a one-note secondary voice that starts inside
        # the bar and runs past the bar line. Drop it when the main voice in
        # the same staff already has several notes.
        voice_groups: dict[tuple[str, int, str, str], list[dict[str, Any]]] = {}
        for note in notes:
            key = (
                str(note.get("part") or ""),
                int(note.get("measure", 1) or 1),
                str(note.get("voice") or "1"),
                str(note.get("staffNumber") or "1"),
            )
            voice_groups.setdefault(key, []).append(note)
        overflowing_single_notes: set[int] = set()
        for (part, measure, voice, staff), group in voice_groups.items():
            if len(group) != 1:
                continue
            bar_beats = measure_bar_beats.get((part, measure))
            if bar_beats is None:
                continue
            note = group[0]
            if float(note.get("beat", 0) or 0) + float(note.get("duration", 0) or 0) <= bar_beats + 0.0625:
                continue
            has_main_voice = any(
                other_part == part
                and other_measure == measure
                and other_staff == staff
                and other_voice != voice
                and len(other_group) > 1
                for (other_part, other_measure, other_voice, other_staff), other_group in voice_groups.items()
            )
            if has_main_voice:
                overflowing_single_notes.add(id(note))
        if overflowing_single_notes:
            removed_notes = len(overflowing_single_notes)
            notes = [note for note in notes if id(note) not in overflowing_single_notes]

        # Audiveris sometimes adds a dot to one note in a beamed pair, making
        # a measure one sixteenth too long. Remove that extra dot and move the
        # following notes left so the measure ends at the bar line.
        melody_groups: dict[tuple[str, int, str, str], list[dict[str, Any]]] = {}
        for note in notes:
            key = (
                str(note.get("part") or ""),
                int(note.get("measure", 1) or 1),
                str(note.get("voice") or "1"),
                str(note.get("staffNumber") or "1"),
            )
            melody_groups.setdefault(key, []).append(note)
        for (part, measure, _voice, _staff), group in melody_groups.items():
            bar_beats = measure_bar_beats.get((part, measure))
            if bar_beats is None or len(group) < 2:
                continue
            group.sort(key=lambda item: float(item.get("beat", 0) or 0))
            beats = [round(float(item.get("beat", 0) or 0), 4) for item in group]
            if len(set(beats)) != len(beats):
                continue
            last = group[-1]
            overflow = beats[-1] + float(last.get("duration", 0) or 0) - bar_beats
            if abs(overflow - 0.25) > 1e-6:
                continue
            dotted_index = next(
                (index for index, item in enumerate(group) if abs(float(item.get("duration", 0) or 0) - 0.75) < 1e-6),
                None,
            )
            if dotted_index is None or dotted_index == len(group) - 1:
                continue
            group[dotted_index]["duration"] = 0.5
            for item in group[dotted_index + 1:]:
                item["beat"] = round(float(item.get("beat", 0) or 0) - overflow, 4)
            adjusted_durations += 1

        # Clip note lengths to the bar line. Wrong flag or dot detection can
        # make the final note longer than the remaining space in the bar.
        cleaned_notes: list[dict[str, Any]] = []
        for note in notes:
            part = str(note.get("part") or "")
            measure = int(note.get("measure", 1) or 1)
            bar_beats = measure_bar_beats.get((part, measure))
            if bar_beats is None:
                cleaned_notes.append(note)
                continue
            beat = float(note.get("beat", 0) or 0)
            if beat >= bar_beats - 1e-6:
                removed_notes += 1
                continue
            allowed = bar_beats - beat
            if float(note.get("duration", 0) or 0) > allowed + 1e-6:
                note = {**note, "duration": round(allowed, 4)}
                adjusted_durations += 1
            cleaned_notes.append(note)
        notes = cleaned_notes

    grouped_indices: dict[str, list[int]] = {}
    for index, note in enumerate(notes):
        grouped_indices.setdefault(str(note.get("part") or ""), []).append(index)
    ordered_notes: list[dict[str, Any] | None] = [None] * len(notes)
    for part_key, indices in grouped_indices.items():
        part_notes = [notes[index] for index in indices]
        part_instrument = part_instruments.get(part_key, instrument)
        if part_instrument == "Piano":
            hand_result = assign_hands(part_notes)
            hand_notes = apply_hand_assignments(part_notes, hand_result)
            for hand_assignment, note in zip(hand_result["assignments"], hand_notes):
                if hand_assignment.get("hand"):
                    note["hand"] = hand_assignment["hand"]
            fingering_result = recommend_fingering(hand_notes, respect_existing=True)
            processed_notes = apply_fingering(hand_notes, fingering_result)
        else:
            processed_notes = apply_instrument_fingering(part_notes, part_instrument)
            for note in processed_notes:
                note["hand"] = "R"
                note["staffNumber"] = "1"
        for index, note in zip(indices, processed_notes):
            ordered_notes[index] = note
    final_notes = [note for note in ordered_notes if note is not None]
    for meta in part_metadata:
        part_instrument = part_instruments.get(meta["id"], instrument)
        meta["instrument"] = part_instrument
        meta["sound"] = playback_sound_for(part_instrument)
    score: dict[str, Any] = {
        "schemaVersion": 2,
        "title": title[:100] or "Recognized score",
        "composer": composer[:100],
        "instrument": instrument,
        "playbackSound": playback_sound_for(instrument),
        "tempo": tempo,
        "meter": f"{numerator}/{denominator}",
        "key": key,
        "keys": keys,
        "meters": meters,
        "tempos": tempos,
        "parts": part_metadata,
        "measureCount": max(highest_exported_measure, max(measure["measure"] for measure in notes)),
        "notes": final_notes,
    }
    review_flags: list[str] = []
    if duplicate_count:
        review_flags.append(
            "Audiveris exported repeated noteheads at the same pitch and time. Duplicates were removed; check crowded chords against the page."
        )
    if adjusted_durations or removed_notes:
        review_flags.append(
            "Some OMR note lengths or voices were adjusted to fit the measure. Check note lengths against the page."
        )
    if review_flags:
        score["reviewFlags"] = review_flags
    return score


def _audiveris_command() -> str:
    command = os.getenv("AUDIVERIS_BIN", "audiveris")
    resolved = shutil.which(command)
    if resolved:
        return resolved
    if Path(command).is_file():
        return command
    raise RuntimeError(
        "Audiveris is not installed or AUDIVERIS_BIN is not configured. "
        "Install the official Audiveris CLI or use the provided Docker image."
    )


def recognize_score(
    source: Path,
    fallback_title: str,
    settings: Settings | None = None,
    workdir: Path | None = None,
    cancel_event: threading.Event | None = None,
) -> dict[str, Any]:
    command = _audiveris_command()
    settings = settings or get_settings()
    temporary = None
    if workdir is None:
        temporary = tempfile.TemporaryDirectory(prefix="sonora-omr-")
        workdir = Path(temporary.name)
    try:
        output = workdir / "output"
        output.mkdir(parents=True, exist_ok=True)
        recognition_source = source
        review_flags: list[str] = []
        preprocess_details: dict[str, Any] = {}
        if source.suffix.lower() != ".pdf":
            recognition_source, review_flags = preprocess_score_image(source, workdir, details=preprocess_details)
        try:
            result = run_guarded(
                [command, "-batch", "-transcribe", "-export", "-output", str(output), str(recognition_source)],
                timeout=settings.audiveris_timeout_seconds,
                cwd=workdir,
                output_limit_bytes=settings.subprocess_output_limit_bytes,
                check=False,
                cancel_event=cancel_event,
            )
        except SubprocessCancelled:
            raise
        except SubprocessTimeout as error:
            raise RuntimeError(
                f"Score recognition timed out after {int(settings.audiveris_timeout_seconds)} seconds. "
                "Try a smaller image or a PDF with fewer pages."
            ) from error
        except SubprocessOutputTooLarge as error:
            raise RuntimeError("Score recognition produced an unreadable log. Try a clearer page.") from error
        candidates = sorted(
            path for path in output.rglob("*")
            if path.is_file() and path.suffix.lower() in {".mxl", ".musicxml", ".xml"}
        )
        log_output = "\n".join(
            path.read_text(encoding="utf-8", errors="replace")
            for path in output.rglob("*.log")
            if path.is_file()
        )
        diagnostic_lines = "\n".join(
            part for part in (result.stdout, result.stderr, log_output) if part
        ).splitlines()
        useful_lines = [
            line.strip()
            for line in diagnostic_lines
            if line.strip()
            and any(
                marker in line.casefold()
                for marker in (
                    "warn",
                    "error",
                    "exception",
                    "invalid",
                    "too few black pixels",
                    "created scores",
                    "could not export",
                    "cause detected",
                    "no correct rhythm",
                    "no timeoffset",
                    "too long",
                )
            )
        ]
        detail = "\n".join(useful_lines[-20:])[-2400:]
        if result.returncode != 0 and not candidates:
            message = "Audiveris could not recognize this score."
            if detail:
                message += f"\nAudiveris output:\n{detail}"
            raise RuntimeError(message)
        if not candidates:
            message = (
                "Audiveris finished without exporting MusicXML. It may have rejected the input "
                "or failed during transcription. If Audiveris reports no score systems or too few "
                "black pixels, confirm the image visibly contains the whole notation page, is "
                "straight and high contrast, and is not mostly blank."
            )
            if detail:
                message += f"\nAudiveris output:\n{detail}"
            if result.returncode == 0:
                low_resolution = (
                    "too low interline" in detail.casefold()
                    or "resolution is too low" in detail.casefold()
                )
                if low_resolution:
                    rejection = (
                        "Audiveris could not read the staff lines because the image resolution is too low. "
                        "Scan or export the page at about 300 DPI, with the notation filling most of the image, and try again."
                    )
                else:
                    rejection = (
                        "No readable music score was found in this image or PDF. Choose a clear page "
                        "with visible printed notation, not a meme, photo, or unrelated document."
                    )
                if detail:
                    rejection += f"\nRecognition details:\n{detail}"
                raise ValueError(rejection)
            raise RuntimeError(message)
        score = parse_musicxml(candidates[0].read_bytes(), fallback_title, dedupe_omr_notes=True)
        flags = list(score.get("reviewFlags") or [])
        flags.extend(review_flags)
        profile = str(preprocess_details.get("profile") or "default")
        score["preprocessProfile"] = profile
        note = profile_summary(preprocess_details)
        if note:
            flags.append(note)
        if any(
            marker in line.casefold()
            for line in diagnostic_lines
            for marker in ("no correct rhythm", "no timeoffset", "too long")
        ):
            flags.append("Audiveris reported uncertain rhythms on this page. Check note lengths and rests against the original.")
        if flags:
            score["reviewFlags"] = list(dict.fromkeys(flags))
        return score
    finally:
        if temporary is not None:
            temporary.cleanup()


def _validate_score_signature(path: Path, extension: str) -> None:
    signatures = {
        ".png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
        ".jpg": lambda data: data.startswith(b"\xff\xd8\xff"),
        ".jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
        ".bmp": lambda data: data.startswith(b"BM"),
        ".tif": lambda data: data.startswith((b"II*\x00", b"MM\x00*")),
        ".tiff": lambda data: data.startswith((b"II*\x00", b"MM\x00*")),
        ".pdf": lambda data: data.startswith(b"%PDF-"),
    }
    with path.open("rb") as source:
        header = source.read(8)
    if not signatures[extension](header):
        raise ValueError(f"The file content does not match the .{extension.lstrip('.')} file type.")


def extract_video_audio(source: Path, settings: Settings | None = None, workdir: Path | None = None) -> Path:
    settings = settings or get_settings()
    try:
        probe = run_guarded(
            [tool_executable("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-show_entries", "stream=codec_type", "-of", "json", str(source)],
            timeout=min(60.0, settings.ffmpeg_timeout_seconds),
            cwd=workdir or source.parent,
            output_limit_bytes=settings.subprocess_output_limit_bytes,
            check=False,
        )
    except SubprocessTimeout as error:
        raise ValueError("This video could not be inspected in time. Try a shorter, standard video file.") from error
    except SubprocessOutputTooLarge as error:
        raise ValueError("This video's metadata could not be read. Try a standard MP4 or WebM video.") from error
    except RuntimeError as error:
        raise RuntimeError("Video transcription requires ffprobe and ffmpeg. Use the provided Docker setup.") from error
    if probe.returncode != 0:
        raise ValueError("This file is not a readable video. Choose a valid video containing a performance.")
    try:
        metadata = json.loads(probe.stdout)
    except (TypeError, ValueError) as error:
        raise ValueError("This file's video metadata could not be read.") from error
    streams = metadata.get("streams", [])
    if not any(stream.get("codec_type") == "video" for stream in streams):
        raise ValueError("The uploaded file does not contain a video stream.")
    if not any(stream.get("codec_type") == "audio" for stream in streams):
        raise ValueError("This video has no audio track to transcribe.")
    duration = _float(metadata.get("format", {}).get("duration", ""))
    if duration <= 0:
        duration = max((_float(stream.get("duration", "")) for stream in streams), default=0.0)
    if duration <= 0:
        raise ValueError("The video duration could not be determined.")
    if duration > settings.max_video_duration_seconds:
        raise ValueError(
            f"That video is {duration / 60:.1f} minutes long. Sonora accepts videos up to "
            f"{settings.max_video_duration_seconds / 60:.0f} minutes. Trim the video and try again."
        )
    audio_path = (workdir or source.parent) / f"{source.stem}.wav"
    try:
        result = run_guarded(
            [tool_executable("ffmpeg"), "-nostdin", "-v", "error", "-i", str(source), "-vn", "-ac", "1", "-ar", "22050", "-c:a", "pcm_s16le", "-y", str(audio_path)],
            timeout=settings.ffmpeg_timeout_seconds,
            cwd=workdir or source.parent,
            output_limit_bytes=settings.subprocess_output_limit_bytes,
            check=False,
        )
    except SubprocessTimeout as error:
        raise ValueError("Extracting the video's audio took too long. Try a shorter or smaller video.") from error
    except SubprocessOutputTooLarge as error:
        raise ValueError("The video's audio could not be decoded. Try a standard MP4 or WebM video.") from error
    except RuntimeError as error:
        raise RuntimeError("Video transcription requires ffmpeg. Use the provided Docker setup.") from error
    if result.returncode != 0 or not audio_path.is_file() or audio_path.stat().st_size == 0:
        raise ValueError("The video's audio could not be decoded. Try a standard MP4 or WebM video.")
    return audio_path


def _infer_articulations_from_audio(notes: list[dict[str, Any]], tempo: int) -> list[dict[str, Any]]:
    """
    Heuristic articulation inference for audio/video transcriptions.

    Since Basic Pitch doesn't output articulation markings, we infer them
    from acoustic properties:
    - Short written duration relative to tempo → staccato
    - High velocity → accent
    - Overlapping sustain / long decay → pedal (sustain)
    - Very long held notes with fermata-like decay → fermata (rare)
    """
    if not notes:
        return notes

    # Beat duration in seconds at the detected tempo.
    beat_sec = 60.0 / max(1, tempo)
    # Quarter-note duration in seconds.
    quarter_sec = beat_sec
    # Staccato threshold: notes significantly shorter than a quaver (1/8).
    staccato_threshold = quarter_sec * 0.5  # shorter than an eighth note
    # Accent threshold: velocity > 100 (~f/ff).
    accent_threshold = 100
    # Pedal/sustain: notes whose audio end extends well past the next onset.
    # We approximate by checking IOI (inter-onset interval) vs. duration.
    pedal_gap = quarter_sec * 0.2

    # First pass: mark staccato and accent based on per-note properties.
    for note in notes:
        # Staccato: written duration is short (staccato eighth ≈ 0.5 beats,
        # but quantizer may give 0.25–0.5). Use absolute seconds.
        dur_sec = note["duration"] * beat_sec  # duration is in quarter-note beats
        # A segment that is tied to its neighbour continues the same sound, so
        # it must never be marked staccato.
        held = bool(note.get("ties")) or bool(note.get("tie"))
        if not held and dur_sec <= staccato_threshold and note["duration"] < 0.75:
            note.setdefault("articulations", []).append("staccato")
        # Accent from velocity.
        if note.get("velocity", 0) >= accent_threshold:
            note.setdefault("articulations", []).append("accent")

    # Second pass: detect pedal-like sustain by looking at gaps between
    # consecutive notes on the same voice/hand.
    # Sort by measure, beat, voice for stable ordering.
    notes.sort(key=lambda n: (n.get("measure", 1), n.get("beat", 0), n.get("voice", "1")))
    for i in range(len(notes) - 1):
        a = notes[i]
        b = notes[i + 1]
        # Only consider notes that are close in time and on same hand/voice.
        if a.get("voice") != b.get("voice") or a.get("hand") != b.get("hand"):
            continue
        a_end_beat = a["beat"] + a["duration"]
        b_start_beat = b["beat"]
        gap_beats = b_start_beat - a_end_beat
        gap_sec = gap_beats * beat_sec
        # If the gap is very small but the notes overlap in audio sustain
        # (typical of pedal), mark pedal on the first note.
        if 0 <= gap_sec <= pedal_gap and a["duration"] >= 0.5:
            a["pedal"] = a.get("pedal") or "sustain"

    # Third pass: fermata heuristic — very long note at phrase end
    # (last note or followed by a long rest). Skip for now; requires
    # phrase boundary detection. Could add if needed.

    # Deduplicate articulations per note.
    for note in notes:
        if "articulations" in note:
            note["articulations"] = list(dict.fromkeys(note["articulations"]))

    return notes


def _activation_for_note(output: Any, pitch: int, start: float, end: float) -> float | None:
    if not isinstance(output, dict) or "note" not in output:
        return None
    activations = np.asarray(output["note"])
    if activations.ndim == 3:
        activations = activations[0]
    if activations.ndim != 2 or activations.shape[0] == 0:
        return None
    pitch_index = pitch - 21
    if pitch_index < 0 or pitch_index >= activations.shape[1]:
        return None
    sample_rate = 22050
    hop_size = 256
    frame_start = max(0, min(activations.shape[0] - 1, int(start * sample_rate / hop_size)))
    frame_end = max(frame_start + 1, min(activations.shape[0], int(end * sample_rate / hop_size)))
    values = activations[frame_start:frame_end, pitch_index]
    if not len(values):
        return None
    return round(float(np.clip(np.mean(values), 0.0, 1.0)), 4)


def _split_note_across_bars(
    quantized_start: float, quantized_duration: float, bar_beats: float
) -> list[tuple[int, float, float]]:
    """Split one sounding note at bar lines, like a printed tied note.

    A held note that starts near the end of a bar is written as two notes
    joined by a tie. Splitting here keeps every note inside its measure and
    gives the editor real tie information to draw.
    """
    if bar_beats <= 0:
        bar_beats = 4.0
    segments: list[tuple[int, float, float]] = []
    cursor = max(0.0, float(quantized_start))
    remaining = max(0.0625, float(quantized_duration))
    guard = 0
    while remaining > 1e-6 and guard < 128:
        guard += 1
        measure = int(cursor // bar_beats) + 1
        bar_end = measure * bar_beats
        part = min(remaining, bar_end - cursor)
        if part <= 1e-6:
            cursor = bar_end
            continue
        segments.append((measure, round(cursor - (measure - 1) * bar_beats, 4), round(max(0.0625, part), 4)))
        cursor += part
        remaining -= part
    if not segments:
        measure = int(cursor // bar_beats) + 1
        segments.append((measure, round(cursor - (measure - 1) * bar_beats, 4), round(max(0.0625, quantized_duration), 4)))
    return segments


def activation_word(score: float | None) -> str:
    """Plain-word guide for an average Basic Pitch note activation."""
    if score is None:
        return ""
    if score >= 0.75:
        return "High"
    if score >= 0.5:
        return "Medium"
    return "Check this"


def transcribe_audio(
    source: Path, title: str, tempo: int | None = None, meter: str | None = None, instrument: str = "Piano"
) -> tuple[dict[str, Any], dict[str, Any]]:
    predict_settings = predict_settings_for(instrument)
    try:
        from basic_pitch import ICASSP_2022_MODEL_PATH
        from basic_pitch.inference import Model, predict

        model = _cached_basic_pitch_model(str(ICASSP_2022_MODEL_PATH), Model)
        model_output, _, events = predict(
            source,
            model_or_model_path=model,
            midi_tempo=tempo or 120,
            onset_threshold=predict_settings["onsetThreshold"],
            frame_threshold=predict_settings["frameThreshold"],
            minimum_note_length=predict_settings["minimumNoteLength"],
        )
    except Exception as error:
        raise RuntimeError(
            "Basic Pitch could not load or run. Use the Python 3.11 Docker setup and ensure its model dependencies installed correctly. "
            f"Details: {str(error)[:500]}"
        ) from error
    if not events:
        raise ValueError("No musical notes were detected. This may not be a music recording; try a clear recording with a prominent instrument.")

    detection = detect_instrument([
        {"start": float(start), "end": float(end), "pitch": int(midi_pitch)}
        for start, end, midi_pitch, _velocity, _bends in events
        if 0 <= int(midi_pitch) <= 127
    ])
    resolved_instrument = resolve_instrument(instrument, detection)
    settings = transcription_settings(resolved_instrument)
    in_range_events = [
        event for event in events
        if settings["minMidi"] <= int(event[2]) <= settings["maxMidi"]
    ]
    auto_range_fallback = False
    auto_guess_name = ""
    auto_guess_range = ""
    if not in_range_events:
        if is_auto_instrument(instrument):
            # Auto-detect guessed an instrument whose range holds no note.
            # Keep the recording as Other instead of rejecting the user's Auto choice.
            auto_range_fallback = True
            auto_guess_name = resolved_instrument
            auto_guess_range = settings["rangeLabel"]
            resolved_instrument = "Other"
            settings = transcription_settings("Other")
            in_range_events = list(events)
        else:
            raise ValueError(
                f"No notes were detected inside the {resolved_instrument} range ({settings['rangeLabel']}). "
                "Choose Auto or Other if the recording uses a different instrument."
            )
    events = in_range_events
    event_dicts = [
        {"start": float(start), "end": float(end)}
        for start, end, _midi_pitch, _velocity, _bends in events
    ]

    # Auto-detect tempo and meter when the caller did not supply them.
    detected_tempo = tempo
    tempo_confidence = None
    if detected_tempo is None:
        detected_tempo, tempo_confidence = estimate_tempo(event_dicts)
    detected_meter = meter
    meter_confidence = None
    if detected_meter is None:
        detected_meter, meter_confidence = estimate_meter(event_dicts, detected_tempo)

    if detected_tempo is None:
        detected_tempo = 120
    if detected_meter is None:
        detected_meter = "4/4"
    numerator, denominator = (int(part) for part in detected_meter.split("/"))
    bar_beats = numerator * 4 / denominator
    duration_seconds = 0.0
    try:
        duration_probe = subprocess.run(
            [tool_executable("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(source)],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if duration_probe.returncode == 0:
            duration_seconds = _float(duration_probe.stdout.strip())
    except (FileNotFoundError, subprocess.TimeoutExpired):
        duration_seconds = 0.0
    notes: list[dict[str, Any]] = []
    activations: list[float] = []
    key_events = [
        {"pitch": int(midi_pitch), "start": float(start), "end": float(end)}
        for start, end, midi_pitch, _velocity, _bends in events
        if 0 <= int(midi_pitch) <= 127
    ]
    detected_key, key_confidence = estimate_key(key_events)
    for start, end, midi_pitch, velocity, _bends in events:
        midi_pitch = int(midi_pitch)
        if not 0 <= midi_pitch <= 127:
            continue
        start_beats = max(0.0, float(start) * detected_tempo / 60)
        end_beats = max(start_beats + 0.25, float(end) * detected_tempo / 60)
        quantized_start, quantized_duration, tuplet = quantize_note(start_beats, end_beats)
        segments = _split_note_across_bars(quantized_start, quantized_duration, bar_beats)
        activation = _activation_for_note(model_output, midi_pitch, float(start), float(end))
        if activation is not None:
            activations.append(activation)
        velocity = int(round(float(velocity) * 127))
        dynamic = next((name for threshold, name in VELOCITY_DYNAMICS if velocity < threshold), "ff")
        pitched = spell_midi_pitch(midi_pitch, detected_key)
        source_span = max(0.0, float(end) - float(start))
        for segment_index, (measure, beat, duration) in enumerate(segments):
            if len(segments) == 1:
                ties: list[str] = []
            elif segment_index == 0:
                ties = ["start"]
            elif segment_index == len(segments) - 1:
                ties = ["stop"]
            else:
                ties = ["continue"]
            elapsed = beat + (measure - 1) * bar_beats - quantized_start
            segment_start = float(start) + (elapsed / quantized_duration) * source_span if quantized_duration > 0 else float(start)
            segment_end = float(start) + ((elapsed + duration) / quantized_duration) * source_span if quantized_duration > 0 else float(end)
            notes.append({
                "pitch": pitched,
                "measure": measure,
                "beat": beat,
                "duration": duration,
                "hand": "",
                "finger": "",
                "dynamic": dynamic,
                "velocity": velocity,
                "confidence": activation,
                "part": "P1",
                "voice": "1",
                # Leave the staff blank so hand assignment can split piano
                # notes by register instead of forcing every note onto staff 1.
                "staffNumber": "",
                "tuplet": tuplet,
                "ornament": None,
                "grace": False,
                "tie": bool(ties),
                "ties": ties,
                "articulations": [],
                "fermata": False,
                "pedal": None,
                "sourceStartSeconds": round(max(float(start), min(float(end), segment_start)), 5),
                "sourceEndSeconds": round(max(float(start), min(float(end), segment_end)), 5),
            })
    if not notes:
        raise ValueError("No usable musical notes were detected. Check that the file contains music rather than speech, noise, or silence.")

    # Two detected notes of the same pitch can snap to the same slot. Keep the
    # longer one so the score does not print two heads on top of each other.
    unique_notes: dict[tuple[int, float, str], dict[str, Any]] = {}
    for note in notes:
        key = (note["measure"], note["beat"], note["pitch"])
        if key not in unique_notes or note["duration"] > unique_notes[key]["duration"]:
            unique_notes[key] = note
    notes = list(unique_notes.values())

    # Infer articulations/pedal from acoustic properties for audio/video sources.
    notes = _infer_articulations_from_audio(notes, detected_tempo)

    if resolved_instrument == "Piano":
        hand_result = assign_hands(notes)
        hand_notes = apply_hand_assignments(notes, hand_result)
        fingering_result = recommend_fingering(hand_notes)
        final_notes = apply_fingering(hand_notes, fingering_result)
        for note in final_notes:
            note["staffNumber"] = "2" if note.get("hand") == "L" else "1"
    else:
        final_notes = apply_instrument_fingering(notes, resolved_instrument)
        for note in final_notes:
            note["hand"] = "R"
            note["staffNumber"] = "1"

    for note in final_notes:
        reasons: list[str] = []
        note_activation = note.get("confidence")
        if note_activation is not None and float(note_activation) < NOTE_REVIEW_THRESHOLD:
            reasons.append("Low activation")
        note["reviewReasons"] = reasons

    highest_note_measure = max(note["measure"] for note in notes)
    duration_measure_count = 1
    if duration_seconds > 0:
        duration_beats = duration_seconds * detected_tempo / 60
        duration_measure_count = max(1, int(math.ceil(duration_beats / bar_beats)))
    score = {
        "schemaVersion": 2,
        "title": title[:100] or source.stem[:100] or "Audio transcription",
        "composer": "",
        "instrument": resolved_instrument,
        "playbackSound": playback_sound_for(resolved_instrument),
        "instrumentDetection": detection,
        "tempo": detected_tempo,
        "meter": detected_meter,
        "tempoConfidence": tempo_confidence,
        "meterConfidence": meter_confidence,
        "key": detected_key,
        "keyConfidence": key_confidence,
        "keys": [{"measure": 1, "beat": 0, "key": detected_key}],
        "meters": [{"measure": 1, "beat": 0, "meter": detected_meter}],
        "tempos": [{"measure": 1, "beat": 0, "tempo": detected_tempo}],
        "parts": [{"id": "P1", "name": resolved_instrument}],
        "measureCount": max(highest_note_measure, duration_measure_count),
        "notes": final_notes,
        "reviewFlags": (
            [
                f"Auto-detect first guessed {auto_guess_name}, but no note fit the {auto_guess_name} range ({auto_guess_range}). "
                "The score was kept as Other with the full range. Pick the instrument if you know it."
            ] if auto_range_fallback else []
        ) + (
            ["Key estimate is uncertain; verify the key and enharmonic spelling."]
            if key_confidence < 0.25 else []
        ) + (
            ["Some note activations are low; review those notes before exporting."]
            if any(note.get("reviewReasons") for note in final_notes) else []
        ),
    }
    score_value = round(sum(activations) / len(activations), 4) if activations else None
    confidence = {
        "score": score_value,
        "word": activation_word(score_value),
        "kind": "model-activation",
        "calibrated": False,
        "reviewThreshold": NOTE_REVIEW_THRESHOLD,
        "description": "Average note activation. High, Medium, or Check this is a plain guide to how strongly the model heard the notes. It is not a calibrated probability that a note is correct.",
        "notesScored": len(activations),
    }
    return score, confidence


_cached_model: Any = None
_cached_model_path = ""


def _cached_basic_pitch_model(model_path: str, model_class: Any) -> Any:
    global _cached_model, _cached_model_path
    if _cached_model is None or _cached_model_path != model_path:
        _cached_model = model_class(model_path)
        _cached_model_path = model_path
    return _cached_model


def _upload_kind(allowed_extensions: set[str]) -> str:
    if allowed_extensions == ALLOWED_IMAGE:
        return "image"
    if allowed_extensions == ALLOWED_VIDEO:
        return "video"
    return "audio"


async def _save_upload(
    upload: UploadFile,
    allowed_extensions: set[str],
    settings: Settings | None = None,
    directory: Path | None = None,
) -> tuple[Path, tempfile.TemporaryDirectory[str] | None]:
    """Stream an upload to disk, enforcing the configured size limit.

    Returns the stored path plus an owned temporary directory when the caller
    did not provide one. Job handlers pass their own job directory so cleanup
    happens with the job.
    """
    settings = settings or get_settings()
    extension = Path(upload.filename or "").suffix.lower()
    kind = _upload_kind(allowed_extensions)
    if extension not in allowed_extensions:
        raise HTTPException(status_code=415, detail=f"Unsupported file type. Accepted: {', '.join(sorted(allowed_extensions))}.")
    temporary: tempfile.TemporaryDirectory[str] | None = None
    if directory is None:
        temporary = tempfile.TemporaryDirectory(prefix="sonora-upload-")
        directory = Path(temporary.name)
    path = directory / f"source{extension}"
    total = 0
    try:
        with path.open("wb") as target:
            while chunk := await upload.read(1024 * 1024):
                total += len(chunk)
                if total > settings.max_upload_bytes:
                    raise MediaValidationError(
                        f"That file is larger than {settings.max_upload_bytes // (1024 * 1024)} MB, "
                        "which is Sonora's upload limit. Try a smaller or shorter file."
                    )
                target.write(chunk)
    except MediaValidationError as error:
        if temporary is not None:
            temporary.cleanup()
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=413, detail=str(error)) from error
    except Exception:
        if temporary is not None:
            temporary.cleanup()
        raise
    if total == 0:
        if temporary is not None:
            temporary.cleanup()
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    try:
        check_upload_size(path, settings)
        check_content_signature(path, extension, kind)
        if kind == "image":
            if extension == ".pdf":
                check_pdf_limits(path, settings)
            else:
                check_image_dimensions(path, settings)
        elif kind == "audio":
            await run_in_threadpool(check_media_duration, path, settings, kind)
        elif kind == "video":
            await run_in_threadpool(check_video_streams, path, settings)
    except MediaValidationError as error:
        if temporary is not None:
            temporary.cleanup()
        path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=str(error)) from error
    return path, temporary


async def require_authenticated_user(
    authorization: str | None = Header(default=None),
) -> None:
    # Read the environment directly so tests that patch os.environ see the
    # current value without needing to reset the settings cache.
    if os.getenv("SONORA_REQUIRE_AUTH", "").casefold() not in {"1", "true", "yes"}:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in to use Sonora's analysis services.")
    async with httpx.AsyncClient(timeout=8) as client:
        try:
            response = await client.get(
                f"{SUPABASE_URL}/auth/v1/user",
                headers={"apikey": SUPABASE_PUBLIC_KEY, "Authorization": authorization},
            )
        except httpx.HTTPError as error:
            raise HTTPException(status_code=503, detail="Could not verify your Sonora account. Try again shortly.") from error
    if response.status_code != 200:
        raise HTTPException(status_code=401, detail="Your Sonora session expired. Sign in again.")


async def current_user_id(
    authorization: str | None = Header(default=None),
) -> str | None:
    """Return the signed-in user's id when authentication is required."""
    if os.getenv("SONORA_REQUIRE_AUTH", "").casefold() not in {"1", "true", "yes"} or not authorization:
        return None
    async with httpx.AsyncClient(timeout=8) as client:
        try:
            response = await client.get(
                f"{SUPABASE_URL}/auth/v1/user",
                headers={"apikey": SUPABASE_PUBLIC_KEY, "Authorization": authorization},
            )
        except httpx.HTTPError:
            return None
    if response.status_code != 200:
        return None
    try:
        return response.json().get("id")
    except ValueError:
        return None


async def limit_analysis_concurrency() -> AsyncIterator[None]:
    """Legacy in-request limiter kept for the synchronous endpoints.

    New work should go through the job API, which queues instead of rejecting.
    """
    try:
        await asyncio.wait_for(_analysis_semaphore.acquire(), timeout=0.1)
    except asyncio.TimeoutError as error:
        raise HTTPException(status_code=429, detail="Another score or recording is being analyzed. Please try again shortly.") from error
    try:
        yield
    finally:
        _analysis_semaphore.release()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    swept = 0
    if settings.job_temp_root:
        root = Path(settings.job_temp_root)
        root.mkdir(parents=True, exist_ok=True)
        # Remove orphaned job directories left behind by a previous crash.
        for child in root.iterdir():
            if child.is_dir():
                shutil.rmtree(child, ignore_errors=True)
                swept += 1
    queue = get_job_queue()
    await queue.start()
    try:
        yield
    finally:
        await queue.stop()
        global _cached_model, _cached_model_path
        _cached_model = None
        _cached_model_path = ""
        reset_job_queue()


app = FastAPI(title="Sonora Local Music AI", version="1.0.0", lifespan=lifespan)

# Mount static files - handle both desktop and server modes
class SafeStaticFiles(StaticFiles):
    """Static files that reject paths the filesystem cannot open safely."""

    async def get_response(self, path: str, scope: dict[str, Any]) -> Response:
        if "\x00" in str(path):
            return Response(status_code=404)
        return await super().get_response(path, scope)


static_dir = ROOT / "static"
if static_dir.exists():
    app.mount("/static", SafeStaticFiles(directory=static_dir), name="static")

@app.get("/")
async def landing_page() -> FileResponse:
    return FileResponse(ROOT / "landing.html", media_type="text/html")


@app.get("/studio")
async def studio_page() -> FileResponse:
    return FileResponse(ROOT / "index.html", media_type="text/html")


@app.get("/manifest.webmanifest")
async def app_manifest() -> FileResponse:
    return FileResponse(ROOT / "manifest.webmanifest", media_type="application/manifest+json")


@app.get("/sw.js")
async def service_worker() -> FileResponse:
    return FileResponse(ROOT / "sw.js", media_type="application/javascript", headers={"Service-Worker-Allowed": "/"})

# Desktop app download endpoint
@app.get("/desktop/download")
async def download_desktop(request: Request, platform: str | None = Query(default=None)) -> RedirectResponse:
    """Send the visitor directly to the matching installer in this repository's latest release."""
    requested_platform = (platform or "").casefold()
    if not requested_platform:
        user_agent = request.headers.get("user-agent", "").casefold()
        if "macintosh" in user_agent or "mac os" in user_agent:
            requested_platform = "macos"
        elif "linux" in user_agent:
            requested_platform = "linux"
        else:
            requested_platform = "windows"
    if requested_platform in {"win", "win32", "windows"}:
        asset = "Sonora-Setup.exe"
    elif requested_platform in {"mac", "macos", "darwin"}:
        asset = "Sonora-macOS.dmg"
    elif requested_platform in {"linux", "ubuntu"}:
        asset = "Sonora-Linux.AppImage"
    else:
        raise HTTPException(status_code=400, detail="Choose a supported installer platform: windows, macos, or linux.")
    return RedirectResponse(
        url=f"https://github.com/Samedh-Bhargava/Music-AI/releases/latest/download/{asset}",
        status_code=302,
    )


@app.get("/api/health")
async def health() -> dict[str, Any]:
    settings = get_settings()
    audiveris = shutil.which(os.getenv("AUDIVERIS_BIN", "audiveris")) is not None
    basic_pitch = importlib.util.find_spec("basic_pitch") is not None
    ffmpeg_ready = tool_available("ffmpeg")
    ffprobe_ready = tool_available("ffprobe")
    video_tools = ffmpeg_ready and ffprobe_ready
    return {
        "status": "ok",
        "models": {
            "score_ocr": {"available": audiveris, "engine": "Audiveris"},
            "audio_transcription": {"available": basic_pitch, "engine": "Spotify Basic Pitch"},
            "video_transcription": {"available": basic_pitch and video_tools, "engine": "FFmpeg + Spotify Basic Pitch"},
        },
        "mediaTools": {
            "ffmpeg": ffmpeg_ready,
            "ffprobe": ffprobe_ready,
            "ffprobePath": tool_executable("ffprobe") if ffprobe_ready else None,
            "ffmpegPath": tool_executable("ffmpeg") if ffmpeg_ready else None,
        },
        "search": {"musicbrainz": True, "internet_archive": True, "youtube_metadata": True},
        "youtube_download": {"enabled": settings.ytdlp_enabled},
        "authentication": {"required": os.getenv("SONORA_REQUIRE_AUTH", "").casefold() in {"1", "true", "yes"}},
        "limits": {
            "maxUploadBytes": settings.max_upload_bytes,
            "maxAudioSeconds": settings.max_audio_duration_seconds,
            "maxVideoSeconds": settings.max_video_duration_seconds,
            "maxPdfPages": settings.max_pdf_pages,
        },
        "jobs": {"concurrency": settings.analysis_concurrency, "queueLimit": settings.analysis_queue_limit},
    }


def _job_error(message: str, status_code: int = 422) -> HTTPException:
    return HTTPException(status_code=status_code, detail=message)


async def _run_score_job(handle: JobHandle, path: Path, title: str, filename: str | None = None) -> dict[str, Any]:
    settings = get_settings()
    handle.update("running", 10, "Reading the page and finding the notation.")
    score = await run_in_threadpool(recognize_score, path, title, settings, handle.workdir, handle.cancel_event)
    handle.update("running", 90, "Turning the recognition into an editable score.")
    return {
        "score": score,
        "confidence": {
            "score": None,
            "kind": "unavailable",
            "calibrated": False,
            "description": "Audiveris MusicXML export does not contain a calibrated per-note confidence score. Review the notation before relying on it.",
        },
        "source": {"kind": "sheet-image", "filename": filename or path.name},
    }


async def _run_audio_job(
    handle: JobHandle, path: Path, title: str, tempo: int | None, meter: str | None, instrument: str, filename: str | None = None
) -> dict[str, Any]:
    handle.update("running", 10, "Listening to the recording and finding notes.")
    score, confidence = await run_in_threadpool(transcribe_audio, path, title, tempo, meter, instrument)
    handle.update("running", 90, "Placing the notes on the score.")
    return {"score": score, "confidence": confidence, "chords": chord_timeline(score), "source": {"kind": "audio", "filename": filename or path.name}}


async def _run_video_job(
    handle: JobHandle, path: Path, title: str, tempo: int | None, meter: str | None, instrument: str, filename: str | None = None
) -> dict[str, Any]:
    settings = get_settings()
    handle.update("running", 10, "Extracting the audio from the video.")
    audio_path = await run_in_threadpool(extract_video_audio, path, settings, handle.workdir)
    handle.update("running", 35, "Listening to the recording and finding notes.")
    score, confidence = await run_in_threadpool(transcribe_audio, audio_path, title, tempo, meter, instrument)
    handle.update("running", 90, "Placing the notes on the score.")
    return {"score": score, "confidence": confidence, "chords": chord_timeline(score), "source": {"kind": "video", "filename": filename or path.name}}


@app.post("/api/jobs", dependencies=[Depends(require_authenticated_user)])
async def create_job(
    file: UploadFile = File(...),
    kind: str = Form(default="audio"),
    title: str = Form(default="", max_length=100),
    tempo: int | None = Form(default=None, ge=1),
    meter: str | None = Form(default=None, pattern=r"^\d+/\d+$"),
    instrument: str = Form(default="Piano", max_length=30),
    user_id: str | None = Depends(current_user_id),
) -> dict[str, Any]:
    """Queue an analysis job and return immediately with its id.

    The upload is streamed to the job's working directory now, while the
    request is open; the worker then processes the saved file. That also lets
    oversized or invalid files be rejected immediately with a friendly error.
    """
    settings = get_settings()
    queue = get_job_queue()
    if kind not in {"score", "audio", "video"}:
        raise _job_error("Choose a supported analysis type.")
    if kind in {"audio", "video"} and instrument not in ANALYSIS_INSTRUMENTS:
        raise _job_error("Choose a supported instrument.")
    allowed = {"score": ALLOWED_IMAGE, "audio": ALLOWED_AUDIO, "video": ALLOWED_VIDEO}[kind]
    filename = file.filename or "upload"
    if settings.job_temp_root:
        workdir_root = Path(settings.job_temp_root)
        workdir_root.mkdir(parents=True, exist_ok=True)
    else:
        workdir_root = None
    workdir = Path(tempfile.mkdtemp(prefix="sonora-job-", dir=str(workdir_root) if workdir_root else None))
    try:
        path, _owned = await _save_upload(file, allowed, settings, workdir)
    except Exception:
        shutil.rmtree(workdir, ignore_errors=True)
        raise
    fallback_title = title or Path(filename).stem

    async def handler(handle: JobHandle) -> dict[str, Any]:
        if kind == "score":
            return await _run_score_job(handle, path, fallback_title, filename)
        if kind == "audio":
            return await _run_audio_job(handle, path, fallback_title, tempo, meter, instrument, filename)
        return await _run_video_job(handle, path, fallback_title, tempo, meter, instrument, filename)

    try:
        job = await queue.submit(kind, handler, user_id=user_id, workdir=workdir)
    except QueueFullError as error:
        shutil.rmtree(workdir, ignore_errors=True)
        raise HTTPException(status_code=429, detail=str(error)) from error
    except Exception:
        shutil.rmtree(workdir, ignore_errors=True)
        raise
    # The job queue owns the directory from here on and removes it when the
    # job finishes, fails, is cancelled, or expires.
    return job.public()


def _job_access_allowed(job: Any, user_id: str | None) -> bool:
    """Check job ownership and fail closed when authentication is required."""
    if job is None:
        return False
    auth_required = os.getenv("SONORA_REQUIRE_AUTH", "").casefold() in {"1", "true", "yes"}
    if not auth_required:
        return True
    return bool(user_id) and job.user_id == user_id


@app.get("/api/jobs/{job_id}", dependencies=[Depends(require_authenticated_user)])
async def get_job(job_id: str, user_id: str | None = Depends(current_user_id)) -> dict[str, Any]:
    job = get_job_queue().get(job_id)
    if not _job_access_allowed(job, user_id):
        raise HTTPException(status_code=404, detail="That job was not found. It may have expired.")
    return job.public()


@app.post("/api/jobs/{job_id}/cancel", dependencies=[Depends(require_authenticated_user)])
async def cancel_job(job_id: str, user_id: str | None = Depends(current_user_id)) -> dict[str, Any]:
    queue = get_job_queue()
    job = queue.get(job_id)
    if not _job_access_allowed(job, user_id):
        raise HTTPException(status_code=404, detail="That job was not found. It may have expired.")
    job = queue.request_cancel(job_id)
    assert job is not None
    return job.public()


@app.post("/api/analyze/score", dependencies=[Depends(require_authenticated_user), Depends(limit_analysis_concurrency)])
async def analyze_score(
    file: UploadFile = File(...),
    tempo: int = Form(default=96, ge=1),
    meter: str = Form(default="4/4", pattern=r"^\d+/\d+$"),
    key: str = Form(default="C major", max_length=20),
    instrument: str = Form(default="Piano", max_length=30),
) -> dict[str, Any]:
    del tempo, meter, key, instrument
    settings = get_settings()
    path, temporary = await _save_upload(file, ALLOWED_IMAGE, settings)
    title = Path(file.filename or "Recognized score").stem
    try:
        score = await run_in_threadpool(recognize_score, path, title, settings)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    finally:
        if temporary is not None:
            temporary.cleanup()
    return {
        "score": score,
        "confidence": {
            "score": None,
            "kind": "unavailable",
            "calibrated": False,
            "description": "Audiveris MusicXML export does not contain a calibrated per-note confidence score. Review the notation before relying on it.",
        },
        "source": {"kind": "sheet-image", "filename": file.filename},
    }


@app.post("/api/analyze/audio", dependencies=[Depends(require_authenticated_user), Depends(limit_analysis_concurrency)])
async def analyze_audio(
    file: UploadFile = File(...),
    title: str = Form(default="", max_length=100),
    tempo: int | None = Form(default=None, ge=1),
    meter: str | None = Form(default=None, pattern=r"^\d+/\d+$"),
    instrument: str = Form(default="Piano", max_length=30),
) -> dict[str, Any]:
    if instrument not in ANALYSIS_INSTRUMENTS:
        raise HTTPException(status_code=422, detail="Choose a supported instrument.")
    settings = get_settings()
    path, temporary = await _save_upload(file, ALLOWED_AUDIO, settings)
    try:
        score, confidence = await run_in_threadpool(
            transcribe_audio, path, title or Path(file.filename or "").stem, tempo, meter, instrument
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    finally:
        if temporary is not None:
            temporary.cleanup()
    return {"score": score, "confidence": confidence, "source": {"kind": "audio", "filename": file.filename}}


@app.post("/api/analyze/video", dependencies=[Depends(require_authenticated_user), Depends(limit_analysis_concurrency)])
async def analyze_video(
    file: UploadFile = File(...),
    title: str = Form(default="", max_length=100),
    tempo: int | None = Form(default=None, ge=1),
    meter: str | None = Form(default=None, pattern=r"^\d+/\d+$"),
    instrument: str = Form(default="Piano", max_length=30),
) -> dict[str, Any]:
    if instrument not in ANALYSIS_INSTRUMENTS:
        raise HTTPException(status_code=422, detail="Choose a supported instrument.")
    settings = get_settings()
    path, temporary = await _save_upload(file, ALLOWED_VIDEO, settings)
    try:
        audio_path = await run_in_threadpool(extract_video_audio, path, settings)
        score, confidence = await run_in_threadpool(
            transcribe_audio, audio_path, title or Path(file.filename or "").stem, tempo, meter, instrument
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    finally:
        if temporary is not None:
            temporary.cleanup()
    return {"score": score, "confidence": confidence, "source": {"kind": "video", "filename": file.filename}}


def _lucene_phrase(value: str) -> str:
    escaped = re.sub(r'([+\-!(){}\[\]^"~*?:\\/])', r"\\\1", value.strip())
    return f'"{escaped}"'


async def _search_musicbrainz(query: str, limit: int) -> list[dict[str, Any]]:
    global _musicbrainz_last_request
    async with _musicbrainz_lock:
        wait = 1.05 - (time.monotonic() - _musicbrainz_last_request)
        if wait > 0:
            await asyncio.sleep(wait)
        _musicbrainz_last_request = time.monotonic()
    headers = {"User-Agent": "SonoraScoreStudio/1.0 (https://github.com/sonora-score-studio)"}
    async with httpx.AsyncClient(timeout=12, headers=headers) as client:
        response = await client.get(
            "https://musicbrainz.org/ws/2/recording/",
            params={"query": f"recording:{_lucene_phrase(query)}", "fmt": "json", "limit": limit},
        )
        response.raise_for_status()
    recordings = response.json().get("recordings", [])
    results = []
    for recording in recordings:
        artists = [artist.get("name", "") for artist in recording.get("artist-credit", []) if isinstance(artist, dict)]
        results.append({
            "source": "MusicBrainz",
            "kind": "recording",
            "title": recording.get("title", "Untitled recording"),
            "artist": ", ".join(artists),
            "year": (recording.get("first-release-date") or "")[:4],
            "url": f"https://musicbrainz.org/recording/{recording['id']}" if recording.get("id") else "https://musicbrainz.org/",
        })
    return results


async def _search_archive(query: str, limit: int) -> list[dict[str, Any]]:
    async with httpx.AsyncClient(timeout=12, headers={"User-Agent": "SonoraScoreStudio/1.0"}) as client:
        response = await client.get(
            "https://archive.org/advancedsearch.php",
            params={
                "q": f"title:{_lucene_phrase(query)} AND mediatype:(audio OR texts)",
                "fl[]": ["identifier", "title", "creator", "year", "mediatype"],
                "rows": limit,
                "page": 1,
                "output": "json",
            },
        )
        response.raise_for_status()
    documents = response.json().get("response", {}).get("docs", [])
    results = []
    for document in documents:
        identifier = document.get("identifier")
        if not identifier:
            continue
        creator = document.get("creator", "")
        if isinstance(creator, list):
            creator = ", ".join(str(item) for item in creator)
        results.append({
            "source": "Internet Archive",
            "kind": document.get("mediatype", "archive"),
            "title": document.get("title", "Untitled archive item"),
            "artist": creator,
            "year": str(document.get("year", ""))[:4],
            "url": f"https://archive.org/details/{identifier}",
        })
    return results


@app.get("/api/search", dependencies=[Depends(require_authenticated_user)])
async def search_scores(
    q: str = Query(min_length=2, max_length=120),
    limit: int = Query(default=5, ge=1, le=10),
) -> dict[str, Any]:
    tasks = {
        "MusicBrainz": _search_musicbrainz(q, limit),
        "Internet Archive": _search_archive(q, limit),
    }
    names = list(tasks)
    outcomes = await asyncio.gather(*tasks.values(), return_exceptions=True)
    results: list[dict[str, Any]] = []
    warnings: list[str] = []
    for name, result in zip(names, outcomes):
        if isinstance(result, Exception):
            warnings.append(f"{name} search failed: {str(result)[:240]}")
        else:
            results.extend(result)
    if not results and warnings:
        raise HTTPException(status_code=502, detail="; ".join(warnings))
    return {"query": q, "results": results, "warnings": warnings}


def _validated_youtube_video_id(url: str) -> tuple[str, str]:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or host not in {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com"}:
        raise ValueError("Enter an HTTPS YouTube video URL.")
    if host == "youtu.be":
        video_id = parsed.path.strip("/").split("/")[0]
    elif parsed.path.startswith("/embed/") or parsed.path.startswith("/shorts/"):
        video_id = parsed.path.split("/")[2] if len(parsed.path.split("/")) > 2 else ""
    else:
        from urllib.parse import parse_qs

        video_id = parse_qs(parsed.query).get("v", [""])[0]
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
        raise ValueError("The URL does not contain a valid YouTube video ID.")
    canonical = f"https://www.youtube.com/watch?v={video_id}"
    return video_id, canonical


@app.get("/api/youtube", dependencies=[Depends(require_authenticated_user)])
async def youtube_metadata(url: str = Query(min_length=8, max_length=2048)) -> dict[str, Any]:
    try:
        video_id, canonical = _validated_youtube_video_id(url)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
        try:
            response = await client.get("https://www.youtube.com/oembed", params={"url": canonical, "format": "json"})
            response.raise_for_status()
        except httpx.HTTPStatusError as error:
            raise HTTPException(status_code=404, detail="YouTube could not provide metadata for that video.") from error
        except httpx.HTTPError as error:
            raise HTTPException(status_code=502, detail=f"YouTube metadata request failed: {error}") from error
    metadata = response.json()
    return {
        "id": video_id,
        "title": metadata.get("title", "YouTube video"),
        "author": metadata.get("author_name", ""),
        "thumbnail": metadata.get("thumbnail_url", ""),
        "url": canonical,
        "embedUrl": f"https://www.youtube-nocookie.com/embed/{video_id}",
        "analysisNote": "Sonora can only process this link when you confirm that you own or are authorized to use the video.",
    }


def _download_authorized_youtube(url: str, directory: Path, video: bool, settings: Settings | None = None) -> tuple[Path, str]:
    settings = settings or get_settings()
    if not settings.ytdlp_enabled:
        raise RuntimeError(
            "YouTube downloading is turned off on this Sonora server. "
            "Upload the audio or video file instead, or ask the server operator to enable it."
        )
    yt_dlp = shutil.which("yt-dlp")
    if not yt_dlp:
        raise RuntimeError("YouTube processing requires yt-dlp. Rebuild the Docker image with the updated dependencies.")
    output = directory / ("source.%(ext)s" if video else "source_audio.%(ext)s")
    format_selector = (
        "bv*[vcodec*=avc1][height<=720]+ba[acodec*=mp4a]/b[ext=mp4]/bv*+ba/b"
        if video
        else "bestaudio[ext=m4a]/bestaudio/best"
    )
    command = [
        yt_dlp,
        "--no-playlist",
        "-f",
        format_selector,
        "--output",
        str(output),
        "--restrict-filenames",
        "--no-warnings",
        url,
    ]
    try:
        result = run_guarded(
            command,
            timeout=settings.ytdlp_timeout_seconds,
            cwd=directory,
            output_limit_bytes=settings.subprocess_output_limit_bytes,
            check=False,
        )
    except SubprocessTimeout as error:
        raise ValueError("YouTube download took too long. Try a shorter authorized video.") from error
    except SubprocessOutputTooLarge as error:
        raise ValueError("YouTube returned an unreadable response. Check that the link is available.") from error
    except RuntimeError as error:
        raise RuntimeError("YouTube processing requires yt-dlp and ffmpeg.") from error
    if result.returncode != 0:
        detail = "\n".join(part.strip() for part in (result.stderr, result.stdout) if part.strip())
        raise ValueError(tail_text(detail) or "YouTube rejected the download. Check that the link is available and you are authorized.")
    candidates = [
        path for path in directory.iterdir()
        if path.is_file() and path.suffix.lower() not in {".json", ".description", ".part", ".ytdl"}
    ]
    if not candidates:
        raise ValueError("YouTube did not provide a downloadable file.")
    downloaded = max(candidates, key=lambda path: path.stat().st_size)
    try:
        probe = run_guarded(
            [tool_executable("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(downloaded)],
            timeout=30,
            cwd=directory,
            output_limit_bytes=settings.subprocess_output_limit_bytes,
            check=False,
        )
    except (SubprocessTimeout, SubprocessOutputTooLarge, RuntimeError) as error:
        raise ValueError("YouTube media duration could not be determined.") from error
    duration = _float(probe.stdout.strip())
    if duration <= 0:
        raise ValueError("YouTube media duration could not be determined.")
    limit = settings.max_video_duration_seconds if video else settings.max_audio_duration_seconds
    if duration > limit:
        raise ValueError(
            f"That video is {duration / 60:.1f} minutes long. Sonora accepts recordings up to "
            f"{limit / 60:.0f} minutes. Choose a shorter authorized video."
        )
    return downloaded, probe.stdout.strip()


@app.post("/api/youtube/download", dependencies=[Depends(require_authenticated_user)])
async def download_youtube(
    background_tasks: BackgroundTasks,
    url: str = Form(min_length=8, max_length=2048),
    authorized: bool = Form(default=False),
):
    settings = get_settings()
    if not authorized:
        raise HTTPException(status_code=422, detail="Confirm that you own or are authorized to download this YouTube video.")
    if not settings.ytdlp_enabled:
        raise HTTPException(status_code=503, detail="YouTube downloading is turned off on this Sonora server. Upload the audio or video file instead.")
    try:
        _video_id, canonical = _validated_youtube_video_id(url)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    temporary = tempfile.TemporaryDirectory(prefix="sonora-youtube-download-")
    directory = Path(temporary.name)
    try:
        downloaded, _ = await run_in_threadpool(_download_authorized_youtube, canonical, directory, True, settings)
    except (ValueError, RuntimeError) as error:
        temporary.cleanup()
        raise HTTPException(status_code=422 if isinstance(error, ValueError) else 503, detail=str(error)) from error
    background_tasks.add_task(temporary.cleanup)
    return FileResponse(downloaded, media_type="video/mp4", filename=f"sonora-youtube-{downloaded.stem}.mp4")


@app.post("/api/youtube/transcribe", dependencies=[Depends(require_authenticated_user), Depends(limit_analysis_concurrency)])
async def transcribe_youtube(
    url: str = Form(min_length=8, max_length=2048),
    authorized: bool = Form(default=False),
    title: str = Form(default="", max_length=100),
    tempo: int | None = Form(default=None, ge=1),
    meter: str | None = Form(default=None, pattern=r"^\d+/\d+$"),
    instrument: str = Form(default="Piano", max_length=30),
) -> dict[str, Any]:
    settings = get_settings()
    if not authorized:
        raise HTTPException(status_code=422, detail="Confirm that you own or are authorized to analyze this YouTube video.")
    if not settings.ytdlp_enabled:
        raise HTTPException(status_code=503, detail="YouTube downloading is turned off on this Sonora server. Upload the audio or video file instead.")
    if instrument not in ANALYSIS_INSTRUMENTS:
        raise HTTPException(status_code=422, detail="Choose a supported instrument.")
    try:
        video_id, canonical = _validated_youtube_video_id(url)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    temporary = tempfile.TemporaryDirectory(prefix="sonora-youtube-transcribe-")
    directory = Path(temporary.name)
    try:
        downloaded, _ = await run_in_threadpool(_download_authorized_youtube, canonical, directory, False, settings)
        audio_path = directory / "audio.wav"
        result = await run_in_threadpool(
            run_guarded,
            [tool_executable("ffmpeg"), "-nostdin", "-v", "error", "-i", str(downloaded), "-vn", "-ac", "1", "-ar", "22050", "-c:a", "pcm_s16le", "-y", str(audio_path)],
            timeout=settings.ffmpeg_timeout_seconds,
            cwd=directory,
            output_limit_bytes=settings.subprocess_output_limit_bytes,
            check=False,
        )
        if result.returncode != 0 or not audio_path.is_file() or audio_path.stat().st_size == 0:
            raise ValueError("The authorized YouTube audio could not be extracted.")
        score, confidence = await run_in_threadpool(
            transcribe_audio,
            audio_path,
            title or f"YouTube {video_id}",
            tempo,
            meter,
            instrument,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    finally:
        temporary.cleanup()
    return {"score": score, "confidence": confidence, "source": {"kind": "youtube", "url": canonical}}


if not (ROOT / "index.html").is_file():
    raise RuntimeError(f"Sonora frontend was not found at {ROOT / 'index.html'}.")


LOCAL_HOSTS = {"127.0.0.1", "::1", "localhost"}


@app.get("/api/songs/search", dependencies=[Depends(require_authenticated_user)])
async def search_songs(
    q: str = Query(min_length=2, max_length=120),
    limit: int = Query(default=8, ge=1, le=20),
) -> dict[str, Any]:
    """Search Internet Archive for full-song recordings that can be played."""
    try:
        results = await search_archive_songs(q, limit)
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail=f"Song search failed: {str(error)[:200]}") from error
    return {"query": q, "results": results}


@app.get("/api/songs/tracks", dependencies=[Depends(require_authenticated_user)])
async def song_tracks(identifier: str = Query(min_length=1, max_length=120)) -> dict[str, Any]:
    """List playable audio tracks for an Internet Archive item."""
    try:
        return await archive_song_tracks(identifier)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail=f"Could not load that Internet Archive item: {str(error)[:200]}") from error


@app.post("/api/songs/analyze", dependencies=[Depends(require_authenticated_user)])
async def analyze_archive_song(
    identifier: str = Form(..., min_length=1, max_length=120),
    file: str = Form(..., min_length=1, max_length=240),
    title: str = Form(default="", max_length=100),
    artist: str = Form(default="", max_length=120),
    stream_url: str = Form(default="", max_length=2048),
    instrument: str = Form(default="Piano", max_length=30),
    tempo: int | None = Form(default=None, ge=1),
    meter: str | None = Form(default=None, pattern=r"^\d+/\d+$"),
    user_id: str | None = Depends(current_user_id),
) -> dict[str, Any]:
    """Queue a song analysis job for an Internet Archive audio track."""
    settings = get_settings()
    queue = get_job_queue()
    if instrument not in ANALYSIS_INSTRUMENTS:
        raise _job_error("Choose a supported instrument.")
    if not ARCHIVE_IDENTIFIER.match(identifier):
        raise _job_error("Choose a valid Internet Archive item.")
    if "/" in file or "\\" in file or file.startswith("."):
        raise _job_error("Choose a valid track from the Internet Archive item.")
    if Path(file).suffix.lower() not in ARCHIVE_AUDIO_EXTENSIONS:
        raise _job_error("That Internet Archive file is not a supported audio track.")
    if not stream_url.startswith("https://archive.org/download/"):
        stream_url = ""
    workdir_root = Path(settings.job_temp_root) if settings.job_temp_root else None
    if workdir_root:
        workdir_root.mkdir(parents=True, exist_ok=True)
    workdir = Path(tempfile.mkdtemp(prefix="sonora-song-", dir=str(workdir_root) if workdir_root else None))

    async def handler(handle: JobHandle) -> dict[str, Any]:
        handle.update("running", 8, "Downloading the song from Internet Archive.")
        path, resolved_title, audio_url = await download_archive_track(
            identifier,
            file,
            handle.workdir,
            settings,
            title=title,
            artist=artist,
            stream_url=stream_url,
        )
        handle.update("running", 25, "Listening to the full song and finding notes.")
        score, confidence = await run_in_threadpool(transcribe_audio, path, resolved_title, tempo, meter, instrument)
        handle.update("running", 92, "Building the chord chart.")
        return {
            "score": score,
            "confidence": confidence,
            "chords": chord_timeline(score),
            "source": {
                "kind": "song",
                "identifier": identifier,
                "filename": file,
                "title": resolved_title,
                "artist": artist,
                "audioUrl": audio_url,
                "sourceUrl": f"https://archive.org/details/{identifier}",
            },
        }

    try:
        job = await queue.submit("song", handler, user_id=user_id, workdir=workdir)
    except QueueFullError as error:
        shutil.rmtree(workdir, ignore_errors=True)
        raise HTTPException(status_code=429, detail=str(error)) from error
    except Exception:
        shutil.rmtree(workdir, ignore_errors=True)
        raise
    return job.public()


def ensure_safe_bind(host: str, settings: Settings) -> None:
    """Refuse to serve a publicly reachable interface without authentication.

    Binding to a loopback address is treated as local development, where
    authentication is optional. Any other interface is reachable by other
    machines, so the server refuses to start unless authentication is
    required or the operator explicitly opts out.
    """
    if host in LOCAL_HOSTS:
        return
    if settings.require_auth:
        return
    if settings.allow_insecure_public_bind:
        return
    raise RuntimeError(
        f"Sonora refuses to bind to {host!r} without authentication. "
        "Set SONORA_REQUIRE_AUTH=true before exposing the server, bind to 127.0.0.1 for local use, "
        "or set SONORA_ALLOW_INSECURE_PUBLIC_BIND=true to override this check deliberately."
    )


def run_server(argv: list[str] | None = None) -> None:
    """Start the HTTP server using CLI values, then HOST/PORT, then defaults.

    The desktop app always binds to loopback. Any public bind still passes
    through ``ensure_safe_bind``, so the Docker start command cannot expose an
    unauthenticated processing server by accident.
    """
    cli = parse_args(argv)
    host, port = resolve_bind(cli.host, cli.port)
    if cli.desktop:
        host = "127.0.0.1"
    ensure_safe_bind(host, get_settings())
    import uvicorn
    uvicorn.run(app, host=host, port=port, log_level="info")


if __name__ == "__main__":
    run_server(sys.argv[1:])
