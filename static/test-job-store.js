"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Store = require("./job-store.js");

test("a job record round-trips through encode and decode", () => {
  const raw = Store.encode({ id: "job-1", kind: "score", startedAt: 1700000000000, title: "ignored" });
  const record = Store.decode(raw);
  assert.deepEqual(record, { id: "job-1", kind: "score", startedAt: 1700000000000 });
});

test("bad or incomplete records are rejected instead of resumed", () => {
  assert.equal(Store.cleanRecord(null), null);
  assert.equal(Store.cleanRecord({}), null);
  assert.equal(Store.cleanRecord({ id: "   " }), null);
  assert.equal(Store.cleanRecord("job-1"), null);
  assert.equal(Store.decode("not json"), null);
  assert.equal(Store.decode(""), null);
  assert.equal(Store.encode({ id: "" }), "");
});

test("unknown kind falls back to audio and bad start time is kept as zero", () => {
  const record = Store.cleanRecord({ id: " job-2 ", kind: "video", startedAt: "nope" });
  assert.equal(record.id, "job-2");
  assert.equal(record.startedAt, 0);
  assert.equal(Store.cleanRecord({ id: "job-3", kind: "other" }).kind, "audio");
});

test("records older than a day are stale", () => {
  const now = 10 * 24 * 60 * 60 * 1000;
  assert.equal(Store.isStale({ id: "old", kind: "audio", startedAt: now - Store.MAX_AGE_MS - 1 }, now), true);
  assert.equal(Store.isStale({ id: "fresh", kind: "audio", startedAt: now - 1000 }, now), false);
  assert.equal(Store.isStale({ id: "no-time", kind: "audio", startedAt: 0 }, now), false);
  assert.equal(Store.isStale(null, now), true);
});

test("terminal stages include completed, failed, cancelled and not_found", () => {
  for (const stage of ["completed", "failed", "cancelled", "not_found"]) assert.equal(Store.isTerminal(stage), true, stage);
  for (const stage of ["queued", "running", "uploading", ""]) assert.equal(Store.isTerminal(stage), false, stage);
});

test("same record compares by job id", () => {
  assert.equal(Store.isSameRecord({ id: "a" }, { id: "a", kind: "score" }), true);
  assert.equal(Store.isSameRecord({ id: "a" }, { id: "b" }), false);
  assert.equal(Store.isSameRecord(null, { id: "a" }), false);
});

test("progress label promises a resume only while the job is active", () => {
  const queued = Store.progressLabel({ stage: "queued", message: "Waiting for a worker.", queuePosition: 2, etaSeconds: 40 });
  assert.match(queued, /Waiting in line, position 2\./);
  assert.match(queued, /About 40 seconds to go\./);
  assert.match(queued, /You can close this page\./);
  assert.match(queued, /unless the server restarts/);
  assert.doesNotMatch(queued, /—/);

  const running = Store.progressLabel({ stage: "running", message: "Reading the page.", percent: 40 });
  assert.match(running, /You can close this page\./);

  const uploading = Store.progressLabel({ stage: "uploading", message: "Uploading song.wav: 30%" });
  assert.equal(uploading, "Uploading song.wav: 30%");

  for (const stage of ["completed", "failed", "cancelled", "not_found"]) {
    const done = Store.progressLabel({ stage, message: "Finished." });
    assert.doesNotMatch(done, /You can close this page/, stage);
  }
});

test("resuming label appears only for an active resumed job", () => {
  const resumed = Store.progressLabel({ stage: "running", message: "Reading the page." }, { resuming: true });
  assert.match(resumed, /^Resuming your last analysis job\./);
  const finished = Store.progressLabel({ stage: "completed", message: "Finished." }, { resuming: true });
  assert.doesNotMatch(finished, /^Resuming/);
});

test("missing job text is the exact message the server returns", () => {
  assert.equal(Store.MISSING_TEXT, "That job was not found. It may have expired.");
  const server = fs.readFileSync(path.join(__dirname, "..", "server", "main.py"), "utf8");
  assert.ok(server.includes(`detail="${Store.MISSING_TEXT}"`), "server/main.py must keep the same missing-job message");
});

test("index.html loads the job store before app.js", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const helper = html.indexOf('<script src="/static/job-store.js" defer></script>');
  const app = html.indexOf('<script src="/static/app.js" defer></script>');
  assert.ok(helper > 0, "job-store.js script tag is missing");
  assert.ok(app > helper, "job-store.js must load before app.js");
});


test("countText uses the singular noun for one item and the plural otherwise", () => {
  assert.equal(Store.countText(1, "note"), "1 note");
  assert.equal(Store.countText(2, "note"), "2 notes");
  assert.equal(Store.countText(0, "measure"), "0 measures");
  assert.equal(Store.countText(1, "measure"), "1 measure");
});
