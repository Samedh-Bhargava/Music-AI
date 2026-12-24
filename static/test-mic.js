"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  frequencyToMidiFloat,
  frequencyToNote,
  frequencyToMidi,
  pitchMatches,
  estimateFrequency,
  createMicTracker,
  expectedHoldMs,
  noteTimingScore,
  timingSummary
} = require("./mic");

const sine = (freq, sampleRate, length) => {
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) data[i] = 0.4 * Math.sin(2 * Math.PI * freq * i / sampleRate);
  return data;
};

test("microphone pitch is converted to MIDI and note names", () => {
  assert.equal(frequencyToMidi(440), 69);
  assert.ok(Math.abs(frequencyToMidiFloat(440) - 69) < 1e-9);
  assert.equal(frequencyToMidi(261.63), 60);
  const sharp = frequencyToNote(452);
  assert.equal(sharp.midi, 69);
  assert.ok(sharp.cents > 0 && sharp.cents < 50);
  assert.equal(sharp.pitch, "A4");
  assert.equal(frequencyToMidi(10), null);
  assert.equal(frequencyToMidi(0), null);
  assert.equal(pitchMatches(440, 69), true);
  assert.equal(pitchMatches(467, 69, 40), false);
});

test("autocorrelation detects sine frequencies and ignores silence", () => {
  const rate = 44100;
  const a4 = estimateFrequency(sine(440, rate, 2048), rate);
  assert.ok(Math.abs(a4 - 440) < 5, `expected about 440, got ${a4}`);
  const c4 = estimateFrequency(sine(261.63, rate, 2048), rate);
  assert.ok(Math.abs(c4 - 261.63) < 4, `expected about 261.63, got ${c4}`);
  const quiet = estimateFrequency(new Float32Array(2048), rate);
  assert.equal(quiet, 0);
  assert.equal(estimateFrequency([], rate), 0);
});

test("mic tracker turns stable frames into one attack and a timed release", () => {
  const tracker = createMicTracker({ minStableMs: 70, releaseMs: 140 });
  assert.deepEqual(tracker.feed(440, 0), []);
  assert.deepEqual(tracker.feed(440, 40), []);
  const attack = tracker.feed(440, 80);
  assert.equal(attack.length, 1);
  assert.equal(attack[0].type, "attack");
  assert.equal(attack[0].midi, 69);
  assert.deepEqual(tracker.feed(440, 160), [], "held note must not repeat");
  assert.deepEqual(tracker.feed(0, 200), []);
  const release = tracker.feed(0, 360);
  assert.equal(release.length, 1);
  assert.equal(release[0].type, "release");
  assert.equal(release[0].midi, 69);
  assert.ok(release[0].heldMs >= 190 && release[0].heldMs <= 210, "held time runs from first stable frame to first quiet frame");
  assert.equal(tracker.active, null);
});

test("mic tracker releases the old note when the pitch moves", () => {
  const tracker = createMicTracker({ minStableMs: 50, releaseMs: 100 });
  tracker.feed(440, 0);
  tracker.feed(440, 60);
  assert.equal(tracker.active.midi, 69);
  const change = tracker.feed(523.25, 300);
  assert.equal(change[0].type, "release");
  assert.equal(change[0].midi, 69);
  assert.ok(change[0].heldMs >= 290);
  const next = tracker.feed(523.25, 360);
  assert.ok(next.some(event => event.type === "attack" && event.midi === 72));
  assert.deepEqual(tracker.feed(523.25, 400), [], "new held note must not repeat");
});

test("mic timing scores sustain length and summarizes the grade", () => {
  assert.equal(noteTimingScore(600, 600), 100);
  assert.equal(noteTimingScore(1200, 600), 100);
  assert.equal(noteTimingScore(300, 600), 50);
  assert.equal(noteTimingScore(0, 600), 0);
  const empty = timingSummary([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.accuracy, null);
  const summary = timingSummary([
    { heldMs: 600, expectedMs: 600, score: 100 },
    { heldMs: 600, expectedMs: 600, score: 100 },
    { heldMs: 300, expectedMs: 600, score: 50 },
    { heldMs: 300, expectedMs: 600, score: 50 }
  ]);
  assert.equal(summary.count, 4);
  assert.equal(summary.accuracy, 75);
  assert.equal(summary.grade, "Great");
  const step = { midis: [60], pitches: ["C4"], notes: [{ pitch: "C4", duration: 2, hand: "R" }] };
  assert.equal(expectedHoldMs("Piano", step, 120), 1000);
  assert.equal(expectedHoldMs("Piano", step, 60), 2000);
});
