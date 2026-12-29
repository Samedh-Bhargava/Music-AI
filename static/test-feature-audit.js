"use strict";

// Source-level regression checks for UI behaviour fixed during the
// end-to-end feature audit. The app has no DOM test runner, so these checks
// lock the wiring that the browser tests exercised.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("auto-detect tempo and meter is hidden on the score tab and shown for audio and video", () => {
  assert.match(html, /<label class="analysis-check setting-wide"><input id="analysis-auto-detect"/);
  assert.match(app, /function updateAnalysisKindUi\(\)/);
  assert.match(app, /autoLabel\.hidden = input\.value === "score"/);
  assert.match(app, /if \(auto && input\.value === "score"\) \{\s*auto\.checked = false;/);
  assert.match(app, /if \(input\.id === "analysis-kind"\) \{\s*updateAnalysisKindUi\(\);/);
  assert.match(app, /else \{\s*updateAnalysisKindUi\(\);\s*\}\s*openDialog\("analysis-dialog"\);/);
});

test("guide step counters say Step X of Y because one step can hold a chord", () => {
  assert.doesNotMatch(app, /Note \$\{index \+ 1\} of \$\{steps\.length\}/);
  assert.doesNotMatch(app, /Note \$\{focusIndex \+ 1\} of \$\{steps\.length\}/);
  assert.match(app, /Step \$\{index \+ 1\} of \$\{steps\.length\}/);
  assert.match(app, /Step \$\{focusIndex \+ 1\} of \$\{steps\.length\}/);
});

test("Practice section has a Pause and Resume control wired to playback state", () => {
  assert.match(app, /id="practice-pause"/);
  assert.match(app, /\$\$\("#play-pause, #practice-pause"\)/);
  assert.match(app, /const sectionSessionActive = Boolean\(\(state\.playing && state\.playback\?\.context !== "song"\) \|\| state\.playbackPaused\)/);
  assert.match(app, /practiceStatus\.textContent = state\.playbackPaused \? "Paused"/);
});

test("cloud Sync now and Sign out buttons are hidden while signed out", () => {
  assert.match(app, /for \(const name of \["cloud-sync", "cloud-sign-out"\]\)/);
  assert.match(app, /if \(button\) button\.hidden = !state\.cloud\.user;/);
});

test("opening Analyze keeps an expired job message and its Retry button", () => {
  const start = app.indexOf("function updateAnalysisKindUi()");
  const end = app.indexOf("function setAnalysisProgress(", start);
  const fn = app.slice(start, end);
  assert.ok(start > 0 && end > start);
  assert.doesNotMatch(fn, /analysis-error/);
  assert.match(app, /if \(input\.id === "analysis-kind"\) \{\s*updateAnalysisKindUi\(\);\s*hideAnalysisRetry\(\);/);
  assert.match(app, /if \(name !== "open-analysis"\) \{\s*\$\("#analysis-kind"\)\.value = name === "open-video-analysis" \? "video" : "audio";/);
});

test("analysis result toasts use singular and plural counts", () => {
  assert.doesNotMatch(app, /\$\{project\.notes\.length\} notes read across \$\{project\.measureCount\} measures\./);
  assert.doesNotMatch(app, /\$\{project\.notes\.length\} notes transcribed across/);
  assert.doesNotMatch(app, /\$\{project\.notes\.length\} notes detected across/);
  assert.match(app, /countText\(project\.notes\.length, "note"\)/);
  assert.match(app, /countText\(project\.measureCount, "measure"\)/);
});
