"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  actionInfo,
  describeNote,
  describeStep,
  chordNameForMidis,
  analyzeTies,
  analyzeHandPositions,
  nextUp,
  orderNumbers,
  stripLabelPrefix
} = require("./guidance");

test("piano guidance names the key, finger, hand position, and middle C", () => {
  const right = describeNote("Piano", { pitch: "E4", hand: "R", finger: 3, duration: 1 });
  assert.equal(right.pitch, "E4");
  assert.equal(right.pitchLabel, "E4");
  assert.equal(right.target, "Key E4");
  assert.equal(right.fingerText, "Finger 3 (middle) of the right hand");
  assert.match(right.handText, /Right hand: thumb on C4 \(middle C\), little finger on G4/);
  const middleC = describeNote("Piano", { pitch: "C4", hand: "L", finger: 1, duration: 1 });
  assert.equal(middleC.target, "Key C4 (middle C)");
  assert.equal(middleC.fingerText, "Finger 1 (thumb) of the left hand");
  assert.match(middleC.handText, /Left hand: thumb on C4 \(middle C\)/);
  const inferred = describeNote("Piano", { pitch: "D4", hand: "R", duration: 1 }, { allNotes: [{ pitch: "C4", hand: "R" }, { pitch: "G4", hand: "R" }] });
  assert.equal(inferred.fingerText, "Finger 2 (index) of the right hand");
});

test("press and hold wording is unambiguous and follows length and marks", () => {
  const press = actionInfo({ duration: 1 });
  assert.equal(press.action, "press");
  assert.equal(press.label, "PRESS");
  assert.equal(press.text, "Press, then release after 1 beat.");
  const hold = actionInfo({ duration: 2 });
  assert.equal(hold.action, "hold");
  assert.equal(hold.label, "HOLD");
  assert.equal(hold.text, "Hold for 2 beats.");
  const tenuto = actionInfo({ duration: 1, articulations: ["tenuto"] });
  assert.equal(tenuto.action, "hold");
  assert.match(tenuto.text, /full value/);
  const tied = actionInfo({ duration: 1, ties: ["start"] });
  assert.equal(tied.action, "hold");
  assert.match(tied.text, /through the tie/);
  const staccato = actionInfo({ duration: 1, articulations: ["staccato"] });
  assert.equal(staccato.action, "press");
  assert.match(staccato.text, /short and detached/);
  assert.equal(actionInfo({ duration: 0.5 }).text, "Press, then release after half a beat.");
});

test("guitar guidance shows string, fret, capo, tuning, and left-hand finger", () => {
  const standard = describeNote("Guitar", { pitch: "C4", duration: 1 }, { tuning: "standard", capo: 0 });
  assert.match(standard.target, /String 2, fret 1 · sounds C4/);
  assert.match(standard.fingerText, /Finger 1 \(index\) of the left hand/);
  assert.match(standard.handText, /Standard · E A D G B E · no capo/);
  assert.equal(standard.short, "S2 f1");
  const capo = describeNote("Guitar", { pitch: "C4", duration: 2 }, { tuning: "drop-d", capo: 2 });
  assert.match(capo.target, /String 3, fret 3 with capo on fret 2/);
  assert.equal(capo.action, "hold");
  const open = describeNote("Guitar", { pitch: "E2", duration: 1 });
  assert.match(open.target, /Open string 6/);
  assert.match(open.fingerText, /No left-hand finger: pluck the open string/);
});

test("violin and flute guidance spell out fingers and keys", () => {
  const violin = describeNote("Violin", { pitch: "B4", duration: 1 });
  assert.match(violin.target, /A string, finger 1 \(index\)/);
  assert.equal(violin.fingerText, "Finger 1 (index) of the left hand");
  assert.match(violin.handText, /Left hand in 1st position/);
  const openViolin = describeNote("Violin", { pitch: "G3", duration: 1 });
  assert.match(openViolin.target, /G string, open string/);
  const flute = describeNote("Flute", { pitch: "D5", duration: 1 });
  assert.match(flute.target, /Flute keys: T L2 L3 \| R1 R2 R3/);
  assert.doesNotMatch(flute.fingerText, /left index/);
  assert.match(flute.fingerText, /left thumb, left middle finger, left ring finger/);
  assert.match(flute.fingerText, /right index finger/);
  assert.match(flute.handText, /both hands/);
  const lowC = describeNote("Flute", { pitch: "C4", duration: 1 });
  assert.match(lowC.fingerText, /right little finger on the low C key/);
});

test("chord step tells the player to press all notes together and hold when needed", () => {
  const step = describeStep("Piano", {
    midis: [60, 64, 67],
    pitches: ["C4", "E4", "G4"],
    notes: [
      { pitch: "C4", hand: "R", finger: 1, duration: 1 },
      { pitch: "E4", hand: "R", finger: 3, duration: 1 },
      { pitch: "G4", hand: "R", finger: 5, duration: 2 }
    ]
  });
  assert.equal(step.chord, true);
  assert.equal(step.title, "C4 + E4 + G4");
  assert.equal(step.actionLabel, "HOLD CHORD");
  assert.equal(step.action, "hold");
  assert.equal(step.actionText, "Press all 3 keys together. Then release C4 after 1 beat; release E4 after 1 beat; hold G4 for 2 beats.");
  assert.deepEqual(step.pitches, ["C4", "E4", "G4"]);
  const press = describeStep("Piano", { midis: [60, 64], pitches: ["C4", "E4"], notes: [{ pitch: "C4", duration: 1, hand: "R" }, { pitch: "E4", duration: 1, hand: "R" }] });
  assert.equal(press.actionLabel, "PRESS CHORD");
  assert.equal(press.actionText, "Press all 2 keys together, then release after 1 beat.");
});

test("next-up strip marks the current step and fades later steps in order", () => {
  const steps = ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"].map((pitch, index) => ({
    midis: [60 + [0, 2, 4, 5, 7, 9, 11, 12][index]],
    pitches: [pitch],
    notes: [{ pitch, duration: 1, hand: "R", finger: 1 }]
  }));
  const items = nextUp("Piano", steps, 2, { count: 5 });
  assert.equal(items.length, 5);
  assert.deepEqual(items.map(item => item.number), [3, 4, 5, 6, 7]);
  assert.equal(items[0].current, true);
  assert.equal(items[0].state, "current");
  assert.equal(items[0].label, "E4");
  assert.equal(items[0].hint, "RH f1");
  assert.ok(items[1].state === "future" && items[1].opacity < items[0].opacity);
  assert.ok(items[4].opacity < items[1].opacity);
  assert.ok(items.slice(1).every(item => item.current === false));
});

test("next-up uses each step's own part instrument when instruments mix", () => {
  const steps = [
    { midis: [60], pitches: ["C4"], notes: [{ id: "a", pitch: "C4", duration: 1, hand: "R", finger: 1, part: "P1" }] },
    { midis: [96], pitches: ["C7"], notes: [{ id: "b", pitch: "C7", duration: 1, hand: "R", part: "P2" }] }
  ];
  const kinds = { P1: "Piano", P2: "Flute" };
  const mixed = nextUp("Piano", steps, 0, { count: 2, instrumentForStep: step => kinds[step.notes[0].part] });
  assert.match(mixed[0].detail, /RH f1/);
  assert.match(mixed[1].detail, /L1 L2 L3 \| R1 \+ G#/);
  assert.doesNotMatch(mixed[1].detail, /RH f/);
  const single = nextUp("Piano", steps, 0, { count: 2 });
  assert.match(single[1].detail, /RH f\d/);
});

test("guidance passes the step instrument to the target diagram so mixed parts get the right chart", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /renderTargetDiagram\(project, info, \{ \.\.\.options, heldOver, tempo: tempoForHeld, kind \}\)/);
  const guide = fs.readFileSync(path.join(__dirname, "guidance.js"), "utf8");
  assert.match(guide, /options\.instrumentForStep/);
});

test("order numbers group chord tones and number notes in playing order", () => {
  const map = orderNumbers([
    { id: "c", pitch: "G4", measure: 1, beat: 0 },
    { id: "a", pitch: "C4", measure: 1, beat: 0 },
    { id: "b", pitch: "E4", measure: 1, beat: 0 },
    { id: "d", pitch: "D4", measure: 1, beat: 1 },
    { id: "e", pitch: "E4", measure: 2, beat: 0 }
  ]);
  assert.deepEqual(map, { c: 1, a: 1, b: 1, d: 2, e: 3 });
});

test("accidentals keep the written spelling, a spoken name, and never change enharmonic pitch", () => {
  const sharp = describeNote("Piano", { pitch: "C#5", hand: "R", finger: 2, duration: 1 }, { tempo: 120 });
  assert.equal(sharp.pitch, "C#5");
  assert.equal(sharp.pitchSymbol, "C♯5");
  assert.equal(sharp.spokenPitch, "C sharp 5");
  assert.equal(sharp.target, "Key C♯5 (C sharp 5)");
  assert.equal(sharp.fingerText, "Finger 2 (index) of the right hand");
  const flat = describeNote("Piano", { pitch: "Db5", hand: "R", finger: 2, duration: 1 });
  assert.match(flat.target, /D♭5 \(D flat 5\)/);
  assert.doesNotMatch(flat.target, /C#|C♯/);
  const step = describeStep("Piano", {
    midis: [73, 74],
    pitches: ["C#5", "D5"],
    notes: [
      { id: "s1", pitch: "C#5", hand: "R", finger: 2, duration: 1, measure: 1, beat: 0 },
      { id: "s2", pitch: "D5", hand: "R", finger: 3, duration: 1, measure: 1, beat: 1 }
    ]
  });
  assert.equal(step.title, "C♯5 + D5");
  assert.equal(step.items[0].target, "Key C♯5 (C sharp 5)");
  assert.equal(step.items[0].fingerText, "Finger 2 (index) of the right hand");
});

test("tempo turns beat lengths into seconds for presses, holds, and chords", () => {
  assert.equal(actionInfo({ duration: 1 }, "Piano", { tempo: 120 }).text, "Press, then release after 1 beat (0.5 s at 120 bpm).");
  assert.equal(actionInfo({ duration: 2 }, "Piano", { tempo: 60 }).text, "Hold for 2 beats (2.0 s at 60 bpm).");
  assert.equal(actionInfo({ duration: 1 }, "Piano", { tempo: 120 }).seconds, 0.5);
  const chord = describeStep("Piano", {
    midis: [60, 64, 67], pitches: ["C4", "E4", "G4"],
    notes: [
      { pitch: "C4", hand: "R", finger: 1, duration: 1 },
      { pitch: "E4", hand: "R", finger: 3, duration: 1 },
      { pitch: "G4", hand: "R", finger: 5, duration: 2 }
    ]
  }, { tempo: 60 });
  assert.match(chord.actionText, /release C4 after 1 beat \(1\.0 s at 60 bpm\)/);
  assert.match(chord.actionText, /hold G4 for 2 beats \(2\.0 s at 60 bpm\)/);
  assert.match(chord.items[2].durationText, /2 beats \(2\.0 s at 60 bpm\)/);
  assert.equal(describeNote("Piano", { pitch: "C4", duration: 1, hand: "R" }, { tempo: 120 }).actionText, "Press, then release after 1 beat (0.5 s at 120 bpm).");
});

test("ties describe one attack and the full hold, and a tie stop is never pressed again", () => {
  const notes = [
    { id: "t1", pitch: "A4", measure: 1, beat: 0, duration: 2, hand: "R", ties: ["start"] },
    { id: "t2", pitch: "A4", measure: 1, beat: 2, duration: 2, hand: "R", ties: ["stop"] }
  ];
  const ties = analyzeTies(notes);
  assert.equal(ties.t1.state, "start");
  assert.equal(ties.t1.toNext, true);
  assert.equal(ties.t1.holdBeats, 4);
  assert.equal(ties.t2.state, "stop");
  assert.equal(ties.t2.fromPrevious, true);
  const start = describeNote("Piano", notes[0], { tempo: 60, tie: ties.t1 });
  assert.equal(start.action, "hold");
  assert.equal(start.actionLabel, "HOLD");
  assert.equal(start.beats, 4);
  assert.match(start.actionText, /through the tie/);
  assert.match(start.actionText, /Hold 4 beats \(4\.0 s at 60 bpm\) in total/);
  const stop = describeNote("Piano", notes[1], { tempo: 60, tie: ties.t2 });
  assert.equal(stop.action, "hold");
  assert.equal(stop.actionLabel, "KEEP HELD");
  assert.match(stop.actionText, /Tied from the previous note/);
  assert.match(stop.actionText, /Do not press again/);
  assert.doesNotMatch(stop.actionText, /^Press/);
});

test("grace notes are short lead-ins that stay separate from chords and order groups", () => {
  const grace = actionInfo({ duration: 0.25, grace: true });
  assert.equal(grace.label, "GRACE");
  assert.equal(grace.action, "press");
  assert.match(grace.text, /Grace note/);
  assert.match(grace.text, /Do not hold it/);
  const notes = [
    { id: "g1", pitch: "B4", measure: 1, beat: 0, duration: 0.25, hand: "R", grace: true },
    { id: "m1", pitch: "C5", measure: 1, beat: 0, duration: 1, hand: "R" },
    { id: "m2", pitch: "E5", measure: 1, beat: 0, duration: 1, hand: "R" }
  ];
  const map = orderNumbers(notes);
  assert.equal(map.g1, 1);
  assert.equal(map.m1, 2);
  assert.equal(map.m2, 2);
  const step = describeStep("Piano", {
    midis: [71], pitches: ["B4"], measure: 1, beat: 0,
    notes: [{ pitch: "B4", hand: "R", finger: 2, duration: 0.25, grace: true }]
  });
  assert.equal(step.actionLabel, "GRACE");
  assert.equal(step.chord, false);
});

test("guitar, violin, and flute use instrument verbs and never piano key words", () => {
  const guitarShort = describeNote("Guitar", { pitch: "C4", duration: 1 }, { tempo: 120, tuning: "standard", capo: 0 });
  assert.equal(guitarShort.actionLabel, "PLUCK");
  assert.match(guitarShort.actionText, /^Pluck, then damp after 1 beat/);
  assert.doesNotMatch(guitarShort.actionText, /Press/);
  const guitarLong = describeNote("Guitar", { pitch: "C4", duration: 2 }, { tempo: 60 });
  assert.equal(guitarLong.actionLabel, "SUSTAIN");
  assert.match(guitarLong.actionText, /^Pluck and let the string ring/);
  const violin = describeNote("Violin", { pitch: "B4", duration: 1, bow: "up" }, { tempo: 120 });
  assert.equal(violin.actionLabel, "BOW");
  assert.match(violin.actionText, /Up-bow\./);
  assert.doesNotMatch(violin.actionText, /Press/);
  const violinUnknown = describeNote("Violin", { pitch: "B4", duration: 2 });
  assert.match(violinUnknown.actionText, /Bow direction not marked/);
  const flute = describeNote("Flute", { pitch: "D5", duration: 1 }, { tempo: 120 });
  assert.equal(flute.actionLabel, "TONGUE");
  assert.match(flute.actionText, /^Tongue, then release after 1 beat/);
  assert.match(flute.target, /second octave/);
  assert.match(flute.target, /no separate octave key/);
  const fluteLong = describeNote("Flute", { pitch: "C4", duration: 2 }, { tempo: 60 });
  assert.equal(fluteLong.actionLabel, "SUSTAIN");
  assert.match(fluteLong.target, /first octave/);
  for (const note of [guitarShort, guitarLong, violin, violinUnknown, flute, fluteLong]) {
    assert.doesNotMatch(note.actionText, /the key|piano/i);
    assert.doesNotMatch(note.fingerText, /thumb of the right hand/);
  }
});

test("piano hand position follows the passage and announces a move before a leap", () => {
  const notes = [
    { id: "a", pitch: "C4", measure: 1, beat: 0, duration: 1, hand: "R" },
    { id: "b", pitch: "D4", measure: 1, beat: 1, duration: 1, hand: "R" },
    { id: "c", pitch: "E4", measure: 1, beat: 2, duration: 1, hand: "R" },
    { id: "d", pitch: "G4", measure: 1, beat: 3, duration: 1, hand: "R" },
    { id: "e", pitch: "C5", measure: 2, beat: 0, duration: 2, hand: "R" }
  ];
  const steps = notes.map(note => ({ midis: [60 + [0, 2, 4, 7, 12][notes.indexOf(note)]], notes: [note], measure: note.measure, beat: note.beat, hand: "R" }));
  const positions = analyzeHandPositions(steps);
  assert.equal(positions[0].R.thumbMidi, 60);
  assert.equal(positions[3].R.thumbMidi, 60);
  assert.equal(positions[3].R.moveText, "");
  assert.equal(positions[3].R.fingers.find(entry => entry.midi === 67).finger, 5);
  assert.equal(positions[4].R.thumbMidi, 72);
  assert.match(positions[4].R.moveText, /Move the right hand up one octave before this note/);
  assert.match(positions[4].R.moveText, /thumb from C4 \(middle C\) to C5/);
  const info = describeStep("Piano", steps[4], { allNotes: notes, handPositions: positions, stepIndex: 4 });
  assert.equal(info.items[0].fingerText, "Finger 1 (thumb) of the right hand");
  assert.match(info.items[0].handText, /Right hand: thumb on C5, little finger on G5/);
  assert.match(info.items[0].moveText, /Move the right hand up one octave/);
  const items = nextUp("Piano", steps, 2, { allNotes: notes, handPositions: positions, tempo: 120, count: 3 });
  assert.match(items[2].detail, /2 beats \(1\.0 s at 120 bpm\)/);
  assert.match(items[2].moveText, /Move the right hand up one octave/);
});

test("chords are named and every chord key shows its own finger and hold length", () => {
  assert.equal(chordNameForMidis([60, 64, 67]), "C major");
  assert.equal(chordNameForMidis([57, 60, 64]), "A minor");
  assert.equal(chordNameForMidis([67, 71, 74, 77]), "G dominant 7th");
  const steps = [{
    midis: [60, 64, 67], pitches: ["C4", "E4", "G4"], measure: 1, beat: 0, hand: "R",
    notes: [
      { id: "c1", pitch: "C4", hand: "R", duration: 1 },
      { id: "c2", pitch: "E4", hand: "R", duration: 1 },
      { id: "c3", pitch: "G4", hand: "R", duration: 2 }
    ]
  }];
  const handPositions = analyzeHandPositions(steps);
  const info = describeStep("Piano", steps[0], { allNotes: steps[0].notes, handPositions, stepIndex: 0, tempo: 60 });
  assert.equal(info.chord, true);
  assert.equal(info.chordName, "C major");
  assert.equal(info.action, "hold");
  assert.deepEqual(info.items.map(item => item.fingerText), [
    "Finger 1 (thumb) of the right hand",
    "Finger 3 (middle) of the right hand",
    "Finger 5 (little) of the right hand"
  ]);
  assert.deepEqual(info.items.map(item => item.target), ["Key C4 (middle C)", "Key E4", "Key G4"]);
  assert.deepEqual(info.items.map(item => item.handText.startsWith("Right hand:")), [true, true, true]);
});

test("flute chords are given as an ordered arpeggio, not a simultaneous chord", () => {
  const step = {
    midis: [60, 64, 65, 69], pitches: ["C4", "E4", "F4", "A4"], duration: 1, hand: "R",
    notes: [
      { pitch: "C4", duration: 1, hand: "R" },
      { pitch: "E4", duration: 1, hand: "R" },
      { pitch: "F4", duration: 1, hand: "R" },
      { pitch: "A4", duration: 1, hand: "R" }
    ]
  };
  const info = describeStep("Flute", step, { tempo: 60 });
  assert.equal(info.actionLabel, "ONE AT A TIME");
  assert.equal(info.chordName, "F major 7th (C in the bass)");
  assert.match(info.actionText, /Flute plays one note at a time/);
  assert.match(info.actionText, /C4, E4, F4, A4/);
  assert.match(info.actionText, /Each lasts 1 beat \(1\.0 s at 60 bpm\)/);
  assert.equal(info.items[1].target.startsWith("Flute keys:"), true);
  assert.equal(info.items[1].fingerText.startsWith("Cover these keys:"), false);
  assert.match(info.items[1].fingerText, /left thumb, left index finger/);
  assert.equal(describeNote("Flute", { pitch: "D5", duration: 1 }).fingerText.startsWith("Cover these keys:"), false);
});

test("guitar guidance uses an explicit string and fret when a chord shape supplies one", () => {
  const open = describeNote("Guitar", { pitch: "D3", string: 4, fret: 0, duration: 1 }, { tempo: 100 });
  assert.match(open.target, /Open string 4/);
  assert.match(open.fingerText, /pluck the open string/);
  const fretted = describeNote("Guitar", { pitch: "F4", string: 1, fret: 1, finger: 1, duration: 1 }, { tempo: 100 });
  assert.match(fretted.target, /String 1, fret 1/);
  assert.match(fretted.fingerText, /Finger 1 \(index\) of the left hand/);
});

test("violin chords that share a string are arpeggiated with per-note string and finger", () => {
  const step = {
    midis: [62, 67, 71], pitches: ["D4", "G4", "B4"], duration: 1, hand: "R",
    notes: [
      { pitch: "D4", duration: 1, hand: "R" },
      { pitch: "G4", duration: 1, hand: "R" },
      { pitch: "B4", duration: 1, hand: "R" }
    ]
  };
  const info = describeStep("Violin", step, { tempo: 60 });
  assert.equal(info.actionLabel, "ARPEGGIATE");
  assert.match(info.actionText, /one after another \(arpeggiated\)/);
  assert.match(info.actionText, /D4, G4, B4/);
  assert.deepEqual(info.items.map(item => item.placement.string), ["D", "D", "A"]);
  assert.deepEqual(info.items.map(item => item.short), ["D open", "D f3", "A f1"]);
});


test("stripLabelPrefix removes a duplicated row label from guidance text", () => {
  assert.equal(stripLabelPrefix("Flute keys: T L1 L2 L3 | R1 R2 R3", "Flute keys"), "T L1 L2 L3 | R1 R2 R3");
  assert.equal(stripLabelPrefix("left thumb, left index finger", "Keys to cover"), "left thumb, left index finger");
  assert.equal(stripLabelPrefix("Finger 1 (thumb) of the right hand", "Finger"), "Finger 1 (thumb) of the right hand");
});
