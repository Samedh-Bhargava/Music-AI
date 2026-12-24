"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  sanitizeRun,
  progressRecords,
  aggregateMeasures,
  weakMeasures,
  buildPracticePlan
} = require("./plan");

const project = (extra = {}) => ({
  id: "p1",
  measureCount: 6,
  notes: [
    { id: "n1", pitch: "C4", measure: 1, beat: 0, hand: "R", duration: 1 },
    { id: "n2", pitch: "D4", measure: 2, beat: 0, hand: "R", duration: 1 },
    { id: "n3", pitch: "E4", measure: 2, beat: 1, hand: "R", duration: 1 },
    { id: "n4", pitch: "F4", measure: 3, beat: 0, hand: "R", duration: 1 },
    { id: "n5", pitch: "G4", measure: 5, beat: 0, hand: "R", duration: 1 }
  ],
  ...extra
});

const run = (id, date, measures, extra = {}) => ({ id, date, projectId: "p1", kind: "coach", accuracy: 100, measures, ...extra });

test("measure breakdown from coach runs aggregates and flags weak measures", () => {
  const records = [run("r1", "2026-12-20T10:00:00.000Z", [
    { measure: 1, total: 2, clean: 2, skipped: 0, wrong: 0, accuracy: 100 },
    { measure: 2, total: 2, clean: 1, skipped: 0, wrong: 1, accuracy: 50 },
    { measure: 3, total: 2, clean: 1, skipped: 1, wrong: 0, accuracy: 50 },
    { measure: 4, total: 2, clean: 2, skipped: 0, wrong: 0, accuracy: 100 }
  ])];
  const measures = aggregateMeasures(records);
  assert.deepEqual(measures.map(item => item.measure), [1, 2, 3, 4]);
  assert.equal(measures[1].accuracy, 50);
  assert.equal(measures[2].skipped, 1);
  const weak = weakMeasures(measures);
  assert.deepEqual([...weak.map(item => item.measure)].sort((a, b) => a - b), [2, 3]);
  assert.match(weak[0].reason, /First-try accuracy|skipped|wrong/);
  const plan = buildPracticePlan(project(), records);
  assert.equal(plan.items.length, 1);
  assert.equal(plan.items[0].label, "Measures 2–3");
  assert.match(plan.summary, /Weakest is measure 3 \(50%\); practice measures 2–3 first/);
});

test("adaptive plan groups adjacent weak measures and starts with the weakest", () => {
  const history = [run("r1", "2026-12-20T10:00:00.000Z", [
    { measure: 2, total: 2, clean: 1, skipped: 0, wrong: 1, accuracy: 50 },
    { measure: 3, total: 2, clean: 1, skipped: 0, wrong: 0, accuracy: 50 },
    { measure: 5, total: 4, clean: 1, skipped: 1, wrong: 0, accuracy: 25 },
    { measure: 1, total: 2, clean: 2, skipped: 0, wrong: 0, accuracy: 100 }
  ])];
  const plan = buildPracticePlan(project(), history);
  assert.equal(plan.hasHistory, true);
  assert.deepEqual(plan.weakMeasures, [5, 2, 3]);
  assert.equal(plan.items.length, 2);
  assert.equal(plan.items[0].startMeasure, 5);
  assert.equal(plan.items[0].endMeasure, 5);
  assert.equal(plan.items[0].accuracy, 25);
  assert.equal(plan.items[0].notes, 1);
  assert.equal(plan.items[1].label, "Measures 2–3");
  assert.equal(plan.items[1].accuracy, 50);
  assert.equal(plan.items[1].notes, 3);
  assert.match(plan.items[1].reason, /Measure 2/);
  assert.match(plan.summary, /Start with measure 5 \(25%\)/);
});

test("adaptive plan falls back to the full score without results, and avoids out-of-range measures", () => {
  const empty = buildPracticePlan(project(), []);
  assert.equal(empty.hasHistory, false);
  assert.equal(empty.items.length, 1);
  assert.equal(empty.items[0].startMeasure, 1);
  assert.equal(empty.items[0].endMeasure, 6);
  assert.equal(empty.items[0].accuracy, null);
  assert.match(empty.summary, /No practice results yet/);
  const chordOnly = buildPracticePlan(project(), [{ id: "c1", date: "2026-12-20T10:00:00.000Z", projectId: "p1", kind: "chords", accuracy: 90 }]);
  assert.equal(chordOnly.hasHistory, false);
  const far = buildPracticePlan(project(), [run("r9", "2026-12-20T10:00:00.000Z", [{ measure: 9, total: 2, clean: 0, accuracy: 0 }])]);
  assert.equal(far.items[0].accuracy, null);
  assert.equal(far.weakMeasures.length, 0);
});

test("adaptive plan recommends the lowest scoring measure when no measures are weak", () => {
  const plan = buildPracticePlan(project(), [run("r1", "2026-12-20T10:00:00.000Z", [
    { measure: 1, total: 2, clean: 2, skipped: 0, wrong: 0, accuracy: 100 },
    { measure: 2, total: 5, clean: 4, skipped: 0, wrong: 0, accuracy: 80 }
  ])]);
  assert.equal(plan.hasHistory, true);
  assert.equal(plan.weakMeasures.length, 0);
  assert.equal(plan.items.length, 1);
  assert.equal(plan.items[0].startMeasure, 2);
  assert.equal(plan.items[0].accuracy, 80);
  assert.match(plan.items[0].reason, /No weak measures right now/);
});

test("progress records merge synced score runs with local history and drop duplicates", () => {
  const synced = run("synced1", "2026-12-19T09:00:00.000Z", [{ measure: 4, total: 2, clean: 0, skipped: 1, accuracy: 25 }]);
  const local = run("local1", "2026-12-21T09:00:00.000Z", [{ measure: 1, total: 2, clean: 2, skipped: 0, accuracy: 100 }]);
  const score = project({ practiceProgress: { updatedAt: local.date, runs: [synced, local] } });
  const records = progressRecords(score, [local, { id: "other", date: "2026-12-20T09:00:00.000Z", projectId: "p2", accuracy: 30, measures: [] }]);
  assert.deepEqual(records.map(item => item.id), ["local1", "synced1"]);
  const plan = buildPracticePlan(score, [local]);
  assert.deepEqual(plan.weakMeasures, [4]);
  assert.equal(plan.items[0].startMeasure, 4);
  assert.match(plan.items[0].reason, /skipped note/);
});

test("sanitizeRun rejects invalid runs and clamps stored fields", () => {
  assert.equal(sanitizeRun(null), null);
  assert.equal(sanitizeRun({ accuracy: "not a number" }), null);
  const clean = sanitizeRun({ id: 7, date: "2026-12-20", accuracy: 150.4, measures: [{ measure: 2.4, total: 2, clean: 5, skipped: -1, accuracy: 140 }, { measure: "x" }] });
  assert.equal(clean.id, "7");
  assert.equal(clean.accuracy, 100);
  assert.equal(clean.measures.length, 1);
  assert.equal(clean.measures[0].measure, 2);
  assert.equal(clean.measures[0].clean, 2);
  assert.equal(clean.measures[0].skipped, 0);
  assert.equal(clean.measures[0].accuracy, 100);
});
