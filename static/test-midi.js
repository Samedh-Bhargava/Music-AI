"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Midi = require("./midi.js");
const Panel = require("./midi-panel.js");

function makeProject(overrides = {}) {
  return Object.assign({
    schemaVersion: 2,
    id: "test-score",
    title: "Test score",
    instrument: "Piano",
    playbackSound: "Piano",
    tempo: 120,
    meter: "4/4",
    key: "C major",
    measureCount: 4,
    notes: [],
    rests: [],
    parts: [{ id: "P1", name: "Piano", instrument: "Piano", sound: "Piano", muted: false, solo: false }],
    meters: [],
    tempos: []
  }, overrides);
}

function note(overrides = {}) {
  return Object.assign({
    id: "n",
    pitch: "C4",
    measure: 1,
    beat: 0,
    duration: 1,
    hand: "R",
    part: "P1",
    voice: "1",
    staffNumber: "1",
    dynamic: "mf"
  }, overrides);
}

function eventBytes(events, type) {
  return events.filter(event => event.type === type).map(event => event.bytes);
}

function assertPaired(timeline) {
  const active = new Map();
  for (const event of timeline.events) {
    if (event.type === "noteOn") {
      const key = `${event.channel}:${event.note}`;
      active.set(key, (active.get(key) || 0) + 1);
    } else if (event.type === "noteOff") {
      const key = `${event.channel}:${event.note}`;
      assert.ok((active.get(key) || 0) > 0, `noteOff without noteOn for ${key}`);
      active.set(key, active.get(key) - 1);
    }
  }
  for (const [key, count] of active) assert.equal(count, 0, `unmatched noteOn for ${key}`);
}

function mockTransport(initialTime = 0) {
  const calls = [];
  let time = initialTime;
  const transport = {
    now: () => time,
    send(bytes, timestamp) {
      calls.push({ bytes: Array.from(bytes), timestamp });
    },
    advance(ms) { time += ms; return time; }
  };
  return { transport, calls };
}

function makePlayerHarness(transport, extraHooks = {}) {
  const intervals = [];
  const cleared = [];
  const ticks = [];
  const states = [];
  const errors = [];
  const player = Midi.createMidiPlayer(transport, Object.assign({
    lookaheadMs: 200,
    tickMs: 20,
    timers: {
      setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length; },
      clearInterval(id) { cleared.push(id); }
    },
    onTick: state => ticks.push(state),
    onStateChange: state => states.push(state),
    onError: error => errors.push(error)
  }, extraHooks));
  return { player, intervals, cleared, ticks, states, errors };
}

function mockPort(id, name, options = {}) {
  return Object.assign({
    id,
    name,
    manufacturer: "KAWAI",
    type: "output",
    state: "disconnected",
    sent: [],
    openCount: 0,
    closeCount: 0,
    open() {
      this.openCount += 1;
      if (options.openError) return Promise.reject(options.openError);
      return Promise.resolve().then(() => {
        if (!options.leaveClosed) this.state = "connected";
      });
    },
    close() {
      this.closeCount += 1;
      this.state = "disconnected";
      return Promise.resolve();
    },
    send(data, timestamp) {
      this.sent.push({ data: Array.from(data), timestamp });
    }
  }, options.port || {});
}

function mockAccess(outputs = []) {
  const map = new Map(outputs.map(port => [port.id, port]));
  return {
    outputs: map,
    onstatechange: null,
    inputs: new Map()
  };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function flush() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

// ---------- PART 5: score to MIDI timeline ----------

test("MIDI engine: basic pitch, meter and constants", () => {
  assert.equal(Midi.parsePitch("C4"), 60);
  assert.equal(Midi.parsePitch("A4"), 69);
  assert.equal(Midi.parsePitch("C-1"), 0);
  assert.equal(Midi.parsePitch("G9"), 127);
  assert.equal(Midi.parsePitch("H4"), null);
  assert.equal(Midi.parsePitch("C10"), null);
  assert.equal(Midi.parseMeter("4/4").beatsPerBar, 4);
  assert.equal(Midi.parseMeter("6/8").beatsPerBar, 3);
  assert.equal(Midi.parseMeter("3/4").beatsPerBar, 3);
  assert.equal(Midi.parseMeter("bad").beatsPerBar, 4);
  assert.equal(Midi.BLE_MIDI_SERVICE_UUID, "03b80e5a-ede8-4b33-a751-6ce34ec4c700");
  assert.equal(Midi.isBleMidiUuid("03B80E5A-EDE8-4B33-A751-6CE34EC4C700"), true);
  assert.equal(Midi.isBleMidiUuid("0000110b-0000-1000-8000-00805f9b34fb"), false);
});

test("MIDI engine: single note has correct note-on, note-off, channel and duration", () => {
  const project = makeProject({ notes: [note({ pitch: "C4", measure: 1, beat: 0, duration: 1 })] });
  const timeline = Midi.buildTimeline(project);
  assert.equal(timeline.totalNotes, 1);
  assert.equal(timeline.events.length, 2);
  assert.deepEqual(timeline.events[0].bytes, [0x90, 60, 80]);
  assert.deepEqual(timeline.events[1].bytes, [0x80, 60, 0]);
  assert.equal(timeline.events[0].timeSeconds, 0);
  assert.equal(timeline.events[1].timeSeconds, 0.5);
  assert.equal(timeline.durationSeconds, 0.5);
  assert.deepEqual(timeline.channelsUsed, [1]);
  assert.equal(timeline.hasPedal, false);
  assertPaired(timeline);
});

test("MIDI engine: chords share start time and every voice has a note-off", () => {
  const project = makeProject({
    notes: [
      note({ id: "c", pitch: "C4", beat: 0, duration: 2 }),
      note({ id: "e", pitch: "E4", beat: 0, duration: 2 }),
      note({ id: "g", pitch: "G4", beat: 0, duration: 2, dynamic: "f" })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const ons = timeline.events.filter(event => event.type === "noteOn");
  const offs = timeline.events.filter(event => event.type === "noteOff");
  assert.equal(ons.length, 3);
  assert.equal(offs.length, 3);
  assert.ok(ons.every(event => event.timeSeconds === 0));
  assert.ok(offs.every(event => event.timeSeconds === 1));
  assert.deepEqual(ons.map(event => event.note), [60, 64, 67]);
  assert.equal(ons[2].velocity, 98);
  assertPaired(timeline);
});

test("MIDI engine: rests leave silent gaps", () => {
  const project = makeProject({
    notes: [
      note({ id: "a", pitch: "C4", beat: 0, duration: 1 }),
      note({ id: "b", pitch: "D4", beat: 2, duration: 1 })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const ons = timeline.events.filter(event => event.type === "noteOn");
  const offs = timeline.events.filter(event => event.type === "noteOff");
  assert.equal(ons[0].timeSeconds, 0);
  assert.equal(offs[0].timeSeconds, 0.5);
  assert.equal(ons[1].timeSeconds, 1);
  assert.equal(offs[1].timeSeconds, 1.5);
  assertPaired(timeline);
});

test("MIDI engine: tempo map changes seconds without changing beats", () => {
  const project = makeProject({
    tempo: 120,
    meter: "4/4",
    tempos: [{ measure: 2, beat: 0, tempo: 60 }],
    notes: [
      note({ id: "m1", pitch: "C4", measure: 1, beat: 0, duration: 1 }),
      note({ id: "m2", pitch: "D4", measure: 2, beat: 0, duration: 1 })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const ons = timeline.events.filter(event => event.type === "noteOn");
  const offs = timeline.events.filter(event => event.type === "noteOff");
  assert.equal(ons[0].timeSeconds, 0);
  assert.equal(offs[0].timeSeconds, 0.5);
  assert.equal(ons[1].timeSeconds, 2);
  assert.equal(offs[1].timeSeconds, 3);
  assert.equal(timeline.durationSeconds, 3);
});

test("MIDI engine: tempo override scales the tempo map", () => {
  const project = makeProject({
    tempo: 120,
    tempos: [{ measure: 2, beat: 0, tempo: 60 }],
    notes: [note({ pitch: "C4", measure: 2, beat: 0, duration: 1 })]
  });
  const timeline = Midi.buildTimeline(project, { tempo: 60, meter: "4/4" });
  const on = timeline.events.find(event => event.type === "noteOn");
  const off = timeline.events.find(event => event.type === "noteOff");
  // Default tempo halves to 60 (4s per bar), mapped tempo also halves to 30 (2s per beat).
  assert.ok(Math.abs(on.timeSeconds - 4) < 0.01, `expected 4s, got ${on.timeSeconds}`);
  assert.ok(Math.abs(off.timeSeconds - 6) < 0.01, `expected 6s, got ${off.timeSeconds}`);
});

test("MIDI engine: time signature changes move later measure starts", () => {
  const project = makeProject({
    tempo: 60,
    meter: "4/4",
    meters: [{ measure: 2, beat: 0, meter: "3/4" }],
    notes: [
      note({ id: "m1", pitch: "C4", measure: 1, beat: 0, duration: 1 }),
      note({ id: "m2", pitch: "D4", measure: 2, beat: 0, duration: 1 }),
      note({ id: "m3", pitch: "E4", measure: 3, beat: 0, duration: 1 })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const ons = timeline.events.filter(event => event.type === "noteOn");
  assert.equal(ons[0].timeSeconds, 0);
  assert.equal(ons[1].timeSeconds, 4);
  assert.equal(ons[2].timeSeconds, 7);
  const pos = Midi.positionAtSeconds(timeline, 7.5);
  assert.equal(pos.measure, 3);
  assert.ok(Math.abs(pos.beat - 0.5) < 0.001);
});

test("MIDI engine: velocities use explicit velocity, dynamics and scale, clamped 1..127", () => {
  const project = makeProject({
    notes: [
      note({ id: "v1", pitch: "C4", beat: 0, duration: 0.5, velocity: 40 }),
      note({ id: "v2", pitch: "D4", beat: 0.5, duration: 0.5, dynamic: "f" }),
      note({ id: "v3", pitch: "E4", beat: 1, duration: 0.5, velocity: 127 })
    ]
  });
  const scaled = Midi.buildTimeline(project, { velocityScale: 0.5 });
  const ons = scaled.events.filter(event => event.type === "noteOn");
  assert.deepEqual(ons.map(event => event.velocity), [20, 49, 64]);
  const loud = Midi.buildTimeline(project, { velocityScale: 2 });
  const loudOns = loud.events.filter(event => event.type === "noteOn");
  assert.equal(loudOns[2].velocity, 127);
  assert.equal(loudOns[0].velocity, 80);
  assert.equal(Midi.clampVelocityPercent(999), 150);
  assert.equal(Midi.clampVelocityPercent(-5), 10);
});

test("MIDI engine: ties merge into one held note and new notes retrigger", () => {
  const project = makeProject({
    tempo: 120,
    notes: [
      note({ id: "t1", pitch: "C4", measure: 1, beat: 3, duration: 1, ties: ["start"] }),
      note({ id: "t2", pitch: "C4", measure: 2, beat: 0, duration: 1, ties: ["stop"] }),
      note({ id: "t3", pitch: "C4", measure: 2, beat: 1, duration: 1 })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const n1 = timeline.events.filter(event => event.type === "noteOn" && event.note === 60);
  const f1 = timeline.events.filter(event => event.type === "noteOff" && event.note === 60);
  assert.equal(n1.length, 2);
  assert.equal(f1.length, 2);
  assert.equal(n1[0].timeSeconds, 1.5);
  assert.equal(f1[0].timeSeconds, 2.5);
  assert.equal(n1[1].timeSeconds, 2.5);
  assert.equal(f1[1].timeSeconds, 3);
  assertPaired(timeline);
});

test("MIDI engine: tie continuation chain holds across three notes; orphan stop still plays", () => {
  const project = makeProject({
    tempo: 120,
    notes: [
      note({ id: "a", pitch: "E4", measure: 1, beat: 0, duration: 1, ties: ["start"] }),
      note({ id: "b", pitch: "E4", measure: 1, beat: 1, duration: 1, ties: ["stop", "start"] }),
      note({ id: "c", pitch: "E4", measure: 1, beat: 2, duration: 1, ties: ["stop"] }),
      note({ id: "d", pitch: "D4", measure: 1, beat: 3, duration: 1, ties: ["stop"] })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const eOn = timeline.events.filter(event => event.type === "noteOn" && event.note === 64);
  const eOff = timeline.events.filter(event => event.type === "noteOff" && event.note === 64);
  assert.equal(eOn.length, 1);
  assert.equal(eOff.length, 1);
  assert.equal(eOff[0].timeSeconds, 1.5);
  const dOn = timeline.events.filter(event => event.type === "noteOn" && event.note === 62);
  assert.equal(dOn.length, 1);
  assertPaired(timeline);
});

test("MIDI engine: pedal is included only when pedal data exists, and unmatched down is released", () => {
  const noPedal = Midi.buildTimeline(makeProject({ notes: [note()] }));
  assert.equal(noPedal.hasPedal, false);
  assert.equal(noPedal.events.some(event => event.bytes[1] === 64), false);

  const withPedal = makeProject({
    tempo: 60,
    tempoOverride: null,
    notes: [
      note({ id: "p1", pitch: "C4", measure: 1, beat: 0, duration: 1, pedal: "start" }),
      note({ id: "p2", pitch: "D4", measure: 2, beat: 0, duration: 1, pedal: "stop" })
    ]
  });
  const timeline = Midi.buildTimeline(withPedal);
  assert.equal(timeline.hasPedal, true);
  const pedal = timeline.events.filter(event => event.type === "pedal");
  assert.deepEqual(pedal.map(event => event.bytes), [[0xb0, 64, 127], [0xb0, 64, 0]]);
  assert.equal(pedal[0].timeSeconds, 0);
  assert.equal(pedal[1].timeSeconds, 4);
  assertPaired(timeline);

  const unmatched = Midi.buildTimeline(makeProject({
    tempo: 60,
    notes: [note({ pitch: "C4", measure: 1, beat: 0, duration: 1, pedal: "start" })]
  }));
  const unmatchedPedal = unmatched.events.filter(event => event.type === "pedal");
  assert.equal(unmatchedPedal.length, 2);
  assert.equal(unmatchedPedal[1].bytes[2], 0);
  assert.equal(unmatchedPedal[1].timeSeconds, 1);
});

test("MIDI engine: multiple parts and voices share channel 1 by default and use channels on request", () => {
  const parts = [];
  const notes = [];
  for (let index = 1; index <= 10; index++) {
    parts.push({ id: `P${index}`, name: `Part ${index}`, instrument: "Piano", sound: "Piano", muted: false, solo: false });
    notes.push(note({ id: `n${index}`, pitch: "C4", part: `P${index}`, voice: "1", measure: 1, beat: index - 1, duration: 0.5 }));
  }
  const project = makeProject({ notes, parts });
  const single = Midi.buildTimeline(project);
  assert.ok(single.events.every(event => event.channel === 1));
  assertPaired(single);

  const perPart = Midi.buildTimeline(project, { channelMode: "per-part" });
  const chunkChannels = Array.from(new Set(perPart.events.map(event => event.channel)));
  assert.equal(chunkChannels.length, 10);
  assert.equal(chunkChannels.includes(10), false, "channel 10 (GM drums) must be skipped");
  assert.deepEqual(chunkChannels, [1, 2, 3, 4, 5, 6, 7, 8, 9, 11]);
  assertPaired(perPart);

  const voiceProject = makeProject({
    notes: [
      note({ id: "v1", pitch: "C4", voice: "1", measure: 1, beat: 0, duration: 1 }),
      note({ id: "v2", pitch: "C4", voice: "2", measure: 1, beat: 0, duration: 1 })
    ]
  });
  const voices = Midi.buildTimeline(voiceProject, { channelMode: "per-part" });
  assert.deepEqual(Array.from(new Set(voices.events.map(event => event.channel))), [1, 2]);
  assertPaired(voices);
});

test("MIDI engine: hand and staff selection does not assume staff 1 is always right hand", () => {
  const project = makeProject({
    notes: [
      note({ id: "r", pitch: "C5", hand: "R", staffNumber: "1" }),
      note({ id: "l", pitch: "C3", hand: "L", staffNumber: "2", beat: 1 }),
      note({ id: "staff2rh", pitch: "E4", hand: "R", staffNumber: "2", beat: 2 }),
      note({ id: "nostaff", pitch: "G3", hand: "L", staffNumber: "", beat: 3 })
    ]
  });
  const right = Midi.buildTimeline(project, { hand: "R" });
  assert.deepEqual(right.notes.map(item => item.midi).sort((a, b) => a - b), [64, 72]);
  const left = Midi.buildTimeline(project, { hand: "L" });
  assert.deepEqual(left.notes.map(item => item.midi).sort((a, b) => a - b), [48, 55]);
  const staff2 = Midi.buildTimeline(project, { staff: "2" });
  assert.deepEqual(staff2.notes.map(item => item.midi).sort((a, b) => a - b), [48, 55, 64]);
  assert.ok(staff2.notes.some(item => item.midi === 64 && item.hand === "R"), "staff 2 can hold a right-hand note");
  const both = Midi.buildTimeline(project, { hand: "both" });
  assert.equal(both.totalNotes, 4);
  const legacy = Midi.buildTimeline(makeProject({
    notes: [{ pitch: "C4", measure: 1, beat: 0, duration: 1, hand: "L" }]
  }), { hand: "L", staff: "2" });
  assert.equal(legacy.totalNotes, 1);
});

test("MIDI engine: transpose clamps and skips out-of-range notes; malformed data never throws", () => {
  const project = makeProject({
    notes: [
      null,
      { id: "bad1", pitch: "H4", measure: 1, beat: 0, duration: 1 },
      { id: "bad2", pitch: "C4", measure: 0, beat: 0, duration: 1 },
      { id: "bad3", pitch: "C4", measure: 1.5, beat: 0, duration: 1 },
      { id: "bad4", pitch: "C4", measure: 1, beat: -1, duration: 1 },
      { id: "bad5", pitch: "C4", measure: 1, beat: 0, duration: 0 },
      { id: "bad6", pitch: "C4", measure: 1, beat: Number.NaN, duration: 1 },
      note({ id: "low", pitch: "C0", beat: 0, duration: 1 }),
      note({ id: "ok", pitch: "C4", beat: 1, duration: 1 })
    ]
  });
  assert.doesNotThrow(() => Midi.buildTimeline(project, { transpose: -24 }));
  const timeline = Midi.buildTimeline(project, { transpose: -24 });
  assert.equal(timeline.totalNotes, 1);
  assert.equal(timeline.notes[0].midi, 36);
  assert.equal(timeline.skippedNotes, 8);
  assert.equal(Midi.clampTranspose(99), 24);
  assert.equal(Midi.clampTranspose(-99), -24);
  assert.equal(Midi.clampTranspose("abc"), 0);
  assertPaired(timeline);
});

test("MIDI engine: tuplet note durations and legacy saved scores work without mutation", () => {
  const legacy = {
    schemaVersion: 2,
    title: "Old saved score",
    instrument: "Piano",
    tempo: 120,
    meter: "4/4",
    notes: [
      { id: "a", pitch: "C4", measure: 1, beat: 0, duration: 0.333333, hand: "R" },
      { id: "b", pitch: "D4", measure: 1, beat: 0.333333, duration: 0.333333, hand: "R" },
      { id: "c", pitch: "E4", measure: 1, beat: 0.666666, duration: 0.333333, hand: "R", tuplet: "start" }
    ]
  };
  const before = JSON.stringify(legacy);
  const timeline = Midi.buildTimeline(legacy);
  assert.equal(JSON.stringify(legacy), before, "timeline builder must not mutate saved scores");
  assert.equal(timeline.totalNotes, 3);
  assert.equal(timeline.events.filter(event => event.type === "noteOn").length, 3);
  assert.equal(timeline.events.filter(event => event.type === "noteOff").length, 3);
  assert.ok(timeline.durationSeconds > 0.4 && timeline.durationSeconds < 0.6);
  assertPaired(timeline);
});

test("MIDI engine: large score builds and every note pairs", () => {
  const notes = [];
  for (let index = 0; index < 2000; index++) {
    notes.push(note({
      id: `n${index}`,
      pitch: ["C4", "E4", "G4", "C5"][index % 4],
      measure: Math.floor(index / 4) + 1,
      beat: index % 4,
      duration: index % 8 === 0 ? 2 : 0.5,
      ties: index % 8 === 0 ? ["start"] : [],
      hand: index % 2 ? "L" : "R",
      staffNumber: index % 2 ? "2" : "1"
    }));
  }
  const project = makeProject({ notes, measureCount: 500 });
  const start = Date.now();
  const timeline = Midi.buildTimeline(project);
  assert.ok(Date.now() - start < 3000, "large score should build quickly");
  assert.equal(timeline.notes.length, 2000);
  assertPaired(timeline);
  assert.ok(Number.isFinite(timeline.durationSeconds) && timeline.durationSeconds > 0);
});

test("MIDI engine: time and position formatting", () => {
  assert.equal(Midi.formatTime(0), "0:00");
  assert.equal(Midi.formatTime(65.8), "1:05");
  const timeline = Midi.buildTimeline(makeProject({
    tempo: 120,
    notes: [note({ measure: 2, beat: 1, duration: 1 })]
  }));
  assert.ok(Math.abs(Midi.beatAtSeconds(timeline, 2.5) - 5) < 0.001);
  const pos = Midi.positionAtSeconds(timeline, 2.5);
  assert.equal(pos.measure, 2);
  assert.ok(Math.abs(pos.beat - 1) < 0.001);
});

// ---------- PART 5: MIDI player and scheduler ----------

test("player: uses one look-ahead interval and absolute timestamps, then finishes cleanly", () => {
  const project = makeProject({
    tempo: 120,
    notes: [
      note({ id: "a", pitch: "C4", beat: 0, duration: 1 }),
      note({ id: "b", pitch: "D4", beat: 2, duration: 1 })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const { transport, calls } = mockTransport(0);
  const { player, intervals, cleared, states } = makePlayerHarness(transport, { lookaheadMs: 200 });
  player.load(timeline);
  assert.equal(player.play(), true);
  assert.equal(calls.length, 1, "only the event inside the look-ahead window is sent");
  assert.deepEqual(calls[0].bytes, [0x90, 60, 80]);
  assert.equal(calls[0].timestamp, 0);
  transport.advance(250); // t=250
  player.tick();
  assert.equal(calls.length, 1, "event at 0.5s is still outside the 200ms window at t=250");
  transport.advance(50); // t=300: target 500ms is now inside the window
  player.tick();
  assert.ok(calls.some(call => call.bytes[0] === 0x80 && call.bytes[1] === 60));
  const noteOffCall = calls.find(call => call.bytes[0] === 0x80 && call.bytes[1] === 60);
  assert.equal(noteOffCall.timestamp, 500);
  transport.advance(500); // t=800: second note at 1s and its off at 1.5s handled in steps
  player.tick();
  const secondOn = calls.find(call => call.bytes[0] === 0x90 && call.bytes[1] === 62);
  assert.ok(secondOn);
  assert.equal(secondOn.timestamp, 1000);
  transport.advance(300); // t=1100
  player.tick();
  assert.equal(calls.filter(call => call.bytes[0] === 0x80 && call.bytes[1] === 62).length, 0, "off at 1.5s not yet inside window");
  transport.advance(300); // t=1400: off at 1.5s inside window
  player.tick();
  assert.equal(calls.filter(call => call.bytes[0] === 0x80 && call.bytes[1] === 62).length, 1);
  transport.advance(200); // t=1600, past end
  player.tick();
  assert.equal(player.getState().status, "finished");
  assert.equal(cleared.length, 1);
  assert.equal(intervals.length, 1, "one scheduler interval for the whole song");
  assert.ok(states.some(state => state.status === "finished"));
  assert.equal(calls.filter(call => call.bytes[0] === 0x90).length, 2);
  assert.equal(calls.filter(call => call.bytes[0] === 0x80).length, 2);
});

test("player: pause records playhead and releases held notes; resume continues without replaying earlier notes", () => {
  const project = makeProject({
    tempo: 120,
    notes: [
      note({ id: "short", pitch: "C4", beat: 0, duration: 0.5 }), // 0 - 0.25s, finished before pause
      note({ id: "held", pitch: "E4", beat: 0, duration: 4 }),   // 0 - 2s, held across pause
      note({ id: "chord", pitch: "G4", beat: 0, duration: 4 }),  // 0 - 2s
      note({ id: "later", pitch: "D4", beat: 4, duration: 1 })   // 2 - 2.5s
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const { transport, calls } = mockTransport(0);
  const { player, cleared } = makePlayerHarness(transport, { lookaheadMs: 100 });
  player.load(timeline);
  player.play();
  transport.advance(250);
  player.tick();
  assert.ok(calls.some(call => call.bytes[0] === 0x90 && call.bytes[1] === 60));
  assert.ok(calls.some(call => call.bytes[0] === 0x80 && call.bytes[1] === 60));
  const beforePause = calls.length;
  assert.equal(player.pause(), true);
  const paused = player.getState();
  assert.equal(paused.status, "paused");
  assert.ok(Math.abs(paused.playheadSeconds - 0.25) < 0.001);
  const releaseCalls = calls.slice(beforePause);
  const releasedNotes = releaseCalls.filter(call => call.bytes[0] === 0x80).map(call => call.bytes[1]);
  assert.deepEqual(releasedNotes.sort((a, b) => a - b), [64, 67]);
  assert.ok(releaseCalls.every(call => call.timestamp === undefined), "pause releases immediately without a future timestamp");
  transport.advance(2000);
  const countWhilePaused = calls.length;
  player.tick();
  assert.equal(calls.length, countWhilePaused, "no events are sent while paused");
  assert.equal(player.resume(), true);
  const resumed = player.getState();
  assert.equal(resumed.status, "playing");
  assert.ok(Math.abs(resumed.playheadSeconds - 0.25) < 0.05);
  const afterResume = calls.slice(countWhilePaused);
  const retriggered = afterResume.filter(call => call.bytes[0] === 0x90).map(call => call.bytes[1]).sort((a, b) => a - b);
  assert.deepEqual(retriggered, [64, 67], "held notes are retriggered, the finished C4 is not replayed");
  assert.equal(afterResume.some(call => call.bytes[0] === 0x90 && call.bytes[1] === 60), false);
  // Advance to the held notes' end: remaining 1.75s from resume.
  transport.advance(1800);
  player.tick();
  const offs = calls.slice(countWhilePaused).filter(call => call.bytes[0] === 0x80).map(call => call.bytes[1]);
  assert.ok(offs.includes(64) && offs.includes(67));
  assert.ok(cleared.length >= 1, "queued events are cleared on pause");
});

test("player: resume reaches later notes and finishes; progress reports measure and beat", () => {
  const project = makeProject({
    tempo: 120,
    notes: [
      note({ id: "a", pitch: "C4", measure: 1, beat: 0, duration: 4 }),
      note({ id: "b", pitch: "D4", measure: 2, beat: 0, duration: 1 })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const { transport, calls } = mockTransport(0);
  const { player, ticks, states } = makePlayerHarness(transport, { lookaheadMs: 100 });
  player.load(timeline);
  player.play();
  transport.advance(500);
  const mid = player.tick();
  assert.equal(mid.measure, 1);
  assert.ok(mid.localBeat >= 0.99);
  player.pause();
  transport.advance(1000);
  player.resume();
  transport.advance(1600); // resume at 0.5s; now 1.6s after resume, note b starts at 2.0s
  player.tick();
  transport.advance(500); // 2.1s after resume: note b (2.0s - 2.5s) is inside the window
  player.tick();
  assert.ok(calls.some(call => call.bytes[0] === 0x90 && call.bytes[1] === 62));
  transport.advance(500); // 2.6s after resume
  player.tick();
  assert.equal(player.getState().status, "finished");
  assert.ok(states.some(state => state.status === "paused"));
  assert.ok(states.some(state => state.percent === 100));
  assert.ok(ticks.length > 0);
});

test("player: stop sends note-offs, all-notes-off on used channels, clears state and is idempotent", () => {
  const project = makeProject({
    tempo: 60,
    notes: [
      note({ id: "c", pitch: "C4", beat: 0, duration: 2, pedal: "start" }),
      note({ id: "e", pitch: "E4", beat: 0, duration: 2 })
    ]
  });
  const timeline = Midi.buildTimeline(project, { channelMode: "per-part" });
  // Two parts to force two channels.
  const twoPart = makeProject({
    tempo: 60,
    parts: [
      { id: "P1", name: "RH", instrument: "Piano", sound: "Piano" },
      { id: "P2", name: "LH", instrument: "Piano", sound: "Piano" }
    ],
    notes: [
      note({ id: "c", pitch: "C4", part: "P1", voice: "1", beat: 0, duration: 4, pedal: "start" }),
      note({ id: "e", pitch: "C3", part: "P2", voice: "1", beat: 0, duration: 4 })
    ]
  });
  const multi = Midi.buildTimeline(twoPart, { channelMode: "per-part" });
  assert.deepEqual(multi.channelsUsed, [1, 2]);
  const { transport, calls } = mockTransport(0);
  const { player, cleared } = makePlayerHarness(transport, { lookaheadMs: 100 });
  player.load(multi);
  player.play();
  assert.equal(player.getState().activeNotes, 2);
  const beforeStop = calls.length;
  assert.equal(player.stop(), true);
  const stopCalls = calls.slice(beforeStop);
  const offs = stopCalls.filter(call => (call.bytes[0] & 0xf0) === 0x80);
  assert.equal(offs.length, 2, "every active note gets a note-off");
  const allNotesOff = stopCalls.filter(call => (call.bytes[0] & 0xf0) === 0xb0 && call.bytes[1] === 123);
  assert.deepEqual(allNotesOff.map(call => (call.bytes[0] & 0x0f) + 1).sort((a, b) => a - b), [1, 2]);
  assert.ok(stopCalls.some(call => (call.bytes[0] & 0xf0) === 0xb0 && call.bytes[1] === 64 && call.bytes[2] === 0), "sustain pedal is lifted");
  const stopped = player.getState();
  assert.equal(stopped.status, "idle");
  assert.equal(stopped.activeNotes, 0);
  assert.equal(stopped.playheadSeconds, 0);
  assert.equal(stopped.percent, 0);
  const countAfterStop = calls.length;
  player.tick();
  assert.equal(calls.length, countAfterStop, "no events after stop");
  assert.equal(player.stop(), false);
  assert.equal(calls.length, countAfterStop);
  assert.ok(cleared.length >= 1);
});

test("player: emergency panic sends note-offs and All Notes Off + All Sound Off even when idle", () => {
  const timeline = Midi.buildTimeline(makeProject({
    notes: [note({ pitch: "C4", beat: 0, duration: 4 })]
  }));
  const { transport, calls } = mockTransport(0);
  const { player } = makePlayerHarness(transport, { lookaheadMs: 100 });
  player.load(timeline);
  player.play();
  const index = calls.length;
  player.panic();
  const panicCalls = calls.slice(index);
  assert.ok(panicCalls.some(call => call.bytes[0] === 0x80 && call.bytes[1] === 60));
  assert.ok(panicCalls.some(call => call.bytes[0] === 0xb0 && call.bytes[1] === 123));
  assert.ok(panicCalls.some(call => call.bytes[0] === 0xb0 && call.bytes[1] === 120));
  assert.equal(player.getState().status, "idle");
  assert.equal(player.getState().activeNotes, 0);
  const beforeIdlePanic = calls.length;
  player.panic();
  assert.ok(calls.length > beforeIdlePanic, "panic still sends all-notes-off when idle");
  assert.ok(calls.slice(beforeIdlePanic).some(call => call.bytes[0] === 0xb0 && call.bytes[1] === 123));
});

test("player: without output.clear(), messages are sent only when due so pause cannot leave queued note-ons", () => {
  const project = makeProject({
    tempo: 120,
    notes: [
      note({ id: "a", pitch: "C4", beat: 0, duration: 1 }),
      note({ id: "b", pitch: "D4", beat: 2, duration: 1 })
    ]
  });
  const timeline = Midi.buildTimeline(project);
  const { transport, calls } = mockTransport(0);
  transport.canClear = false;
  const { player } = makePlayerHarness(transport, { lookaheadMs: 500 });
  player.load(timeline);
  player.play();
  assert.equal(calls.length, 1, "only the immediate note is sent at t=0");
  assert.equal(calls[0].timestamp, 0);
  transport.advance(800);
  player.tick();
  const nowAtTick = 800;
  assert.ok(calls.every(call => call.timestamp == null || call.timestamp <= nowAtTick), "no message is queued in the future without clear()");
  assert.equal(calls.some(call => call.bytes[1] === 62), false, "second note at 1s is not sent early even with a large look-ahead");
  transport.advance(250); // t=1050, second note is now overdue
  player.tick();
  const secondOn = calls.find(call => call.bytes[0] === 0x90 && call.bytes[1] === 62);
  assert.ok(secondOn);
  assert.equal(secondOn.timestamp, 1050, "overdue events are sent immediately");
  const beforePause = calls.length;
  player.pause();
  const pauseCalls = calls.slice(beforePause);
  assert.ok(pauseCalls.some(call => call.bytes[0] === 0x80 && call.bytes[1] === 62));
  assert.ok(pauseCalls.every(call => call.timestamp === undefined));
  assert.equal(player.getState().activeNotes, 0);
});

test("player: transport error stops scheduling, clears active notes and reports through onError", () => {
  const timeline = Midi.buildTimeline(makeProject({
    notes: [note({ pitch: "C4", beat: 0, duration: 4 })]
  }));
  const { transport } = mockTransport(0);
  let fail = false;
  const originalSend = transport.send;
  transport.send = (bytes, timestamp) => {
    if (fail) throw new Error("device gone");
    originalSend.call(transport, bytes, timestamp);
  };
  const { player, errors, cleared } = makePlayerHarness(transport, { lookaheadMs: 100 });
  player.load(timeline);
  player.play();
  transport.advance(1950); // bring the 2s note-off into the look-ahead window
  fail = true;
  assert.doesNotThrow(() => player.tick());
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /device gone/);
  assert.equal(player.getState().status, "idle");
  assert.equal(player.getState().activeNotes, 0);
  assert.ok(cleared.length >= 1);
  const calls = [];
  transport.send = (bytes) => calls.push(bytes);
  player.tick();
  assert.equal(calls.length, 0);
});

test("player: empty timeline does not start", () => {
  const timeline = Midi.buildTimeline(makeProject({ notes: [] }));
  assert.equal(timeline.totalNotes, 0);
  const { transport } = mockTransport();
  const { player, intervals } = makePlayerHarness(transport);
  player.load(timeline);
  assert.equal(player.play(), false);
  assert.equal(intervals.length, 0);
  assert.equal(player.getState().status, "idle");
});

// ---------- PART 4: Web MIDI bridge ----------

test("bridge: unsupported browser reports unsupported and never connects", async () => {
  const bridge = Midi.createWebMidiBridge({ requestAccess: null });
  assert.equal(bridge.supported(), false);
  assert.equal(bridge.getState().status, "unsupported");
  assert.match(bridge.getState().message, /does not support Web MIDI/);
  assert.equal(await bridge.connect("x"), false);
  const scanned = await bridge.scan();
  assert.equal(scanned.status, "unsupported");
  assert.equal(scanned.devices.length, 0);
  assert.equal(scanned.connectedId, "");
});

test("bridge: permission denial is reported, not hidden", async () => {
  const denied = new Error("Permission denied");
  denied.name = "NotAllowedError";
  let calls = 0;
  const bridge = Midi.createWebMidiBridge({
    requestAccess: () => { calls += 1; return Promise.reject(denied); }
  });
  assert.equal(bridge.supported(), true);
  assert.equal(await bridge.connect("kdp"), false);
  assert.equal(calls, 1);
  const state = bridge.getState();
  assert.equal(state.status, "permission-denied");
  assert.equal(state.connectedId, "");
  assert.match(state.message, /permission was denied/i);
  const scanned = await bridge.scan();
  assert.equal(scanned.status, "permission-denied");
  assert.equal(calls, 2, "permission can be retried");
});

test("bridge: requests MIDI without SysEx and handles no devices", async () => {
  let requestOptions = null;
  const access = mockAccess([]);
  const bridge = Midi.createWebMidiBridge({
    requestAccess: options => { requestOptions = options; return Promise.resolve(access); }
  });
  assert.deepEqual(requestOptions, null, "no permission prompt before user action");
  const scanned = await bridge.scan();
  assert.deepEqual(requestOptions, { sysex: false });
  assert.equal(scanned.status, "no-device");
  assert.match(scanned.message, /No MIDI output device found/);
  assert.equal(await bridge.connect(), false);
  assert.equal(bridge.getState().status, "no-device");
  assert.equal(bridge.getState().connectedId, "");
});

test("bridge: lists USB, Bluetooth MIDI and system outputs; never treats Bluetooth audio as Bluetooth MIDI", async () => {
  assert.deepEqual(Midi.classifyPort("KAWAI KDP120", "KAWAI"), { kind: "system", label: "MIDI output" });
  assert.deepEqual(Midi.classifyPort("KAWAI KDP120 Bluetooth MIDI", "KAWAI"), { kind: "bluetooth-midi", label: "Bluetooth MIDI" });
  assert.deepEqual(Midi.classifyPort("BLE MIDI", ""), { kind: "bluetooth-midi", label: "Bluetooth MIDI" });
  assert.deepEqual(Midi.classifyPort("USB MIDI Interface", ""), { kind: "usb", label: "USB MIDI" });
  assert.equal(Midi.classifyPort("Bluetooth Audio Speaker", "").kind, "system");
  const outputs = [
    mockPort("usb-1", "KAWAI KDP120 USB MIDI"),
    mockPort("ble-1", "KAWAI KDP120 Bluetooth MIDI"),
    mockPort("audio-1", "Bluetooth Audio Speaker")
  ];
  const access = mockAccess(outputs);
  const bridge = Midi.createWebMidiBridge({ requestAccess: () => Promise.resolve(access) });
  const scanned = await bridge.scan();
  assert.equal(scanned.devices.length, 3);
  const byId = Object.fromEntries(scanned.devices.map(device => [device.id, device]));
  assert.equal(byId["usb-1"].kind, "usb");
  assert.equal(byId["ble-1"].kind, "bluetooth-midi");
  assert.equal(byId["audio-1"].kind, "system");
  assert.equal(scanned.connectedId, "");
  assert.equal(scanned.status, "idle");
});

test("bridge: reports connected only after open resolves and the port is connected", async () => {
  const port = mockPort("kdp", "KAWAI KDP120");
  const gate = deferred();
  const realOpen = port.open;
  port.open = function () {
    this.openCount += 1;
    return gate.promise.then(() => { this.state = "connected"; });
  };
  const access = mockAccess([port]);
  const bridge = Midi.createWebMidiBridge({ requestAccess: () => Promise.resolve(access) });
  const statuses = [];
  bridge.subscribe(state => statuses.push(state.status));
  const connecting = bridge.connect("kdp");
  await flush();
  assert.equal(bridge.getState().status, "connecting");
  assert.equal(bridge.getState().connectedId, "");
  gate.resolve();
  assert.equal(await connecting, true);
  assert.equal(port.openCount, 1);
  const state = bridge.getState();
  assert.equal(state.status, "connected");
  assert.equal(state.connectedId, "kdp");
  assert.equal(state.connectedName, "KAWAI KDP120");
  assert.ok(statuses.includes("connecting"));
  assert.ok(statuses.indexOf("connected") > statuses.indexOf("connecting"));
  assert.equal(bridge.send([0x90, 60, 80], 1234.5), true);
  assert.deepEqual(port.sent[0], { data: [0x90, 60, 80], timestamp: 1234.5 });
});

test("bridge: open resolving while port stays disconnected is not reported as connected", async () => {
  const port = mockPort("closed", "KAWAI KDP120", { leaveClosed: true });
  const access = mockAccess([port]);
  const bridge = Midi.createWebMidiBridge({ requestAccess: () => Promise.resolve(access) });
  assert.equal(await bridge.connect("closed"), false);
  const state = bridge.getState();
  assert.notEqual(state.status, "connected");
  assert.equal(state.status, "error");
  assert.equal(state.connectedId, "");
  assert.match(state.message, /did not open/i);
  assert.equal(port.openCount, 1);
  assert.throws(() => bridge.send([0x90, 60, 80]), /No MIDI piano is connected/);
});

test("bridge: open failure is reported and test note works only when connected", async () => {
  const failing = mockPort("bad", "KAWAI KDP120", { openError: new Error("busy") });
  const access = mockAccess([failing]);
  const bridge = Midi.createWebMidiBridge({ requestAccess: () => Promise.resolve(access) });
  assert.throws(() => bridge.testNote(), /Connect a piano/);
  assert.equal(await bridge.connect("bad"), false);
  assert.equal(bridge.getState().status, "error");
  assert.match(bridge.getState().message, /busy/);
});

test("bridge: test note sends Note On then Note Off after the held duration", async () => {
  const port = mockPort("kdp", "KAWAI KDP120");
  const access = mockAccess([port]);
  const timers = [];
  const bridge = Midi.createWebMidiBridge({
    requestAccess: () => Promise.resolve(access),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {}
  });
  await bridge.connect("kdp");
  assert.equal(bridge.testNote(60, 90, 400), true);
  assert.deepEqual(port.sent[0].data, [0x90, 60, 90]);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 400);
  timers[0].fn();
  assert.deepEqual(port.sent[1].data, [0x80, 60, 0]);
});

test("bridge: mid-song disconnect clears connection; reconnection reopens the device", async () => {
  const port = mockPort("kdp", "KAWAI KDP120");
  const access = mockAccess([port]);
  let releaseCount = 0;
  const bridge = Midi.createWebMidiBridge({
    requestAccess: () => Promise.resolve(access),
    setTimeout: () => {
      releaseCount += 1;
      return releaseCount;
    },
    clearTimeout: () => {}
  });
  const events = [];
  bridge.subscribe(state => events.push({ status: state.status, message: state.message, connectedId: state.connectedId }));
  assert.equal(await bridge.connect("kdp"), true);
  bridge.testNote();
  assert.equal(port.openCount, 1);
  port.state = "disconnected";
  access.onstatechange({ port });
  assert.equal(bridge.getState().status, "disconnected");
  assert.equal(bridge.getState().connectedId, "");
  assert.equal(bridge.getState().connectedName, "");
  assert.equal(bridge.canClear(), false);
  assert.match(bridge.getState().message, /disconnected/i);
  assert.throws(() => bridge.send([0x90, 60, 80]), /No MIDI piano is connected/);
  assert.equal(port.closeCount, 1);
  port.state = "connected";
  access.onstatechange({ port });
  await flush();
  await flush();
  const state = bridge.getState();
  assert.equal(state.status, "connected");
  assert.equal(state.connectedId, "kdp");
  assert.equal(port.openCount, 2, "open is called again on reconnection");
  assert.ok(events.some(event => event.status === "disconnected"));
  assert.ok(events.some(event => event.status === "connected" && /Reconnected/.test(event.message)));
  assert.equal(bridge.send([0x90, 64, 80]), true);
});

test("bridge: manual disconnect closes the port and send/clear stay safe", async () => {
  const port = mockPort("kdp", "KAWAI KDP120");
  const access = mockAccess([port]);
  const bridge = Midi.createWebMidiBridge({ requestAccess: () => Promise.resolve(access) });
  await bridge.connect("kdp");
  assert.equal(bridge.disconnect(), true);
  assert.equal(port.closeCount, 1);
  assert.equal(bridge.getState().status, "disconnected");
  assert.equal(bridge.getState().connectedId, "");
  assert.throws(() => bridge.send("not bytes"), /No MIDI piano is connected/);
  assert.doesNotThrow(() => bridge.clear());
  access.onstatechange({ port });
  assert.equal(bridge.getState().status, "disconnected", "manual disconnect must not auto-reconnect");
});

test("bridge: validates outgoing bytes and forwards timestamps", async () => {
  const port = mockPort("kdp", "KAWAI KDP120");
  port.clearCount = 0;
  port.clear = function () { this.clearCount += 1; };
  const access = mockAccess([port]);
  const bridge = Midi.createWebMidiBridge({ requestAccess: () => Promise.resolve(access) });
  await bridge.connect("kdp");
  assert.throws(() => bridge.send([0x90, 300, 80]), /invalid bytes/);
  assert.throws(() => bridge.send([0x90, 1.5, 80]), /invalid bytes/);
  assert.throws(() => bridge.send([]), /invalid bytes/);
  assert.equal(bridge.canClear(), true);
  bridge.clear();
  assert.equal(port.clearCount, 1);
  bridge.send(Uint8Array.from([0x90, 60, 70]));
  assert.deepEqual(port.sent[0].data, [0x90, 60, 70]);
  assert.equal(port.sent[0].timestamp, undefined);
});

// ---------- PART 7: External Piano panel ----------

function panelView(overrides = {}) {
  return Object.assign({
    supported: true,
    status: "idle",
    devices: [],
    selectedId: "",
    connectedName: "",
    playing: false,
    paused: false,
    progress: { percent: 0, measure: 1, beat: 0, playheadSeconds: 0 },
    tempo: 120,
    velocity: 100,
    transpose: 0,
    hand: "both",
    partId: "all",
    staff: "all",
    parts: [{ id: "P1", name: "Piano", count: 4 }],
    summary: { noteCount: 4, measureCount: 2, durationSeconds: 4, channels: [1], hasPedal: false, skipped: 0 },
    message: ""
  }, overrides);
}

test("panel: rendered for Piano only, hidden for every other instrument", () => {
  for (const instrument of ["Guitar", "Violin", "Flute", "Other", "Synth", undefined, ""]) {
    const html = Panel.render(makeProject({ instrument }), panelView());
    assert.equal(html, "", `external piano must be hidden for ${instrument}`);
  }
  const piano = Panel.render(makeProject(), panelView());
  assert.match(piano, /id="external-piano"/);
  assert.match(piano, /Play on your KAWAI KDP120/);
});

test("panel: disconnected state exposes every required control and never claims a connection", () => {
  const html = Panel.render(makeProject(), panelView());
  for (const action of ["midi-connect", "midi-scan", "midi-disconnect", "midi-test-note", "midi-play", "midi-pause", "midi-resume", "midi-stop", "midi-panic", "midi-hand"]) {
    assert.match(html, new RegExp(`data-action="${action}"`), `missing ${action}`);
  }
  for (const text of ["Connect piano", "Scan devices", "Disconnect", "Test note", "Play on piano", "Pause", "Resume", "Stop", "All notes off"]) {
    assert.ok(html.includes(text), `missing button label: ${text}`);
  }
  for (const action of ["open-analysis", "open-audio-analysis", "open-video-analysis"]) {
    assert.match(html, new RegExp(`data-action="${action}"`), `missing upload entry point ${action}`);
  }
  for (const id of ["midi-device", "midi-tempo", "midi-velocity", "midi-transpose", "midi-part", "midi-staff", "midi-progress", "midi-position", "midi-status-pill", "midi-status-text", "midi-summary"]) {
    assert.ok(html.includes(`id="${id}"`), `missing control #${id}`);
  }
  for (const label of ["Tempo · BPM", "Velocity", "Transpose", "Part to play", "Staff to play", "Both hands", "Left hand", "Right hand", "Measure 1 · beat 1"]) {
    assert.ok(html.includes(label), `missing label: ${label}`);
  }
  assert.match(html, /id="midi-status-pill"[^>]*>Not connected</);
  assert.doesNotMatch(html, /id="midi-status-pill"[^>]*>Connected/);
  assert.equal((html.match(/id="midi-play-button"[^>]*disabled/) || []).length, 1, "play is disabled before connecting");
  assert.equal((html.match(/data-action="midi-test-note"[^>]*disabled/) || []).length, 1);
  assert.equal((html.match(/data-action="midi-panic"[^>]*disabled/) || []).length, 1);
});

test("panel: connected state shows the device, enables transport, and reflects pause/resume", () => {
  const connected = Panel.render(makeProject(), panelView({
    status: "connected",
    devices: [{ id: "kdp", name: "KAWAI KDP120", manufacturer: "KAWAI", kind: "bluetooth-midi", kindLabel: "Bluetooth MIDI", state: "connected" }],
    selectedId: "kdp",
    connectedName: "KAWAI KDP120"
  }));
  assert.match(connected, /id="midi-status-pill"[^>]*>Connected · KAWAI KDP120</);
  assert.ok(connected.includes("<option value=\"kdp\" selected>KAWAI KDP120 · KAWAI [Bluetooth MIDI]</option>"));
  assert.doesNotMatch(connected, /id="midi-play-button"[^>]*disabled/);
  assert.doesNotMatch(connected, /data-action="midi-test-note"[^>]*disabled/);
  assert.doesNotMatch(connected, /data-action="midi-panic"[^>]*disabled/);
  assert.match(connected, /data-action="midi-pause"[^>]*disabled/);
  assert.match(connected, /data-action="midi-resume"[^>]*disabled/);
  assert.match(connected, /data-action="midi-stop"[^>]*disabled/);

  const playing = Panel.render(makeProject(), panelView({ status: "connected", connectedName: "KAWAI KDP120", playing: true, progress: { percent: 50, measure: 2, beat: 1, playheadSeconds: 2 } }));
  assert.match(playing, /id="midi-play-button"[^>]*disabled/);
  assert.doesNotMatch(playing, /data-action="midi-pause"[^>]*disabled/);
  assert.doesNotMatch(playing, /data-action="midi-stop"[^>]*disabled/);
  assert.match(playing, /data-action="midi-resume"[^>]*disabled/);
  assert.ok(playing.includes("Measure 2 · beat 2 · 0:02 / 0:04"));
  assert.ok(playing.includes("width:50%"));
  assert.ok(playing.includes("aria-valuenow=\"50\""));

  const paused = Panel.render(makeProject(), panelView({ status: "connected", connectedName: "KAWAI KDP120", playing: true, paused: true }));
  assert.match(paused, /data-action="midi-pause"[^>]*disabled/);
  assert.doesNotMatch(paused, /data-action="midi-resume"[^>]*disabled/);
  assert.doesNotMatch(paused, /data-action="midi-stop"[^>]*disabled/);
});

test("panel: settings reflect hand, staff, part, tempo, velocity and transpose selections", () => {
  const html = Panel.render(makeProject(), panelView({
    hand: "L", staff: "2", partId: "P1", tempo: 84, velocity: 125, transpose: -3,
    parts: [{ id: "P1", name: "Left part", count: 3 }, { id: "P2", name: "Right part", count: 5, muted: true }]
  }));
  assert.match(html, /data-hand="L"[^>]*aria-pressed="true"/);
  assert.match(html, /data-hand="both"[^>]*aria-pressed="false"/);
  assert.match(html, /id="midi-staff"[^>]*>[\s\S]*?<option value="2" selected>Staff 2 only<\/option>/);
  assert.match(html, /<option value="P1" selected>Left part · 3 notes<\/option>/);
  assert.match(html, /<option value="P2" >Right part \(muted\) · 5 notes<\/option>|Right part \(muted\) · 5 notes/);
  assert.match(html, /id="midi-tempo"[^>]*value="84"/);
  assert.match(html, /id="midi-velocity"[^>]*value="125"/);
  assert.match(html, /id="midi-velocity-value">125%/);
  assert.match(html, /<option value="-3" selected>-3 semitones<\/option>/);
  assert.match(html, /Will send: 4 notes · 2 measures · 0:04 · MIDI channel 1 · no pedal data/);
});

test("panel: unsupported, permission denied and no-device states show honest messages", () => {
  const unsupported = Panel.render(makeProject(), panelView({ supported: false, status: "unsupported" }));
  assert.match(unsupported, /id="midi-status-pill"[^>]*>Web MIDI unavailable</);
  assert.match(unsupported, /data-action="midi-connect"[^>]*disabled/);
  assert.match(unsupported, /does not expose Web MIDI/);
  assert.match(unsupported, /Chrome for Android/);
  assert.match(unsupported, /Safari on iPhone and iPad has no Web MIDI/);

  const denied = Panel.render(makeProject(), panelView({ status: "permission-denied", devices: [] }));
  assert.match(denied, /MIDI permission denied/);
  assert.match(denied, /permission was denied/i);

  const empty = Panel.render(makeProject(), panelView({ status: "no-device", devices: [], message: "" }));
  assert.match(empty, /No piano found/);
  assert.ok(empty.includes("No MIDI outputs found — press Scan devices"));
  assert.match(empty, /No MIDI output device found/);

  const zero = Panel.render(makeProject(), panelView({ status: "connected", connectedName: "KAWAI KDP120", summary: { noteCount: 0, measureCount: 0, durationSeconds: 0, channels: [], hasPedal: false, skipped: 0 } }));
  assert.match(zero, /id="midi-play-button"[^>]*disabled/);
  assert.ok(zero.includes("No playable notes for this selection"));
});

test("panel: escapes device names and project text; shows BLE MIDI UUID note", () => {
  const html = Panel.render(makeProject({ title: "<img src=x onerror=1>" }), panelView({
    status: "connected",
    connectedName: "<script>alert(1)</script>",
    devices: [{ id: "x\"><b>", name: "<img src=x onerror=1>", manufacturer: "A&B", kind: "bluetooth-midi", state: "connected" }]
  }));
  assert.equal(html.includes("<img src=x"), false);
  assert.equal(html.includes("<script>alert(1)</script>"), false);
  assert.ok(html.includes("&lt;img src=x onerror=1&gt;"));
  assert.ok(html.includes("03B80E5A-EDE8-4B33-A751-6CE34EC4C700"));
  assert.ok(html.includes("Bluetooth audio speakers are never shown"));
});

test("panel helpers: status labels, position and summary formatting", () => {
  assert.equal(Panel.statusLabel("idle"), "Not connected");
  assert.equal(Panel.statusLabel("connected"), "Connected");
  assert.equal(Panel.statusLabel("unknown"), "Not connected");
  assert.equal(Panel.formatPosition({ measure: 3, beat: 0 }), "Measure 3 · beat 1");
  assert.equal(Panel.formatPosition({ measure: 1, beat: 1.5 }), "Measure 1 · beat 2.5");
  assert.equal(Panel.formatTime(125), "2:05");
  assert.match(Panel.summaryText({ noteCount: 2, measureCount: 1, durationSeconds: 2, channels: [1], hasPedal: true, skipped: 0 }), /2 notes · 1 measure · 0:02 · MIDI channel 1 · sustain pedal data included/);
  assert.match(Panel.summaryText({ noteCount: 0 }), /No playable notes/);
  assert.equal(Panel.kindLabel("bluetooth-midi"), "Bluetooth MIDI");
});

test("end-to-end mock: connected bridge + player from UI-style flow sends all notes and stops cleanly", async () => {
  const port = mockPort("kdp", "KAWAI KDP120 Bluetooth MIDI");
  const access = mockAccess([port]);
  const bridge = Midi.createWebMidiBridge({ requestAccess: () => Promise.resolve(access) });
  const scanned = await bridge.scan();
  assert.equal(scanned.devices[0].kind, "bluetooth-midi");
  assert.equal(await bridge.connect("kdp"), true);
  const { transport, calls } = mockTransport(0);
  // Route the player through the bridge send path.
  const playerTransport = {
    now: transport.now,
    send: (bytes, timestamp) => bridge.send(bytes, timestamp)
  };
  const { player } = makePlayerHarness(playerTransport, { lookaheadMs: 200 });
  const timeline = Midi.buildTimeline(makeProject({
    tempo: 120,
    notes: [note({ pitch: "C4", beat: 0, duration: 2 }), note({ pitch: "E4", beat: 0, duration: 2 })]
  }));
  player.load(timeline);
  player.play();
  assert.equal(port.sent.length, 2);
  assertPaired(timeline);
  transport.advance(1200);
  player.tick();
  assert.ok(port.sent.some(item => item.data[0] === 0x80 && item.data[1] === 60));
  assert.ok(port.sent.some(item => item.data[0] === 0x80 && item.data[1] === 64));
  // Simulated device disconnect mid-song stops the player and does not fake connected status.
  let errorSeen = false;
  const errorPlayer = Midi.createMidiPlayer(playerTransport, {
    lookaheadMs: 200,
    timers: { setInterval: () => 1, clearInterval: () => {} },
    onError: () => { errorSeen = true; }
  });
  errorPlayer.load(timeline);
  errorPlayer.play();
  port.state = "disconnected";
  access.onstatechange({ port });
  assert.equal(bridge.getState().status, "disconnected");
  assert.ok(port.sent.length >= 2);
  assert.equal(calls.length, 0);
  assert.equal(errorSeen, false, "no error until the next send attempt");
  transport.advance(800); // t=800: the 1s note-off enters the look-ahead window
  errorPlayer.tick();
  assert.equal(errorSeen, true);
  assert.equal(errorPlayer.getState().status, "idle");
});
