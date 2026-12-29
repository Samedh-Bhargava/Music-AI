"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  DEFAULT_PART_ID,
  normalizeParts,
  ensureProjectParts,
  activePartIds,
  partForNote,
  audibleNotes,
  soundForNote,
  nextPartId,
  addPart,
  partStats,
  partNameForInstrument
} = require("./parts");

test("older single-part scores gain a part from the score instrument and sound", () => {
  const project = {
    instrument: "Guitar",
    playbackSound: "Guitar",
    parts: [{ id: "P1", name: "Guitar" }],
    notes: [{ id: "a", pitch: "C4" }, { id: "b", pitch: "E4", part: "P1" }]
  };
  const parts = ensureProjectParts(project);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].id, DEFAULT_PART_ID);
  assert.equal(parts[0].name, "Guitar");
  assert.equal(parts[0].instrument, "Guitar");
  assert.equal(parts[0].sound, "Guitar");
  assert.equal(parts[0].muted, false);
  assert.equal(project.notes[0].part, "P1");
  const bare = ensureProjectParts({ instrument: "Violin", notes: [] });
  assert.equal(bare.length, 1);
  assert.equal(bare[0].instrument, "Violin");
  assert.equal(bare[0].sound, "Violin");
});

test("missing parts are created for notes that use a new part id", () => {
  const project = {
    instrument: "Piano",
    playbackSound: "Piano",
    parts: [{ id: "P1", name: "Right hand", instrument: "Piano", sound: "Piano" }],
    notes: [{ id: "a", pitch: "C4", part: "P1" }, { id: "b", pitch: "C3", part: "P2" }]
  };
  const parts = ensureProjectParts(project);
  assert.deepEqual(parts.map(part => part.id), ["P1", "P2"]);
  assert.equal(parts[0].name, "Right hand");
  assert.equal(parts[1].instrument, "Piano");
  assert.equal(parts[1].sound, "Piano");
  assert.equal(parts[1].name, "Part 2");
  assert.equal(project.parts.length, 2);
});

test("mute and solo decide which parts are audible", () => {
  const project = {
    instrument: "Piano",
    parts: [
      { id: "P1", name: "Melody", instrument: "Flute", sound: "Flute", muted: false, solo: false },
      { id: "P2", name: "Bass", instrument: "Piano", sound: "Piano", muted: false, solo: false },
      { id: "P3", name: "Pad", instrument: "Violin", sound: "Violin", muted: true, solo: false }
    ],
    notes: [
      { id: "a", pitch: "C5", part: "P1" },
      { id: "b", pitch: "C3", part: "P2" },
      { id: "c", pitch: "G3", part: "P3" }
    ]
  };
  assert.deepEqual(activePartIds(project), ["P1", "P2"]);
  assert.deepEqual(audibleNotes(project).map(note => note.id), ["a", "b"]);
  project.parts[1].muted = true;
  assert.deepEqual(activePartIds(project), ["P1"]);
  project.parts[2].solo = true;
  assert.deepEqual(activePartIds(project), ["P3"], "solo wins over mute");
  assert.deepEqual(audibleNotes(project).map(note => note.id), ["c"]);
  project.parts[2].solo = false;
  project.parts[1].muted = false;
  assert.deepEqual(activePartIds(project), ["P1", "P2"]);
});

test("each part keeps its own instrument and playback sound", () => {
  const project = {
    instrument: "Piano",
    parts: [
      { id: "P1", name: "Melody", instrument: "Flute", sound: "Flute" },
      { id: "P2", name: "Chords", instrument: "Guitar", sound: "Guitar" }
    ],
    notes: [{ id: "a", pitch: "C5", part: "P1" }, { id: "b", pitch: "C4", part: "P2" }]
  };
  const parts = ensureProjectParts(project);
  assert.equal(soundForNote(project, project.notes[0], "Piano"), "Flute");
  assert.equal(soundForNote(project, project.notes[1], "Piano"), "Guitar");
  assert.equal(partForNote(project, project.notes[1]).instrument, "Guitar");
  assert.equal(soundForNote(project, { pitch: "C4" }, "Synth"), parts[0].sound);
  project.parts[1].sound = "Synth";
  assert.equal(soundForNote(project, project.notes[1], "Piano"), "Synth");
  const normalized = normalizeParts({ instrument: "Piano", parts: [{ id: "P1", instrument: "Harp", sound: "Organ" }], notes: [] });
  assert.equal(normalized[0].instrument, "Piano");
  assert.equal(normalized[0].sound, "Piano");
});

test("adding parts picks the next free id and counts notes per part", () => {
  const project = { instrument: "Piano", playbackSound: "Piano", parts: [], notes: [{ id: "a", pitch: "C4", part: "P1" }] };
  ensureProjectParts(project);
  const p2 = addPart(project, { instrument: "Guitar" });
  assert.equal(p2.id, "P2");
  assert.equal(p2.name, "Part 2");
  assert.equal(p2.instrument, "Guitar");
  assert.equal(p2.sound, "Guitar");
  const p3 = addPart(project, { name: "Bass", instrument: "Violin", sound: "Synth" });
  assert.equal(p3.id, "P3");
  assert.equal(p3.sound, "Synth");
  assert.equal(nextPartId(project.parts), "P4");
  assert.equal(nextPartId([]), "P1");
  project.notes.push({ id: "b", pitch: "E4", part: "P2" });
  const stats = partStats(project);
  assert.equal(stats.length, 3);
  assert.equal(stats[0].notes, 1);
  assert.equal(stats[1].notes, 1);
  assert.equal(stats[2].notes, 0);
  assert.ok(stats.every(part => part.audible));
});

test("a new part uses the score instrument when no instrument is given", () => {
  const project = { instrument: "Guitar", playbackSound: "Guitar", parts: [], notes: [{ id: "a", pitch: "E2", part: "P1" }] };
  ensureProjectParts(project);
  const p2 = addPart(project);
  assert.equal(p2.id, "P2");
  assert.equal(p2.instrument, "Guitar");
  assert.equal(p2.sound, "Guitar");
  assert.equal(project.parts[0].instrument, "Guitar");
  const fluteProject = { instrument: "Flute", playbackSound: "Flute", parts: [], notes: [] };
  ensureProjectParts(fluteProject);
  assert.equal(addPart(fluteProject).instrument, "Flute");
});


test("a default part name follows an instrument change but a custom name stays", () => {
  assert.equal(partNameForInstrument("Piano", "Piano", "Guitar"), "Guitar");
  assert.equal(partNameForInstrument("Violin", "Violin", "Flute"), "Flute");
  assert.equal(partNameForInstrument("Lead guitar", "Piano", "Guitar"), "Lead guitar");
  assert.equal(partNameForInstrument("", "Piano", "Guitar"), "Guitar");
});
