"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  midiFromPitch,
  pitchFromMidi,
  parseChord,
  chordBankFromScore,
  buildChordQuestions,
  checkChordAnswer,
  meterBeats,
  effectiveTempo,
  SONG_SPEEDS,
  normalizeSpeed,
  songLoopTimes,
  loopAudioTime,
  buildLoopPlan,
  loopPositionAt,
  groupCoachSteps,
  createCoachSession,
  coachCurrentStep,
  coachRemaining,
  coachPress,
  coachSkip,
  coachFinish,
  coachSummary,
  measureBreakdown
} = require("./practice");

const note = (pitch, measure, beat, hand = "R", extra = {}) => ({ pitch, measure, beat, hand, duration: 1, ...extra });

test("midi and pitch conversion round-trips common piano notes", () => {
  assert.equal(midiFromPitch("C4"), 60);
  assert.equal(midiFromPitch("A4"), 69);
  assert.equal(midiFromPitch("Bb3"), 58);
  assert.equal(midiFromPitch("F#5"), 78);
  assert.equal(pitchFromMidi(60), "C4");
  assert.equal(pitchFromMidi(58), "A#3");
  assert.equal(midiFromPitch("not-a-note"), null);
});

test("chord parser reads major, minor, seventh, and flat roots", () => {
  assert.deepEqual(parseChord("C").pcs, [0, 4, 7]);
  assert.deepEqual(parseChord("Am").pcs, [9, 0, 4]);
  assert.deepEqual(parseChord("G7").pcs, [7, 11, 2, 5]);
  assert.deepEqual(parseChord("F#m").pcs, [6, 9, 1]);
  assert.deepEqual(parseChord("Bb").pcs, [10, 2, 5]);
  assert.deepEqual(parseChord("Cmaj7").pcs, [0, 4, 7, 11]);
  assert.equal(parseChord("banana"), null);
});

test("chord trainer builds a full round and falls back to common chords", () => {
  const fromScore = chordBankFromScore([{ name: "C" }, { name: "C" }, { name: "Am" }, "G7", "bad"]);
  assert.deepEqual(fromScore.map(chord => chord.name), ["C", "Am", "G7"]);
  const questions = buildChordQuestions(["C", "Am"], 8, () => 0.25);
  assert.equal(questions.length, 8);
  assert.ok(questions.every(question => question.pcs.length >= 3));
  assert.ok(new Set(questions.map(question => question.pcs.join(","))).size >= 2);
});

test("chord trainer accepts octave equivalents and reports missing or extra keys", () => {
  const cMajor = parseChord("C");
  assert.equal(checkChordAnswer(cMajor, [48, 52, 55]).correct, true);
  assert.equal(checkChordAnswer(cMajor, [60, 64, 67, 72]).correct, true);
  const partial = checkChordAnswer(cMajor, [60, 64]);
  assert.equal(partial.correct, false);
  assert.deepEqual(partial.missing, ["G"]);
  const extra = checkChordAnswer(cMajor, [60, 64, 67, 71]);
  assert.equal(extra.correct, false);
  assert.deepEqual(extra.extra, ["B"]);
  assert.deepEqual(extra.missing, []);
});

test("loop plan follows meter, tempo override, speed, and count-in", () => {
  assert.equal(meterBeats("4/4"), 4);
  assert.equal(meterBeats("3/4"), 3);
  assert.equal(meterBeats("6/8"), 3);
  assert.equal(effectiveTempo(100, null, 0.75), 75);
  assert.equal(effectiveTempo(100, 80, 0.5), 40);
  const plan = buildLoopPlan({ projectTempo: 100, speed: 0.75, meter: "4/4", measureCount: 8, startMeasure: 2, endMeasure: 3, countIn: true, loop: true });
  assert.equal(plan.bpm, 75);
  assert.equal(plan.countInBeats, 4);
  assert.equal(plan.countInSeconds, 3.2);
  assert.equal(plan.musicSeconds, 6.4);
  assert.equal(plan.totalSeconds, 9.6);
  assert.equal(plan.clicks.length, 12);
  assert.equal(plan.clicks[0].accent, true);
  assert.equal(plan.clicks[0].isCountIn, true);
  assert.equal(plan.clicks[4].accent, true);
  assert.equal(plan.clicks[4].when, 3.2);
  assert.equal(plan.clicks[6].accent, false);
  assert.equal(plan.clicks[8].accent, true);
  const withoutCountIn = buildLoopPlan({ projectTempo: 120, meter: "3/4", startMeasure: 1, endMeasure: 2 });
  assert.equal(withoutCountIn.countInBeats, 0);
  assert.equal(withoutCountIn.totalSeconds, 3);
  assert.equal(withoutCountIn.clicks.length, 6);
});

test("loop position reports count-in, active measure, and finish", () => {
  const plan = buildLoopPlan({ projectTempo: 60, meter: "4/4", measureCount: 4, startMeasure: 2, endMeasure: 2, countIn: true });
  const countIn = loopPositionAt(plan, -2.2);
  assert.equal(countIn.phase, "count-in");
  assert.equal(countIn.countInBeat, 3);
  const playing = loopPositionAt(plan, 2.5);
  assert.equal(playing.phase, "playing");
  assert.equal(playing.measure, 2);
  assert.ok(Math.abs(playing.localBeat - 2.5) < 0.01);
  assert.ok(playing.percent > 50);
  assert.equal(loopPositionAt(plan, 8.5).phase, "finished");
});

test("coach groups chord tones at the same beat and filters hands", () => {
  const notes = [
    note("E4", 1, 0, "R"),
    note("C4", 1, 0, "R"),
    note("G3", 1, 0, "L"),
    note("D4", 1, 1, "R"),
    note("G4", 1, 2, "L")
  ];
  const all = groupCoachSteps(notes, "both");
  assert.equal(all.length, 3);
  assert.deepEqual(all[0].midis, [55, 60, 64]);
  assert.deepEqual(all[0].pitches, ["G3", "C4", "E4"]);
  const right = groupCoachSteps(notes, "R");
  assert.equal(right.length, 2);
  assert.deepEqual(right[0].midis, [60, 64]);
});

test("coach steps merge tied continuations and keep grace notes as separate lead-in steps", () => {
  const tied = [
    note("A4", 1, 0, "R", { id: "t1", duration: 2, ties: ["start"] }),
    note("A4", 1, 2, "R", { id: "t2", duration: 2, ties: ["stop"] }),
    note("B4", 2, 0, "R", { id: "n1", duration: 1 })
  ];
  const steps = groupCoachSteps(tied, "both");
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].notes.map(item => item.id), ["t1", "t2"]);
  assert.deepEqual(steps[0].midis, [69]);
  assert.equal(steps[1].measure, 2);
  const withGrace = [
    note("B4", 1, 0, "R", { id: "g1", duration: 0.25, grace: true }),
    note("C5", 1, 0, "R", { id: "m1", duration: 1 }),
    note("E5", 1, 0, "R", { id: "m2", duration: 1 })
  ];
  const graceSteps = groupCoachSteps(withGrace, "both");
  assert.equal(graceSteps.length, 2);
  assert.equal(graceSteps[0].grace, true);
  assert.deepEqual(graceSteps[0].notes.map(item => item.id), ["g1"]);
  assert.deepEqual(graceSteps[1].midis, [72, 76]);
});

test("coach waits for each pitch, counts wrong presses, and grades clean runs", () => {
  const notes = [note("C4", 1, 0), note("E4", 1, 0), note("D4", 1, 1)];
  const session = createCoachSession(notes, "both", { now: 1 });
  assert.deepEqual(coachCurrentStep(session).pitches, ["C4", "E4"]);
  const wrong = coachPress(session, 62);
  assert.equal(wrong.event, "wrong");
  assert.equal(session.wrongPresses, 1);
  assert.equal(coachCurrentStep(session).measure, 1);
  const first = coachPress(session, 60);
  assert.equal(first.event, "hit");
  assert.deepEqual(coachRemaining(session), [64]);
  const repeat = coachPress(session, 60);
  assert.equal(repeat.event, "repeat");
  assert.equal(session.wrongPresses, 1);
  const step = coachPress(session, 64);
  assert.equal(step.event, "step");
  assert.equal(coachCurrentStep(session).pitches[0], "D4");
  const finished = coachPress(session, 62);
  assert.equal(finished.event, "finished");
  assert.equal(session.finished, true);
  const summary = coachSummary(session);
  assert.equal(summary.totalNotes, 3);
  assert.equal(summary.cleanNotes, 1);
  assert.equal(summary.hitNotes, 3);
  assert.equal(summary.wrongPresses, 1);
  assert.equal(summary.accuracy, 33);
  assert.equal(summary.grade, "Keep practicing");
  assert.match(summary.message, /You hit 1 of 3 notes on the first try\./);
});

test("song player loop window converts measures to seconds and wraps cleanly", () => {
  const times = songLoopTimes({ tempo: 100, meter: "4/4", measureCount: 8, startMeasure: 2, endMeasure: 3 });
  assert.equal(times.barBeats, 4);
  assert.equal(times.secondsPerBeat, 0.6);
  assert.equal(times.startSeconds, 2.4);
  assert.equal(times.endSeconds, 7.2);
  assert.equal(times.durationSeconds, 4.8);
  assert.equal(loopAudioTime(times, 5), 5);
  assert.equal(loopAudioTime(times, 7.25), 2.4);
  const clamped = songLoopTimes({ tempo: 90, meter: "3/4", measureCount: 4, startMeasure: 9, endMeasure: 0 });
  assert.equal(clamped.startMeasure, 4);
  assert.equal(clamped.endMeasure, 4);
  assert.ok(Math.abs(clamped.endSeconds - 8) < 0.01);
  assert.deepEqual(SONG_SPEEDS, [0.5, 0.6, 0.75, 1, 1.25]);
  assert.equal(normalizeSpeed(0.5), 0.5);
  assert.equal(normalizeSpeed(0), 1);
  assert.equal(normalizeSpeed(9), 2);
  assert.equal(effectiveTempo(100, null, 0.5), 50);
});

test("coach skips and early finish count missed notes", () => {
  const notes = [note("C4", 1, 0), note("D4", 1, 1), note("E4", 1, 2), note("F4", 1, 3)];
  const skipped = createCoachSession(notes, "both");
  coachPress(skipped, 60);
  const skip = coachSkip(skipped);
  assert.equal(skip.event, "skipped");
  assert.equal(skipped.skippedNotes, 1);
  coachPress(skipped, 62);
  const early = createCoachSession(notes, "both");
  coachPress(early, 60);
  coachPress(early, 62);
  const summary = coachFinish(early);
  assert.equal(summary.totalNotes, 4);
  assert.equal(summary.cleanNotes, 2);
  assert.equal(summary.skippedNotes, 2);
  assert.equal(summary.accuracy, 50);
  assert.equal(summary.grade, "Good start");
  assert.equal(coachSummary(createCoachSession([], "both")).totalNotes, 0);
});

test("coach session reports per-measure accuracy, skips, and wrong presses", () => {
  const session = createCoachSession([note("C4", 1, 0), note("D4", 1, 1), note("E4", 2, 0), note("F4", 2, 1), note("G4", 3, 0)], "R");
  coachPress(session, 60);
  coachPress(session, 62);
  coachPress(session, 61);
  coachPress(session, 64);
  coachSkip(session);
  coachPress(session, 67);
  const rows = measureBreakdown(session);
  assert.deepEqual(rows.map(row => row.measure), [1, 2, 3]);
  assert.equal(rows[0].accuracy, 100);
  assert.equal(rows[0].wrong, 0);
  assert.equal(rows[1].clean, 0);
  assert.equal(rows[1].accuracy, 0);
  assert.equal(rows[1].wrong, 1);
  assert.equal(rows[1].skipped, 1);
  assert.equal(rows[2].accuracy, 100);
  assert.deepEqual(measureBreakdown(null), []);
});

// Pause and resume helpers for the built-in player.
const { pausePosition, resumeTimeline, clampPlayheadBeat } = require("./practice.js");

test("pausePosition clamps the playhead to the playback block", () => {
  assert.equal(pausePosition(12.5, 2, 30), 10.5);
  assert.equal(pausePosition(1, 2, 30), 0);
  assert.equal(pausePosition(45, 2, 30), 30);
  assert.equal(pausePosition(NaN, 2, 30), 0);
  assert.equal(pausePosition(5, undefined, 4), 4);
});

test("resumeTimeline with zero elapsed keeps the original timing", () => {
  const events = [{ id: "a", offsetSeconds: 0 }, { id: "b", offsetSeconds: 1.5 }];
  const clicks = [{ when: 0 }, { when: 1 }, { when: 2 }];
  const timeline = resumeTimeline({ countInSeconds: 2, totalSeconds: 8, elapsed: 0, events, clicks });
  assert.equal(timeline.elapsed, 0);
  assert.equal(timeline.remaining, 8);
  assert.equal(timeline.finished, false);
  assert.equal(timeline.musicStartAtOffset, 2);
  assert.deepEqual(timeline.events.map(event => event.when), [2, 3.5]);
  assert.deepEqual(timeline.clicks.map(click => click.when), [0, 1, 2]);
});

test("resumeTimeline drops past notes and shifts the rest after a pause", () => {
  // 4/4 at 0.5 s per beat, 3 beats of music after a 2 s count-in, paused at 3.4 s.
  // That is 1.4 s into the music, so a note at 1.0 s is done and 2.0 s remains.
  const events = [
    { id: "past", offsetSeconds: 1.0 },
    { id: "next", offsetSeconds: 2.0 },
    { id: "last", offsetSeconds: 2.5 }
  ];
  const clicks = [{ when: 1.0 }, { when: 2.0 }, { when: 3.0 }, { when: 4.0 }];
  const timeline = resumeTimeline({ countInSeconds: 2, totalSeconds: 5, elapsed: 3.4, events, clicks });
  assert.equal(timeline.musicStartAtOffset, -1.4);
  assert.equal(timeline.remaining, 1.6);
  assert.deepEqual(timeline.events.map(event => event.id), ["next", "last"]);
  assert.deepEqual(timeline.events.map(event => Number(event.when.toFixed(3))), [0.6, 1.1]);
  // Clicks at 1, 2 and 3 seconds are already past; only the 4 second click remains.
  assert.deepEqual(timeline.clicks.map(click => Number(click.when.toFixed(3))), [0.6]);
});

test("resumeTimeline keeps the remaining count-in and music after an early pause", () => {
  const events = [{ id: "first", offsetSeconds: 0 }];
  const clicks = [{ when: 1.0 }, { when: 2.0 }];
  const timeline = resumeTimeline({ countInSeconds: 2, totalSeconds: 6, elapsed: 1.2, events, clicks });
  assert.equal(Number(timeline.musicStartAtOffset.toFixed(3)), 0.8);
  assert.equal(Number(timeline.events[0].when.toFixed(3)), 0.8);
  assert.deepEqual(timeline.clicks.map(click => Number(click.when.toFixed(3))), [0.8]);
});

test("resumeTimeline at or past the end finishes instead of replaying", () => {
  const timeline = resumeTimeline({ countInSeconds: 0, totalSeconds: 4, elapsed: 9, events: [{ id: "a", offsetSeconds: 1 }], clicks: [{ when: 1 }] });
  assert.equal(timeline.elapsed, 4);
  assert.equal(timeline.remaining, 0);
  assert.equal(timeline.finished, true);
  assert.equal(timeline.events.length, 0);
  assert.equal(timeline.clicks.length, 0);
  const negative = resumeTimeline({ countInSeconds: 0, totalSeconds: 4, elapsed: -3, events: [], clicks: [] });
  assert.equal(negative.elapsed, 0);
  assert.equal(negative.remaining, 4);
});

test("pause and resume survive 0.5x speed and a looped section", () => {
  // A 2-measure loop at 60 BPM with 0.5x speed: 0.6 s per beat, 4 beats per bar.
  const secondsPerBeat = 0.6;
  const events = [
    { id: "bar1", offsetSeconds: 0 },
    { id: "bar2", offsetSeconds: 4 * secondsPerBeat }
  ];
  const totalSeconds = 8 * secondsPerBeat;
  const elapsed = pausePosition(4.0, 2.0, totalSeconds);
  assert.equal(Number(elapsed.toFixed(3)), 2.0);
  const timeline = resumeTimeline({ countInSeconds: 0, totalSeconds, elapsed, events, clicks: [] });
  assert.equal(Number(timeline.remaining.toFixed(3)), 2.8);
  assert.deepEqual(timeline.events.map(event => event.id), ["bar2"]);
  assert.equal(Number(timeline.events[0].when.toFixed(3)), 0.4);
  assert.equal(timeline.finished, false);
});


test("the playhead beat stays in the last beat of the range at the loop boundary", () => {
  assert.equal(clampPlayheadBeat(4, 4), 3.9999);
  assert.equal(clampPlayheadBeat(2.5, 8), 2.5);
  assert.equal(clampPlayheadBeat(9, 8), 7.9999);
  assert.equal(clampPlayheadBeat(2, null), 2);
  assert.equal(Math.floor(clampPlayheadBeat(4, 4) / 4) + 1, 1);
});
