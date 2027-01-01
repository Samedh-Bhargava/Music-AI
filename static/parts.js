(function (root, factory) {
  const parts = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = parts;
  root.SonoraParts = parts;
})(globalThis, function () {
  "use strict";

  const DEFAULT_PART_ID = "P1";
  const PART_INSTRUMENTS = ["Piano", "Guitar", "Violin", "Flute", "Other"];
  const PART_SOUNDS = ["Piano", "Guitar", "Violin", "Flute", "Synth"];

  function pickInstrument(value, fallback) {
    if (PART_INSTRUMENTS.includes(value)) return value;
    return PART_INSTRUMENTS.includes(fallback) ? fallback : "Piano";
  }

  function pickSound(value, instrument, fallback) {
    if (PART_SOUNDS.includes(value)) return value;
    if (PART_SOUNDS.includes(fallback)) return fallback;
    return PART_SOUNDS.includes(instrument) ? instrument : "Piano";
  }

  function normalizeParts(project) {
    const fallbackInstrument = pickInstrument(project?.instrument, "Piano");
    const fallbackSound = PART_SOUNDS.includes(project?.playbackSound) ? project.playbackSound : fallbackInstrument;
    const byId = new Map();
    const ids = [];
    for (const item of Array.isArray(project?.parts) ? project.parts : []) {
      if (!item || typeof item !== "object") continue;
      const id = String(item.id || "").trim().slice(0, 40) || DEFAULT_PART_ID;
      if (byId.has(id)) continue;
      const instrument = pickInstrument(item.instrument, fallbackInstrument);
      byId.set(id, {
        id,
        name: String(item.name || "").slice(0, 100).trim() || instrument,
        instrument,
        sound: pickSound(item.sound ?? item.playbackSound, instrument, fallbackSound),
        muted: item.muted === true,
        solo: item.solo === true
      });
      ids.push(id);
    }
    const usedIds = [];
    for (const note of Array.isArray(project?.notes) ? project.notes : []) {
      const id = String(note?.part || DEFAULT_PART_ID).slice(0, 40);
      if (!usedIds.includes(id)) usedIds.push(id);
    }
    for (const id of usedIds) {
      if (byId.has(id)) continue;
      const instrument = fallbackInstrument;
      byId.set(id, {
        id,
        name: id === DEFAULT_PART_ID ? instrument : `Part ${byId.size + 1}`,
        instrument,
        sound: fallbackSound,
        muted: false,
        solo: false
      });
      ids.push(id);
    }
    if (!ids.length) {
      byId.set(DEFAULT_PART_ID, {
        id: DEFAULT_PART_ID,
        name: fallbackInstrument,
        instrument: fallbackInstrument,
        sound: fallbackSound,
        muted: false,
        solo: false
      });
      ids.push(DEFAULT_PART_ID);
    }
    return ids.map(id => byId.get(id));
  }

  /* Writes the normalized parts back to the project and makes sure every
     note points at a real part. Older projects get one part named after the
     score instrument. */
  function ensureProjectParts(project) {
    if (!project || typeof project !== "object") return [];
    const parts = normalizeParts(project);
    project.parts = parts;
    const valid = new Set(parts.map(part => part.id));
    for (const note of Array.isArray(project.notes) ? project.notes : []) {
      if (!note.part || !valid.has(String(note.part))) note.part = parts[0].id;
    }
    return parts;
  }

  function activePartIds(project) {
    // Use the parts already attached to the project when present. Rebuilding
    // them for every note made large scores quadratic.
    const parts = Array.isArray(project?.parts) && project.parts.length ? project.parts : ensureProjectParts(project);
    const solo = parts.filter(part => part.solo).map(part => part.id);
    if (solo.length) return solo;
    return parts.filter(part => !part.muted).map(part => part.id);
  }

  function partForNote(project, note) {
    const parts = Array.isArray(project?.parts) && project.parts.length ? project.parts : ensureProjectParts(project);
    const id = String(note?.part || parts[0]?.id || DEFAULT_PART_ID);
    return parts.find(part => part.id === id) || parts[0];
  }

  function audibleNotes(project, notes) {
    const active = new Set(activePartIds(project));
    const list = Array.isArray(notes) ? notes : (Array.isArray(project?.notes) ? project.notes : []);
    return list.filter(note => active.has(String(note?.part || DEFAULT_PART_ID)));
  }

  function soundForNote(project, note, fallbackSound) {
    const part = partForNote(project, note);
    if (part && PART_SOUNDS.includes(part.sound)) return part.sound;
    return PART_SOUNDS.includes(fallbackSound) ? fallbackSound : "Piano";
  }

  function nextPartId(parts) {
    const used = new Set((Array.isArray(parts) ? parts : []).map(part => String(part?.id || "")));
    let index = 1;
    while (used.has(`P${index}`)) index += 1;
    return `P${index}`;
  }

  function addPart(project, overrides = {}) {
    const parts = ensureProjectParts(project);
    const id = overrides.id && !parts.some(part => part.id === overrides.id) ? String(overrides.id) : nextPartId(parts);
    const instrument = pickInstrument(overrides.instrument, pickInstrument(project?.instrument, "Piano"));
    const part = {
      id,
      name: String(overrides.name || `Part ${parts.length + 1}`).slice(0, 100),
      instrument,
      sound: pickSound(overrides.sound, instrument, instrument),
      muted: overrides.muted === true,
      solo: overrides.solo === true
    };
    parts.push(part);
    project.parts = parts;
    return part;
  }

  function partNameForInstrument(name, previousInstrument, nextInstrument) {
    const current = String(name || "").trim();
    const previous = String(previousInstrument || "");
    const next = pickInstrument(nextInstrument, "Piano");
    if (!current || current === previous || current === next) return next;
    return current;
  }

  function partStats(project) {
    const parts = ensureProjectParts(project);
    const active = new Set(activePartIds(project));
    const counts = {};
    for (const note of Array.isArray(project.notes) ? project.notes : []) {
      const id = String(note.part || DEFAULT_PART_ID);
      counts[id] = (counts[id] || 0) + 1;
    }
    return parts.map(part => ({
      ...part,
      notes: counts[part.id] || 0,
      audible: active.has(part.id)
    }));
  }

  return Object.freeze({
    DEFAULT_PART_ID,
    PART_INSTRUMENTS,
    PART_SOUNDS,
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
  });
});
