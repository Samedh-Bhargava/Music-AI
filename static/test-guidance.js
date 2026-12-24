"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  actionInfo,
  describeNote,
  describeStep,
  nextUp,
  orderNumbers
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
  assert.match(tied.text, /into the next note/);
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
  assert.match(step.actionText, /Press all 3 notes together and hold for 2 beats\./);
  assert.deepEqual(step.pitches, ["C4", "E4", "G4"]);
  const press = describeStep("Piano", { midis: [60, 64], pitches: ["C4", "E4"], notes: [{ pitch: "C4", duration: 1, hand: "R" }, { pitch: "E4", duration: 1, hand: "R" }] });
  assert.equal(press.actionLabel, "PRESS CHORD");
  assert.match(press.actionText, /Press all 2 notes together/);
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
