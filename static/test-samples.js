"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  SAMPLE_ROOTS,
  sampleUrl,
  hasSamples,
  nearestRoot,
  sampleFor,
  sampleUrlsFor,
  allSampleUrls,
  ringSeconds
} = require("./samples");

test("sample bank maps sounds to nearest roots and playback rates", () => {
  assert.equal(hasSamples("Piano"), true);
  assert.equal(hasSamples("Synth"), false);
  assert.equal(hasSamples("Organ"), false);
  assert.equal(sampleUrl("Piano", 60), "/static/samples/piano-60.wav");
  assert.equal(sampleUrl("Guitar", 40), "/static/samples/guitar-40.wav");
  assert.equal(nearestRoot("Piano", 62), 60);
  assert.equal(nearestRoot("Piano", 67), 72);
  assert.equal(nearestRoot("Violin", 76), 79);
  assert.equal(nearestRoot("Flute", 61), 60);
  const c4 = sampleFor("Piano", 60);
  assert.equal(c4.root, 60);
  assert.equal(c4.playbackRate, 1);
  assert.equal(c4.sustained, false);
  const c5FromC4 = sampleFor("Piano", 72);
  assert.equal(c5FromC4.root, 72);
  assert.equal(c5FromC4.playbackRate, 1);
  const cSharp4 = sampleFor("Piano", 61);
  assert.equal(cSharp4.root, 60);
  assert.ok(Math.abs(cSharp4.playbackRate - 2 ** (1 / 12)) < 0.001);
  const high = sampleFor("Piano", 108);
  assert.equal(high.root, 84);
  assert.ok(high.playbackRate <= 2 && high.playbackRate >= 0.5);
  assert.equal(sampleFor("Synth", 60), null);
  assert.equal(sampleFor("Piano", "bad"), null);
});

test("sustained and struck sounds ring for different lengths", () => {
  assert.equal(sampleFor("Violin", 62).sustained, true);
  assert.equal(sampleFor("Flute", 62).sustained, true);
  assert.equal(sampleFor("Guitar", 52).sustained, false);
  const violin = sampleFor("Violin", 67);
  assert.equal(ringSeconds(violin, 0.5), 0.55);
  const piano = sampleFor("Piano", 60);
  assert.equal(ringSeconds(piano, 0.5), 0.85);
  assert.ok(ringSeconds(piano, 10) <= piano.naturalSeconds);
  assert.ok(ringSeconds(piano, 0) >= 0.6);
});

test("sample list covers every root once and contains no duplicates", () => {
  const urls = allSampleUrls();
  const expected = Object.values(SAMPLE_ROOTS).reduce((sum, roots) => sum + roots.length, 0);
  assert.equal(urls.length, expected);
  assert.equal(new Set(urls).size, expected);
  assert.equal(sampleUrlsFor("Synth").length, 0);
  assert.ok(urls.includes("/static/samples/piano-84.wav"));
  assert.ok(urls.includes("/static/samples/violin-55.wav"));
});
