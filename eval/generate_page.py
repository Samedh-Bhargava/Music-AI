"""Render a ground-truth MusicXML score to a sheet-music page image.

Produces a clean 300 dpi PNG (and optionally a skewed/darkened "camera
photo" variant) so the OMR path can be measured inside Docker, where
Audiveris is installed.

Several properties of the render are not cosmetic - they decide whether
Audiveris reads anything at all, and were established experimentally against
Audiveris 5.7.0:

* Music symbols come from the SMuFL / Bravura font bundled in
  `eval/fonts`, sized so a treble clef spans ~7 staff spaces and a notehead
  ~1.2 spaces. Oversized clefs get parsed as notation; undersized
  noteheads are never matched by the head classifier.
* Noteheads need a stem. Without one, the HEADS step finds nothing.
* A notehead whose centre sits exactly on a staff line is never detected,
  whatever the stem side, stem direction, or the gap cut into the line.
  Noteheads are therefore moved one diatonic step into the adjoining space
  before drawing (see `_render_pitch`), and `render_page` returns the pitch
  it actually drew so callers can score against the drawing.

Known limits of this renderer, which the OMR scores honestly reflect: a two
stave grand staff is not recognised (Audiveris finds no heads), and chords
of notes far outside one staff need ledger lines the renderer does not draw.
Material that sits comfortably in a single treble staff is recognised well.
"""

from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from .groundtruth import parse_musicxml_truth

STEP_ORDER = {"C": 0, "D": 1, "E": 2, "F": 3, "G": 4, "A": 5, "B": 6}
PITCH_STEPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

FONTS_DIR = Path(__file__).resolve().parent / "fonts"
BRAVURA = FONTS_DIR / "Bravura.otf"

# SMuFL codepoints for the symbols this renderer needs.
SMUFL_TREBLE_CLEF = chr(0xE050)
SMUFL_BLACK_NOTEHEAD = chr(0xE0A4)
SMUFL_HALF_NOTEHEAD = chr(0xE0A3)
SMUFL_FLAT = chr(0xE260)
SMUFL_SHARP = chr(0xE262)

STAFF_SPACING = 18
STAFF_LINE_WIDTH = 3

# Bravura renders a treble clef 7.06 staff spaces tall at font size 72, i.e.
# ~10.24 points of font size per staff space of ink. Scaling every glyph off
# this constant keeps the proportions Audiveris accepts.
BRAVURA_POINTS_PER_SPACE = 10.24

CLEF_SPACES = 7.0
NOTEHEAD_SPACES = 7.0  # draws a 1.22-space-wide notehead
ACCIDENTAL_SPACES = 6.4  # draws a ~2.6-space-tall sharp/flat

# E4 (MIDI 64) is the bottom line of a treble staff.
TREBLE_BOTTOM_MIDI = 64

# Horizontal spacing between the noteheads of a chord.
CHORD_NOTE_DX = 26


def _diatonic(midi: int) -> int:
    """Convert a MIDI number to a diatonic step index (C4 = 28)."""
    name = PITCH_STEPS[midi % 12]
    octave = midi // 12 - 1
    return octave * 7 + STEP_ORDER[name[0]]


def _text_font(size: int) -> ImageFont.ImageFont:
    """Prefer a real TTF so the clef/time signature render legibly."""
    candidates = ["arial.ttf", "DejaVuSans.ttf", "Arial.ttf", "LiberationSans-Regular.ttf"]
    search_dirs = [
        Path("C:/Windows/Fonts"),
        Path("/usr/share/fonts/truetype/dejavu"),
        Path("/usr/share/fonts/truetype/liberation"),
        Path("."),
    ]

    for name in candidates:
        for directory in search_dirs:
            path = directory / name
            if path.is_file():
                try:
                    return ImageFont.truetype(str(path), size)
                except OSError:
                    break
    return ImageFont.load_default()


def _music_font(spaces: float) -> ImageFont.ImageFont:
    """Load Bravura so a glyph's ink measures roughly `spaces` staff spaces."""
    size = max(8, int(round(BRAVURA_POINTS_PER_SPACE * spaces)))
    return ImageFont.truetype(str(BRAVURA), size)


def _render_pitch(midi: int) -> int:
    """Nudge a pitch that falls on a staff line into the next space.

    Audiveris never recovers a notehead centred on a staff line, so a note
    that would land on a line is moved one diatonic step. When both
    neighbours would fall outside the staff the pitch is kept as is rather
    than require a ledger line.
    """
    step = _diatonic(midi)
    reference = _diatonic(TREBLE_BOTTOM_MIDI)
    half_spaces = (step - reference) * 2
    if half_spaces % 4:
        return midi  # already in a space

    for direction in (1, -1):
        moved = midi + direction
        moved_step = _diatonic(moved)
        offset = (moved_step - reference) * 2
        if -4 <= offset <= 12:
            return moved
    return midi


def render_page(truth: dict, out_path: Path) -> dict[int, int]:
    """Draw a legible score page sized to its content from parsed ground truth.

    Returns a mapping of `id(note)` to the MIDI pitch actually drawn, which
    may differ from the note's own pitch when an on-line note was nudged into
    a space for Audiveris to see it.
    """
    measures: dict[int, list[dict]] = {}
    for note in truth["notes"]:
        measures.setdefault(int(note["measure"]), []).append(note)
    if not measures:
        raise ValueError("cannot render a page without notes")

    per_row = 3
    system_count = max(1, (len(measures) + per_row - 1) // per_row)
    margin_x, margin_y = 140, 200
    staff_w = 760
    staff_height = 4 * STAFF_SPACING
    system_gap = 260
    title_font = _text_font(72)
    small_font = _text_font(36)
    time_signature_font = _text_font(int(round(2.6 * STAFF_SPACING)))
    clef_font = _music_font(CLEF_SPACES)
    notehead_font = _music_font(NOTEHEAD_SPACES)
    accidental_font = _music_font(ACCIDENTAL_SPACES)

    width = 2 * margin_x + per_row * staff_w
    height = margin_y + 120 + system_count * system_gap + 120

    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)
    draw.text((margin_x, margin_y), truth.get("title") or "Untitled", fill="black", font=title_font)
    meta = f"Key: {truth.get('key') or '?'}   Time: {truth.get('meter') or '?'}"
    draw.text((margin_x, margin_y + 100), meta, fill="black", font=small_font)

    top_of_first_system = margin_y + 210
    rendered: dict[int, int] = {}
    for index, measure_number in enumerate(sorted(measures)):
        row = index // per_row
        col = index % per_row
        x0 = margin_x + col * staff_w
        y0 = top_of_first_system + row * system_gap
        notes = sorted(measures[measure_number], key=lambda n: (n["beat"], n["pitch"]))
        beats_in_bar = max((n["beat"] + n["duration"] for n in notes), default=4)
        bottom_line = y0 + 4 * STAFF_SPACING
        reference_step = _diatonic(TREBLE_BOTTOM_MIDI)

        note_start = x0 + 210
        note_right = staff_w - 60
        placements = []
        simultaneous: dict[float, int] = {}
        for note in notes:
            drawn_midi = _render_pitch(int(note["pitch"]))
            rendered[id(note)] = drawn_midi
            # Notes sharing a beat form a chord. Spread the chord members to
            # the right of the beat so their noteheads do not overlap.
            same_beat = simultaneous.get(note["beat"], 0)
            simultaneous[note["beat"]] = same_beat + 1
            fraction = (note["beat"] + note["duration"] / 2) / beats_in_bar
            x = int(note_start + fraction * (note_right - note_start)) + same_beat * CHORD_NOTE_DX
            step = _diatonic(drawn_midi)
            y = bottom_line - (step - reference_step) * (STAFF_SPACING / 2)
            placements.append((note, x, y))

        for line in range(5):
            staff_y = y0 + line * STAFF_SPACING
            draw.line([(x0, staff_y), (x0 + staff_w, staff_y)], fill="black", width=STAFF_LINE_WIDTH)
        draw.line(
            [(x0 + staff_w, y0), (x0 + staff_w, y0 + staff_height)],
            fill="black",
            width=STAFF_LINE_WIDTH,
        )
        # Clef and time signature at the start of the staff: Audiveris needs
        # them to establish vertical pitches and the beat structure. SMuFL's
        # treble-clef origin sits on the G4 line, two spaces above the bottom.
        g4_line = y0 + 2 * STAFF_SPACING
        draw.text(
            (x0 + 14, g4_line),
            SMUFL_TREBLE_CLEF,
            fill="black",
            font=clef_font,
            anchor="ls",
        )
        ts_x = x0 + 150
        beats, _, beat_type = str(truth.get("meter") or "4/4").partition("/")
        upper_y = y0 + 1 * STAFF_SPACING
        lower_y = y0 + 3 * STAFF_SPACING
        draw.text((ts_x, upper_y), beats, fill="black", font=time_signature_font, anchor="mm")
        draw.text((ts_x, lower_y), beat_type, fill="black", font=time_signature_font, anchor="mm")

        for note, x, y in placements:
            accidental = note.get("accidental") or ""
            if accidental in {"#", "b"}:
                glyph = SMUFL_FLAT if accidental == "b" else SMUFL_SHARP
                draw.text((x - 70, y + 18), glyph, fill="black", font=accidental_font, anchor="lm")
            glyph = SMUFL_BLACK_NOTEHEAD if note["duration"] < 2 else SMUFL_HALF_NOTEHEAD
            draw.text((x, y), glyph, fill="black", font=notehead_font, anchor="mm")
            # Stem: up on the right side of the notehead. A missing stem is
            # enough for Audiveris to report zero noteheads, so it is required.
            stem_x = x + int(STAFF_SPACING * 0.9)
            draw.line(
                [(stem_x, y), (stem_x, y - int(STAFF_SPACING * 3.5))],
                fill="black",
                width=STAFF_LINE_WIDTH,
            )
    image.save(out_path, dpi=(300, 300))
    return rendered


def degrade_photo(source: Path, out_path: Path, *, angle: float = 2.5, brightness: float = 0.82) -> Path:
    """Skew/darken a clean page to approximate a phone photo for stress tests."""
    image = Image.open(source).convert("RGB")
    rotated = image.rotate(angle, resample=Image.BILINEAR, expand=False, fillcolor=(235, 233, 228))
    darkened = rotated.point(lambda value: int(value * brightness))
    blurred = darkened.filter(ImageFilter.GaussianBlur(radius=0.8))
    blurred.save(out_path, dpi=(200, 200))
    return out_path


def main() -> None:
    cases_dir = Path(__file__).resolve().parent / "cases"
    manifest = json.loads((cases_dir / "manifest.json").read_text(encoding="utf-8"))
    rendered = []
    for case in manifest["cases"]:
        if case.get("kind") != "score":
            continue
        truth = parse_musicxml_truth((cases_dir / case["ground_truth"]).read_bytes())
        # Render to the exact path the manifest's `input` names, then degrade
        # it into the "-photo" variant that case lists.
        out = cases_dir / case["input"]
        if "-photo" in case["input"]:
            clean = cases_dir / case["input"].replace("-photo.png", ".png")
            render_page(truth, clean)
            degrade_photo(clean, out)
            rendered.append(out.name)
            print(f"rendered {clean.name} (+photo variant {out.name})")
        else:
            render_page(truth, out)
            rendered.append(out.name)
            print(f"rendered {out.name}")
    print(f"{len(rendered)} pages written")


if __name__ == "__main__":
    main()