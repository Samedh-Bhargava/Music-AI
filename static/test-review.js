const test = require("node:test");
const assert = require("node:assert/strict");
const Review = require("./review.js");

const RANGES = { Piano: [21, 108], Guitar: [40, 88], Violin: [55, 103], Flute: [60, 96], Other: [0, 127] };
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function midiOf(pitch) {
  const match = /^([A-G]#?)(-?\d)$/.exec(String(pitch || ""));
  if (!match) return null;
  return (Number(match[2]) + 1) * 12 + NAMES.indexOf(match[1]);
}

function context(project) {
  return {
    instrument: project.instrument,
    range: RANGES[project.instrument] || RANGES.Other,
    midiOf,
    meter: project.meter,
    barBeats: Review.beatsPerBar(project.meter)
  };
}

test("review threshold comes from the analysis payload, with 0.45 as fallback", () => {
  assert.equal(Review.DEFAULT_REVIEW_THRESHOLD, 0.45);
  assert.equal(Review.reviewThreshold(null), 0.45);
  assert.equal(Review.reviewThreshold({}), 0.45);
  assert.equal(Review.reviewThreshold({ reviewThreshold: 0.5 }), 0.5);
  assert.equal(Review.reviewThreshold({ reviewThreshold: 0 }), 0.45);
  assert.equal(Review.reviewThreshold({ reviewThreshold: 2 }), 0.45);
});

test("activation word turns an average activation into High, Medium, or Check this", () => {
  assert.equal(Review.activationWord(0.9), "High");
  assert.equal(Review.activationWord(0.75), "High");
  assert.equal(Review.activationWord(0.74), "Medium");
  assert.equal(Review.activationWord(0.5), "Medium");
  assert.equal(Review.activationWord(0.49), "Check this");
  assert.equal(Review.activationWord(0.1), "Check this");
  assert.equal(Review.activationWord(null), "");
  assert.equal(Review.activationWord(""), "");
  assert.equal(Review.activationWord("n/a"), "");
});

test("confidence help text uses plain words and does not claim calibration", () => {
  assert.match(Review.CONFIDENCE_HELP, /High, Medium, or Check this/);
  assert.match(Review.CONFIDENCE_HELP, /not a calibrated probability/);
  assert.doesNotMatch(Review.CONFIDENCE_HELP, /calibrated probability of correctness is/);
});

test("each flag carries one clear reason", () => {
  const project = { instrument: "Flute", meter: "4/4", analysis: { reviewThreshold: 0.45 } };
  const low = Review.noteReasons({ id: "a", pitch: "C5", measure: 1, beat: 0, duration: 1, confidence: 0.2 }, context(project));
  assert.deepEqual(low, ["Low activation"]);
  const outside = Review.noteReasons({ id: "b", pitch: "G2", measure: 1, beat: 1, duration: 1, confidence: 0.9 }, context(project));
  assert.deepEqual(outside, ["Outside the flute range (C4 to C7)"]);
  const pastBar = Review.noteReasons({ id: "c", pitch: "C5", measure: 1, beat: 3.5, duration: 1, confidence: 0.9 }, context(project));
  assert.deepEqual(pastBar, ["Extends past the bar line"]);
  const clean = Review.noteReasons({ id: "d", pitch: "E5", measure: 1, beat: 1, duration: 1, confidence: 0.9 }, context(project));
  assert.deepEqual(clean, []);
});

test("a note can carry more than one reason without repeats", () => {
  const project = { instrument: "Violin", meter: "4/4" };
  const reasons = Review.noteReasons(
    { id: "x", pitch: "C2", measure: 1, beat: 3.5, duration: 1, confidence: 0.3, reviewReasons: ["Low activation"] },
    context(project)
  );
  assert.deepEqual(reasons, ["Low activation", "Outside the violin range (G3 to G7)", "Extends past the bar line"]);
});

test("review threshold from the server decides which notes are flagged", () => {
  const project = {
    instrument: "Piano",
    meter: "4/4",
    analysis: { reviewThreshold: 0.5 },
    notes: [
      { id: "n1", pitch: "C4", part: "P1", voice: "1", measure: 1, beat: 0, duration: 1, confidence: 0.48 },
      { id: "n2", pitch: "D4", part: "P1", voice: "1", measure: 1, beat: 1, duration: 1, confidence: 0.52 }
    ]
  };
  const flagged = Review.flaggedNotes(project, context(project));
  assert.deepEqual(flagged.map(item => item.note.id), ["n1"]);
  assert.deepEqual(flagged[0].reasons, ["Low activation"]);
});

test("flagged notes cover low activation, out of range, exact duplicates, and overfull bars", () => {
  const project = {
    instrument: "Flute",
    meter: "4/4",
    analysis: { reviewThreshold: 0.45, score: 0.7 },
    notes: [
      { id: "clean-1", pitch: "C5", part: "P1", voice: "1", measure: 1, beat: 0, duration: 1, confidence: 0.9 },
      { id: "low-1", pitch: "D5", part: "P1", voice: "1", measure: 1, beat: 1, duration: 1, confidence: 0.3 },
      { id: "dup-1", pitch: "E5", part: "P1", voice: "1", measure: 1, beat: 2, duration: 1, confidence: 0.9 },
      { id: "dup-2", pitch: "E5", part: "P1", voice: "1", measure: 1, beat: 2, duration: 1, confidence: 0.9 },
      { id: "low-2", pitch: "G2", part: "P1", voice: "1", measure: 2, beat: 0, duration: 1, confidence: 0.9 },
      { id: "clean-2", pitch: "G5", part: "P1", voice: "1", measure: 2, beat: 3, duration: 2, confidence: 0.9 }
    ]
  };
  const flagged = Review.flaggedNotes(project, context(project));
  const byId = new Map(flagged.map(item => [item.note.id, item.reasons]));
  assert.equal(byId.has("clean-1"), false);
  assert.deepEqual(byId.get("low-1"), ["Low activation"]);
  assert.deepEqual(byId.get("dup-1"), ["Exact duplicate"]);
  assert.deepEqual(byId.get("dup-2"), ["Exact duplicate"]);
  assert.deepEqual(byId.get("low-2"), ["Outside the flute range (C4 to C7)"]);
  assert.deepEqual(byId.get("clean-2"), ["Extends past the bar line"]);
  assert.ok(flagged.every(item => item.reasons.length > 0));
});

test("each note is checked against its own part instrument and range", () => {
  const project = {
    instrument: "Piano",
    meter: "4/4",
    notes: [
      { id: "p1", pitch: "C2", part: "P1", voice: "1", measure: 1, beat: 0, duration: 1, confidence: 0.9 },
      { id: "p2", pitch: "C2", part: "P2", voice: "1", measure: 1, beat: 1, duration: 1, confidence: 0.9 },
      { id: "p3", pitch: "C4", part: "P2", voice: "1", measure: 1, beat: 2, duration: 1, confidence: 0.9 }
    ]
  };
  const instruments = { P1: "Piano", P2: "Flute" };
  const flagged = Review.flaggedNotes(project, {
    instrumentOf: note => instruments[note.part],
    rangeOf: note => RANGES[instruments[note.part]],
    midiOf,
    meter: project.meter,
    barBeats: 4
  });
  assert.deepEqual(flagged.map(item => item.note.id), ["p2"]);
  assert.deepEqual(flagged[0].reasons, ["Outside the flute range (C4 to C7)"]);
});

test("a guitar capo range uses the shifted range label", () => {
  const pitch = midi => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
  const reasons = Review.noteReasons(
    { id: "g", pitch: "F2", part: "P1", measure: 1, beat: 0, duration: 1, confidence: 0.9 },
    {
      instrumentOf: () => "Guitar",
      rangeOf: () => [42, 90],
      rangeLabelOf: (note, instrument, range) => `${pitch(range[0])} to ${pitch(range[1])}`,
      midiOf,
      meter: "4/4",
      barBeats: 4
    }
  );
  assert.deepEqual(reasons, ["Outside the guitar range (F#2 to F#6)"]);
});

test("review passes a note-list sorter so the Studio note table can render", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const starts = [...app.matchAll(/function reviewedNotes\(project\) \{([\s\S]*?)\n      \}/g)].map(match => match[1]);
  assert.equal(starts.length, 1);
  assert.match(starts[0], /sort: notes => \[\.\.\.notes\]\.sort/);
  assert.doesNotMatch(starts[0], /sort: sortedNotes/);
  const project = {
    instrument: "Guitar",
    meter: "4/4",
    notes: [
      { id: "b", pitch: "E6", part: "P1", voice: "1", measure: 2, beat: 0, duration: 1 },
      { id: "a", pitch: "E2", part: "P1", voice: "1", measure: 1, beat: 0, duration: 1 }
    ]
  };
  const flagged = Review.flaggedNotes(project, {
    sort: notes => [...notes].sort((a, b) => a.measure - b.measure),
    midiOf,
    meter: project.meter,
    barBeats: 4
  });
  assert.deepEqual(flagged, []);
});

test("same pitch in two voices is not an exact duplicate", () => {
  const notes = [
    { id: "v1", pitch: "C4", part: "P1", voice: "1", measure: 1, beat: 0, duration: 2 },
    { id: "v2", pitch: "C4", part: "P1", voice: "2", measure: 1, beat: 0, duration: 2 }
  ];
  assert.equal(Review.duplicateNoteIds(notes).size, 0);
});

test("beats per bar handles simple and compound meters", () => {
  assert.equal(Review.beatsPerBar("4/4"), 4);
  assert.equal(Review.beatsPerBar("3/4"), 3);
  assert.equal(Review.beatsPerBar("6/8"), 3);
  assert.equal(Review.beatsPerBar("2/2"), 4);
  assert.equal(Review.beatsPerBar("bad"), 4);
});
