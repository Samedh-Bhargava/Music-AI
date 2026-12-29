"""Generate the synthetic starter suite (no external assets needed).

Audio is synthesized with a simple harmonic tone so every case is exactly
reproducible. Ground truth is written as MusicXML, which doubles as the
expected score for OMR/import scoring.

Run:  python -m eval.generate_cases
"""

from __future__ import annotations

import json
import math
import wave
from pathlib import Path

from .groundtruth import parse_musicxml_truth

CASES_DIR = Path(__file__).resolve().parent / "cases"
SAMPLE_RATE = 22050

STEP = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi_of(step: str, alter: int, octave: int) -> int:
    return (octave + 1) * 12 + STEP[step] + alter


def freq(midi: int) -> float:
    return 440.0 * (2 ** ((midi - 69) / 12))


def note_element(pitch: tuple[str, int, int], duration: int, voice: int = 1, staff: int | None = None,
                 chord: bool = False, tuplet: tuple[int, int] | None = None, ornament: str | None = None,
                 grace: bool = False) -> str:
    step, alter, octave = pitch
    alter_xml = f"<alter>{alter}</alter>" if alter else ""
    staff_xml = f"<staff>{staff}</staff>" if staff else ""
    chord_xml = "<chord/>" if chord else ""
    grace_xml = '<grace slash="yes"/>' if grace else ""
    tuplet_xml = ""
    if tuplet:
        actual, normal = tuplet
        tuplet_xml = (
            f"<time-modification><actual-notes>{actual}</actual-notes>"
            f"<normal-notes>{normal}</normal-notes></time-modification>"
        )
    ornament_xml = ""
    if ornament == "trill":
        ornament_xml = "<notations><ornaments><trill-mark/></ornaments></notations>"
    elif ornament:
        tag = {"mordent": "mordent", "turn": "turn"}.get(ornament, ornament)
        ornament_xml = f"<notations><ornaments><{tag}/></ornaments></notations>"
    return (
        f"<note>{grace_xml}{chord_xml}<pitch><step>{step}</step>{alter_xml}<octave>{octave}</octave></pitch>"
        f"<duration>{duration}</duration>{tuplet_xml}<voice>{voice}</voice>{staff_xml}{ornament_xml}</note>"
    )


def rest_element(duration: int, voice: int = 1) -> str:
    return f"<note><rest/><duration>{duration}</duration><voice>{voice}</voice></note>"


def measure_xml(number: int, body: str, attributes: str = "") -> str:
    return f'<measure number="{number}">{attributes}{body}</measure>'


def attributes_xml(divisions: int, fifths: int, beats: int, beat_type: int, mode: str = "major", staves: int | None = None) -> str:
    staves_xml = f"<staves>{staves}</staves>" if staves else ""
    return (
        f"<attributes><divisions>{divisions}</divisions>"
        f"<key><fifths>{fifths}</fifths><mode>{mode}</mode></key>"
        f"<time><beats>{beats}</beats><beat-type>{beat_type}</beat-type></time>{staves_xml}</attributes>"
    )


def score_xml(title: str, part_name: str, measures: list[str], part_id: str = "P1") -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<score-partwise version="3.1">'
        f"<work><work-title>{title}</work-title></work>"
        f'<part-list><score-part id="{part_id}"><part-name>{part_name}</part-name></score-part></part-list>'
        f'<part id="{part_id}">{"".join(measures)}</part>'
        "</score-partwise>"
    )


def synth_wav(path: Path, events: list[dict], sample_rate: int = SAMPLE_RATE) -> None:
    """Render time-based events {pitch, start, end} as a mono WAV with soft envelopes."""
    total = max((event["end"] for event in events), default=0.0) + 0.25
    frames = int(total * sample_rate)
    mix = [0.0] * frames
    for event in events:
        start = int(event["start"] * sample_rate)
        end = int(event["end"] * sample_rate)
        base = freq(int(event["pitch"]))
        for i in range(start, min(end, frames)):
            t = (i - start) / sample_rate
            envelope = min(1.0, t / 0.01) * min(1.0, max(0.0, (event["end"] - event["start"] - t) / 0.03))
            sample = (
                0.55 * math.sin(2 * math.pi * base * t)
                + 0.2 * math.sin(2 * math.pi * base * 2 * t)
                + 0.08 * math.sin(2 * math.pi * base * 3 * t)
            ) * envelope * 0.5
            mix[i] += sample
    peak = max((abs(value) for value in mix), default=1.0) or 1.0
    scale = 0.85 / peak if peak > 0.85 else 1.0
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(sample_rate)
        payload = bytearray()
        for value in mix:
            sample = int(max(-1.0, min(1.0, value * scale)) * 32767)
            payload += sample.to_bytes(2, "little", signed=True)
        out.writeframes(bytes(payload))


def beats_to_events(notes: list[dict], tempo: float, beats_per_bar: float) -> list[dict]:
    """Convert score notes (measure/beat/duration in quarter beats) to seconds."""
    seconds_per_beat = 60.0 / tempo
    return [
        {
            "pitch": note["pitch"],
            "start": ((note["measure"] - 1) * beats_per_bar + note["beat"]) * seconds_per_beat,
            "end": ((note["measure"] - 1) * beats_per_bar + note["beat"] + note["duration"]) * seconds_per_beat,
        }
        for note in notes
    ]


def build_cases() -> list[dict]:
    cases: list[dict] = []

    def register(name: str, kind: str, tempo: int, meter: str, beats_per_bar: float,
                 xml: str, events_from_truth: bool = True, categories: tuple[str, ...] = (),
                 instrument: str = "Piano", extra_audio_events: list[dict] | None = None) -> None:
        truth = parse_musicxml_truth(xml.encode("utf-8"))
        entry = {
            "name": name,
            "kind": kind,
            "input": f"{name}.wav" if kind == "audio" else f"{name}.musicxml",
            "ground_truth": f"{name}.musicxml",
            "tempo": tempo,
            "meter": meter,
            "beats_per_bar": beats_per_bar,
            "instrument": instrument,
            "categories": list(categories),
            "truth": truth,
        }
        if kind == "audio" and events_from_truth:
            audio_events = beats_to_events(truth["notes"], tempo, beats_per_bar)
            if extra_audio_events:
                audio_events = audio_events + list(extra_audio_events)
            synth_wav(CASES_DIR / entry["input"], audio_events)
        (CASES_DIR / entry["ground_truth"]).write_text(xml, encoding="utf-8")
        cases.append(entry)

    # --- Triplet-heavy bar: eighth-note triplets in 4/4 ---
    div = 480
    triplet_notes = "".join(
        note_element(("C", 0, 4 + (i // 3)), div // 3, tuplet=(3, 2)) if i % 3 else
        note_element(("C", 0, 4), div // 3, tuplet=(3, 2))
        for i in range(6)
    )
    xml = score_xml(
        "Triplet study",
        "Piano",
        [measure_xml(1, triplet_notes + note_element(("G", 0, 4), div * 2), attributes_xml(div, 0, 4, 4))],
    )
    register("triplets", "audio", 96, "4/4", 4.0, xml, categories=("tuplets", "rhythm"))

    # --- Fast scale: sixteenth-note run ---
    scale_pitches = [("C", 0, 4), ("D", 0, 4), ("E", 0, 4), ("F", 0, 4), ("G", 0, 4), ("A", 0, 4), ("B", 0, 4), ("C", 0, 5)]
    run = "".join(note_element(pitch, div // 4) for pitch in scale_pitches)
    run += "".join(note_element(pitch, div // 4) for pitch in reversed(scale_pitches))
    xml = score_xml(
        "Fast scale",
        "Piano",
        [measure_xml(1, run, attributes_xml(div, 0, 4, 4))],
    )
    register("fast-scale", "audio", 120, "4/4", 4.0, xml, categories=("fast-notes", "rhythm"))

    # --- 6/8 meter: compound beats ---
    six_eight = "".join(
        note_element(pitch, div // 2)
        for pitch in [("G", 0, 4), ("B", 0, 4), ("D", 0, 5), ("E", 0, 5), ("D", 0, 5), ("B", 0, 4)]
    )
    xml = score_xml(
        "Six eight study",
        "Piano",
        [measure_xml(1, six_eight, attributes_xml(div, 0, 6, 8))],
    )
    register("six-eight", "audio", 132, "6/8", 3.0, xml, categories=("meter", "rhythm"))

    # --- Pedaled chords: sustained chord tones overlapping the next harmony ---
    chords: list[str] = []
    chord_tones = [
        [("C", 0, 4), ("E", 0, 4), ("G", 0, 4)],
        [("A", 0, 3), ("C", 0, 4), ("E", 0, 4)],
        [("F", 0, 3), ("A", 0, 3), ("C", 0, 4)],
        [("G", 0, 3), ("B", 0, 3), ("D", 0, 4)],
    ]
    for tones in chord_tones:
        for index, pitch in enumerate(tones):
            chords.append(note_element(pitch, div * 2, chord=index > 0, staff=1))
    xml = score_xml(
        "Pedaled chords",
        "Piano",
        [measure_xml(1, "".join(chords), attributes_xml(div, -1, 4, 4, staves=2))],
    )
    register("pedaled-chords", "audio", 72, "4/4", 4.0, xml, categories=("polyphony", "pedal"))

    # --- Key change + accidentals (OMR/import case) ---
    measure1 = note_element(("F", 1, 4), div) + note_element(("A", 0, 4), div) + note_element(("C", 1, 5), div * 2)
    measure2_attrs = f"<attributes><key><fifths>-2</fifths><mode>major</mode></key></attributes>"
    measure2 = note_element(("B", -1, 4), div) + note_element(("E", -1, 4), div) + note_element(("G", 0, 4), div * 2)
    xml = score_xml(
        "Key change study",
        "Piano",
        [
            measure_xml(1, measure1, attributes_xml(div, 3, 4, 4)),
            measure_xml(2, measure2, measure2_attrs),
        ],
    )
    register("key-change", "musicxml", 96, "4/4", 4.0, xml, categories=("key", "accidentals"))

    # --- Ornaments: trill, mordent, grace notes ---
    orn = (
        note_element(("D", 0, 5), div, ornament="trill")
        + note_element(("C", 0, 5), div, ornament="mordent")
        + note_element(("B", 0, 4), div // 4, grace=True)
        + note_element(("A", 0, 4), div, grace=True)
        + note_element(("G", 0, 4), div)
    )
    xml = score_xml(
        "Ornament study",
        "Piano",
        [measure_xml(1, orn, attributes_xml(div, 2, 4, 4))],
    )
    register("ornaments", "musicxml", 84, "4/4", 4.0, xml, categories=("ornaments",))

    # --- Two-voice counterpoint on a piano grand staff (import case) ---
    m1_voice1 = note_element(("E", 0, 5), div) + note_element(("D", 0, 5), div) + note_element(("C", 0, 5), div * 2)
    m1_backup = f"<backup><duration>{div * 4}</duration></backup>"
    m1_voice2 = note_element(("C", 0, 4), div * 2, voice=2) + note_element(("B", 0, 3), div * 2, voice=2)
    xml = score_xml(
        "Two voice invention",
        "Piano",
        [measure_xml(1, m1_voice1 + m1_backup + m1_voice2, attributes_xml(div, 0, 4, 4, staves=2))],
    )
    register("two-voice", "musicxml", 100, "4/4", 4.0, xml, categories=("polyphony", "voices"))

    # --- 3/4 waltz pattern ---
    waltz = (
        note_element(("C", 0, 4), div)
        + note_element(("G", 0, 4), div)
        + note_element(("E", 0, 4), div)
    )
    xml = score_xml(
        "Waltz",
        "Piano",
        [measure_xml(1, waltz, attributes_xml(div, 0, 3, 4))],
    )
    register("waltz-three-quarter", "audio", 108, "3/4", 3.0, xml, categories=("meter", "rhythm"))

    # --- Instrument-tagged audio cases (ACC-3) ---
    # Every note sits inside the instrument's real sounding range so the
    # range filter can be scored without hiding a wrong note.
    flute_m1 = (
        note_element(("C", 0, 5), div)
        + note_element(("D", 0, 5), div)
        + note_element(("E", 0, 5), div)
        + note_element(("G", 0, 5), div)
    )
    flute_m2 = (
        note_element(("E", 0, 5), div)
        + note_element(("D", 0, 5), div)
        + note_element(("C", 0, 5), div * 2)
    )
    xml = score_xml(
        "Flute melody",
        "Flute",
        [measure_xml(1, flute_m1, attributes_xml(div, 0, 4, 4)), measure_xml(2, flute_m2)],
    )
    # The flute audio also holds one low G2 tone that is not in the score.
    # Basic Pitch hears it as a note; the flute range (C4 to C7) must drop it.
    register(
        "flute-melody", "audio", 96, "4/4", 4.0, xml, categories=("instrument", "range"),
        instrument="Flute", extra_audio_events=[{"pitch": 43, "start": 0.0, "end": 1.2}],
    )

    violin_m1 = (
        note_element(("G", 0, 4), div)
        + note_element(("D", 0, 5), div)
        + note_element(("B", 0, 4), div)
        + note_element(("G", 0, 4), div)
    )
    violin_m2 = (
        note_element(("A", 0, 4), div)
        + note_element(("E", 0, 5), div)
        + note_element(("C", 0, 5), div)
        + note_element(("A", 0, 4), div)
    )
    xml = score_xml(
        "Violin study",
        "Violin",
        [measure_xml(1, violin_m1, attributes_xml(div, 0, 4, 4)), measure_xml(2, violin_m2)],
    )
    register("violin-study", "audio", 104, "4/4", 4.0, xml, categories=("instrument", "range"), instrument="Violin")

    guitar_m1 = (
        note_element(("E", 0, 3), div)
        + note_element(("G", 0, 3), div)
        + note_element(("B", 0, 3), div)
        + note_element(("E", 0, 4), div)
    )
    guitar_m2 = (
        note_element(("G", 0, 4), div)
        + note_element(("B", 0, 4), div)
        + note_element(("E", 0, 4), div * 2)
    )
    xml = score_xml(
        "Guitar arpeggio",
        "Guitar",
        [measure_xml(1, guitar_m1, attributes_xml(div, 0, 4, 4)), measure_xml(2, guitar_m2)],
    )
    register("guitar-arpeggio", "audio", 88, "4/4", 4.0, xml, categories=("instrument", "range"), instrument="Guitar")

    return cases


# Public-domain melodies (Beethoven, 1808, and a traditional nursery rhyme)
# rendered as single-staff sheet pages. Bars hold (pitch tuple, quarter beats).
PUBLIC_DOMAIN_TUNES: dict[str, tuple[str, list[list[tuple[tuple[str, int, int], int]]]]] = {
    "ode-to-joy": (
        "Ode to Joy",
        [
            [(("E", 0, 4), 1), (("E", 0, 4), 1), (("F", 0, 4), 1), (("G", 0, 4), 1)],
            [(("G", 0, 4), 1), (("F", 0, 4), 1), (("E", 0, 4), 1), (("D", 0, 4), 1)],
            [(("C", 0, 4), 1), (("C", 0, 4), 1), (("D", 0, 4), 1), (("E", 0, 4), 1)],
            [(("E", 0, 4), 1), (("D", 0, 4), 1), (("D", 0, 4), 2)],
            [(("E", 0, 4), 1), (("E", 0, 4), 1), (("F", 0, 4), 1), (("G", 0, 4), 1)],
            [(("G", 0, 4), 1), (("F", 0, 4), 1), (("E", 0, 4), 1), (("D", 0, 4), 1)],
            [(("C", 0, 4), 1), (("C", 0, 4), 1), (("D", 0, 4), 1), (("E", 0, 4), 1)],
            [(("D", 0, 4), 1), (("C", 0, 4), 1), (("C", 0, 4), 2)],
        ],
    ),
    "twinkle-star": (
        "Twinkle, Twinkle, Little Star",
        [
            [(("C", 0, 4), 1), (("C", 0, 4), 1), (("G", 0, 4), 1), (("G", 0, 4), 1)],
            [(("A", 0, 4), 1), (("A", 0, 4), 1), (("G", 0, 4), 2)],
            [(("F", 0, 4), 1), (("F", 0, 4), 1), (("E", 0, 4), 1), (("E", 0, 4), 1)],
            [(("D", 0, 4), 1), (("D", 0, 4), 1), (("C", 0, 4), 2)],
            [(("G", 0, 4), 1), (("G", 0, 4), 1), (("F", 0, 4), 1), (("F", 0, 4), 1)],
            [(("E", 0, 4), 1), (("E", 0, 4), 1), (("D", 0, 4), 2)],
            [(("G", 0, 4), 1), (("G", 0, 4), 1), (("F", 0, 4), 1), (("F", 0, 4), 1)],
            [(("E", 0, 4), 1), (("E", 0, 4), 1), (("D", 0, 4), 2)],
        ],
    ),
}


def public_domain_sheet_entries() -> list[dict]:
    """Write public-domain tune MusicXML and return their score manifest entries."""
    entries: list[dict] = []
    for name, (title, bars) in PUBLIC_DOMAIN_TUNES.items():
        div = 480
        measures = []
        for index, bar in enumerate(bars, start=1):
            body = "".join(note_element(pitch, duration * div) for pitch, duration in bar)
            attributes = attributes_xml(div, 0, 4, 4) if index == 1 else ""
            measures.append(measure_xml(index, body, attributes))
        xml = score_xml(title, "Piano", measures)
        (CASES_DIR / f"{name}.musicxml").write_text(xml, encoding="utf-8")
        base = {
            "kind": "score",
            "ground_truth": f"{name}.musicxml",
            "tempo": 100,
            "meter": "4/4",
            "beats_per_bar": 4.0,
            "instrument": "Piano",
        }
        entries.append({**base, "name": name, "input": f"{name}.png", "categories": ["omr", "public-domain"]})
        entries.append({**base, "name": f"{name}-photo", "input": f"{name}-photo.png", "categories": ["omr", "photo", "public-domain"]})
        if name == "ode-to-joy":
            entries.append({**base, "name": f"{name}-dim", "input": f"{name}-dim.png", "categories": ["omr", "contrast", "public-domain"]})
            entries.append({**base, "name": f"{name}-lowres", "input": f"{name}-lowres.png", "categories": ["omr", "dpi", "public-domain"]})
    return entries


def main() -> None:
    CASES_DIR.mkdir(parents=True, exist_ok=True)
    cases = build_cases()
    manifest_path = CASES_DIR / "manifest.json"
    previous_scores: list[dict] = []
    if manifest_path.is_file():
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        previous_scores = [case for case in existing.get("cases", []) if case.get("kind") == "score"]
    sheet_entries = public_domain_sheet_entries()
    scores_by_name = {case["name"]: case for case in previous_scores}
    for entry in sheet_entries:
        scores_by_name[entry["name"]] = entry
    manifest = {
        "suite": "starter",
        "description": "Public-domain-safe synthetic cases generated by eval/generate_cases.py.",
        "cases": [
            {
                "name": case["name"],
                "kind": case["kind"],
                "input": case["input"],
                "ground_truth": case["ground_truth"],
                "tempo": case["tempo"],
                "meter": case["meter"],
                "beats_per_bar": case["beats_per_bar"],
                "instrument": case["instrument"],
                "categories": case["categories"],
            }
            for case in cases
        ]
        + list(scores_by_name.values()),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Wrote {len(cases)} cases to {CASES_DIR}")
    for case in cases:
        print(f"  {case['name']:<22} kind={case['kind']:<8} notes={len(case['truth']['notes'])}")


if __name__ == "__main__":
    main()
