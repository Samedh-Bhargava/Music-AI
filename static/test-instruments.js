"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  midiFromPitch,
  pitchFromMidi,
  guitarOpenMidis,
  guitarNotePosition,
  rangeFor,
  parseChordShape,
  buildGuitarChordShape,
  violinNotePosition,
  violinLabel,
  fluteFingering,
  ANALYSIS_INSTRUMENTS,
  instrumentNoteInfo,
  annotateInstrumentNotes,
  guitarTabMeasures,
  tuningLabel,
  normalizeTuning,
  normalizeCapo
} = require("./instruments");

test("pitch conversion and guitar range follow tuning and capo", () => {
  assert.equal(midiFromPitch("C4"), 60);
  assert.equal(midiFromPitch("Eb3"), 51);
  assert.equal(pitchFromMidi(58), "A#3");
  assert.equal(midiFromPitch("bad"), null);
  assert.deepEqual(guitarOpenMidis("standard"), [40, 45, 50, 55, 59, 64]);
  assert.deepEqual(guitarOpenMidis("drop-d"), [38, 45, 50, 55, 59, 64]);
  assert.deepEqual(rangeFor("Guitar", { capo: 2 }), [42, 90]);
  assert.deepEqual(rangeFor("Violin"), [55, 103]);
  assert.equal(normalizeTuning("DROP-D"), "drop-d");
  assert.equal(normalizeTuning("unknown"), "standard");
  assert.equal(normalizeCapo(40), 12);
  assert.equal(normalizeCapo(-3), 0);
  assert.match(tuningLabel("open-g"), /Open G/);
});

test("guitar note positions pick playable strings and frets", () => {
  const c4 = guitarNotePosition(60);
  assert.equal(c4.string, 2);
  assert.equal(c4.fret, 1);
  const openLowE = guitarNotePosition(40);
  assert.equal(openLowE.string, 6);
  assert.equal(openLowE.fret, 0);
  const lowD = guitarNotePosition(38, { tuning: "drop-d" });
  assert.equal(lowD.string, 6);
  assert.equal(lowD.fret, 0);
  const capo = guitarNotePosition(60, { capo: 2 });
  assert.equal(capo.string, 3);
  assert.equal(capo.fret, 3);
  assert.equal(guitarNotePosition(30), null);
  assert.equal(guitarNotePosition(120), null);
});

test("guitar chord shapes contain chord tones, root bass, and capo transposition", () => {
  const c = buildGuitarChordShape("C");
  assert.deepEqual(c.frets, [-1, 3, 2, 0, 1, 0]);
  assert.equal(c.startFret, 1);
  assert.equal(c.found, true);
  for (const name of ["G", "D", "A", "E", "F", "Am", "Em", "Dm", "B7", "Cmaj7", "F#m", "Bb"]) {
    const shape = buildGuitarChordShape(name);
    const parsed = parseChordShape(name);
    assert.ok(shape, `${name} should build a shape`);
    assert.ok(parsed, `${name} should parse`);
    const open = guitarOpenMidis();
    const sounding = shape.frets
      .map((fret, index) => (fret < 0 ? null : { fret, pc: (open[index] + fret) % 12 }))
      .filter(Boolean);
    const pcs = new Set(sounding.map(item => item.pc));
    for (const pc of parsed.pcs) assert.ok(pcs.has(pc), `${name} must include pitch class ${pc}`);
    assert.equal(sounding[0].pc, parsed.rootPc, `${name} must put the root in the bass`);
    assert.ok(Math.max(...sounding.map(item => item.fret)) <= 12);
    assert.ok(shape.span <= 4);
  }
  const capoG = buildGuitarChordShape("G", { capo: 2 });
  assert.equal(capoG.found, true);
  assert.equal(capoG.capo, 2);
  const soundingCapo = capoG.frets
    .map((fret, index) => (fret < 0 ? null : (guitarOpenMidis("standard", 2)[index] + fret) % 12))
    .filter(value => value !== null);
  assert.equal(soundingCapo[0], 7);
  assert.ok(soundingCapo.includes(11) && soundingCapo.includes(2));

  const dropShape = buildGuitarChordShape("D", { tuning: "drop-d" });
  assert.equal(dropShape.found, true);
  assert.equal(dropShape.tuning, "drop-d");
  assert.equal(buildGuitarChordShape("banana"), null);
});

test("guitar TAB groups notes by beat and keeps events inside the measure", () => {
  const project = { meter: "4/4", measureCount: 2 };
  const notes = [
    { pitch: "C4", measure: 1, beat: 0, duration: 1 },
    { pitch: "E4", measure: 1, beat: 0, duration: 1 },
    { pitch: "G4", measure: 1, beat: 1.5, duration: 0.5 },
    { pitch: "D4", measure: 2, beat: 3, duration: 1 },
    { pitch: "D2", measure: 2, beat: 0, duration: 1 }
  ];
  const tab = guitarTabMeasures(project, notes);
  assert.equal(tab.measures.length, 2);
  assert.equal(tab.barBeats, 4);
  assert.equal(tab.measures[0].events.length, 2);
  assert.deepEqual(tab.measures[0].events[0].entries.map(entry => entry.pitch).sort(), ["C4", "E4"]);
  const [first, second] = tab.measures[0].events;
  assert.ok(first.left >= 8 && first.left < second.left && second.left <= 92);
  assert.ok(second.left - first.left >= 20, "beat events must not overlap");
  const c4 = tab.measures[0].events[0].entries.find(entry => entry.pitch === "C4");
  const e4 = tab.measures[0].events[0].entries.find(entry => entry.pitch === "E4");
  assert.deepEqual([c4.string, c4.fret], [2, 1]);
  assert.deepEqual([e4.string, e4.fret], [1, 0]);
  assert.equal(tab.measures[1].events[0].entries[0].pitch, "D2");
  assert.equal(tab.measures[1].events[0].entries[0].outOfRange, true);
  assert.equal(tab.measures[1].events[1].entries[0].outOfRange, false);
  const range = guitarTabMeasures(project, notes, { startMeasure: 2, endMeasure: 2, capo: 2 });
  assert.equal(range.measures.length, 1);
  assert.equal(range.capo, 2);
  assert.equal(range.measures[0].measure, 2);
  assert.equal(guitarTabMeasures({ meter: "3/4", measureCount: 1 }, []).barBeats, 3);
});

test("violin fingering shows string, finger, and position and keeps open strings", () => {
  const g3 = violinNotePosition(55);
  assert.deepEqual([g3.string, g3.finger, g3.position], ["G", 0, 1]);
  assert.match(violinLabel(g3), /G string · open · 1st position/);
  const b4 = violinNotePosition(71);
  assert.deepEqual([b4.string, b4.finger, b4.position], ["A", 1, 1]);
  const e5 = violinNotePosition(76);
  assert.equal(e5.string, "E");
  assert.equal(e5.finger, 0);
  assert.equal(violinNotePosition(50), null);
  assert.equal(violinNotePosition(104), null);
  const notes = annotateInstrumentNotes("Violin", [{ pitch: "G3", finger: 3 }, { pitch: "C2", finger: 2 }]);
  assert.equal(notes[0].finger, 0);
  assert.equal(notes[0].string, "G");
  assert.equal(notes[1].instrumentFingering, "Outside the violin range");
});

test("flute key charts cover the range and clear piano fingers", () => {
  const c4 = fluteFingering(60);
  assert.deepEqual(c4.keys, ["T", "L1", "L2", "L3", "R1", "R2", "R3", "C"]);
  assert.match(c4.label, /low C/);
  const d5 = fluteFingering(74);
  assert.ok(!d5.keys.includes("L1"));
  assert.ok(d5.keys.includes("T"));
  assert.equal(fluteFingering(59), null);
  assert.equal(fluteFingering(97), null);
  const notes = annotateInstrumentNotes("Flute", [{ pitch: "C4", finger: 4, string: "2", fret: 3 }]);
  assert.equal(notes[0].finger, "");
  assert.equal(notes[0].string, "");
  assert.equal(notes[0].fret, null);
  assert.ok(notes[0].fluteFingering.includes("C"));
  const info = instrumentNoteInfo("Flute", 60);
  assert.equal(info.label, "T L1 L2 L3 | R1 R2 R3 + low C");
  assert.equal(fluteFingering(74).label, "T L2 L3 | R1 R2 R3");
});

test("guitar note info labels string and fret and drops piano fingers", () => {
  const open = instrumentNoteInfo("Guitar", 40);
  assert.equal(open.label, "String 6 · fret 0");
  assert.equal(open.string, "6");
  assert.equal(open.fret, 0);
  assert.equal(open.finger, 0);
  const notes = annotateInstrumentNotes("Guitar", [
    { pitch: "C4", finger: 4, hand: "L" },
    { pitch: "D2", finger: 2 }
  ]);
  assert.equal(notes[0].string, "2");
  assert.equal(notes[0].fret, 1);
  assert.equal(notes[0].finger, 1);
  assert.equal(notes[1].instrumentFingering, "Outside the guitar range");
  assert.equal(notes[1].fret, null);
  const piano = [{ pitch: "C4", finger: 2, hand: "L" }];
  const copied = annotateInstrumentNotes("Piano", piano);
  assert.equal(copied[0].finger, 2);
  assert.notEqual(copied[0], piano[0]);
});

test("guitar top note E6 is played at fret 24", () => {
  const e6 = guitarNotePosition(88);
  assert.equal(e6.string, 1);
  assert.equal(e6.fret, 24);
  assert.equal(guitarNotePosition(88, { maxFret: 19 }), null);
  assert.equal(instrumentNoteInfo("Guitar", 88).label, "String 1 · fret 24");
  const notes = annotateInstrumentNotes("Guitar", [{ pitch: "E6" }]);
  assert.equal(notes[0].fret, 24);
  assert.equal(notes[0].instrumentFingering, "String 1 · fret 24");
});

test("flute high register fingerings use the overblown keys", () => {
  assert.deepEqual(fluteFingering(96).keys, ["L1", "L2", "L3", "G#", "R1"]);
  assert.equal(fluteFingering(96).label, "L1 L2 L3 | R1 + G#");
  assert.deepEqual(fluteFingering(91).keys, ["L1", "L2", "L3", "Eb"]);
  assert.deepEqual(fluteFingering(94).keys, ["T", "R1"]);
  assert.deepEqual(fluteFingering(95).keys, ["T", "L1", "L3"]);
  assert.deepEqual(fluteFingering(89).keys, ["T", "L1", "L3", "R1", "Eb"]);
  assert.deepEqual(fluteFingering(90).keys, ["T", "L1", "L3", "R3", "Eb"]);
  assert.deepEqual(fluteFingering(88).keys, ["T", "L1", "L2", "R1", "R2", "Eb"]);
  assert.deepEqual(fluteFingering(87).keys, ["T", "L1", "L2", "L3", "G#", "R1", "R2", "R3", "Eb"]);
});

test("analysis instruments include Other and leave Synth out of upload choices", () => {
  assert.deepEqual(ANALYSIS_INSTRUMENTS, ["Auto", "Piano", "Guitar", "Violin", "Flute", "Other"]);
  const fs = require("node:fs");
  const path = require("node:path");
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(app, /ANALYSIS_INSTRUMENTS\.filter\(name => name !== "Auto"\)/);
  assert.doesNotMatch(app, /id="song-instrument"><option value="Auto"[^\n]*PLAYBACK_SOUNDS\.map/);
  assert.match(app, /state\.songAnalyzeInstrument = SonoraInstruments\.ANALYSIS_INSTRUMENTS\.includes\(input\.value\)/);
  assert.match(html, /<b>Violin:<\/b> G3–G7\./);
  assert.doesNotMatch(html, /G3–E7/);
});
