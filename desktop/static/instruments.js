(function (root, factory) {
  const instruments = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = instruments;
  root.SonoraInstruments = instruments;
})(globalThis, function () {
  "use strict";

  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const PC_BY_LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  const GUITAR_TUNINGS = {
    standard: { id: "standard", label: "Standard · E A D G B E", short: "Standard", strings: [40, 45, 50, 55, 59, 64] },
    "drop-d": { id: "drop-d", label: "Drop D · D A D G B E", short: "Drop D", strings: [38, 45, 50, 55, 59, 64] },
    dadgad: { id: "dadgad", label: "DADGAD · D A D G A D", short: "DADGAD", strings: [38, 45, 50, 55, 57, 62] },
    "half-step-down": { id: "half-step-down", label: "Half step down · Eb Ab Db Gb Bb Eb", short: "Half step down", strings: [39, 44, 49, 54, 58, 63] },
    "open-g": { id: "open-g", label: "Open G · D G D G B D", short: "Open G", strings: [38, 43, 50, 55, 59, 62] }
  };

  const VIOLIN_STRINGS = [
    { name: "G", number: 4, open: 55 },
    { name: "D", number: 3, open: 62 },
    { name: "A", number: 2, open: 69 },
    { name: "E", number: 1, open: 76 }
  ];

  const RANGES = { Piano: [21, 108], Guitar: [40, 88], Violin: [55, 103], Flute: [60, 96], Other: [0, 127] };
  // Instruments the analysis dialog and song upload accept. Auto lets the
  // detector pick; Other keeps the full MIDI range.
  const ANALYSIS_INSTRUMENTS = ["Auto", "Piano", "Guitar", "Violin", "Flute", "Other"];
  const CHORD_INTERVALS = {
    "": [0, 4, 7], maj: [0, 4, 7], major: [0, 4, 7],
    m: [0, 3, 7], min: [0, 3, 7], minor: [0, 3, 7],
    "7": [0, 4, 7, 10], dom7: [0, 4, 7, 10],
    maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], min7: [0, 3, 7, 10],
    dim: [0, 3, 6], aug: [0, 4, 8], sus4: [0, 5, 7], sus2: [0, 2, 7],
    "6": [0, 4, 7, 9], m6: [0, 3, 7, 9]
  };

  const FLUTE_PITCH_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const FLUTE_BASE = {
    0: ["T", "L1", "L2", "L3", "R1", "R2", "R3", "C"],
    1: ["T", "L1", "L2", "L3", "R1", "R2", "R3", "C#"],
    2: ["T", "L1", "L2", "L3", "R1", "R2", "R3"],
    3: ["T", "L1", "L2", "L3", "R1", "R2", "R3", "Eb"],
    4: ["T", "L1", "L2", "L3", "R1", "R2", "Eb"],
    5: ["T", "L1", "L2", "L3", "R1", "Eb"],
    6: ["T", "L1", "L2", "L3", "R3", "Eb"],
    7: ["T", "L1", "L2", "L3", "Eb"],
    8: ["T", "L1", "L2", "L3", "G#", "Eb"],
    9: ["T", "L1", "L2", "Eb"],
    10: ["T", "L1", "R1", "Eb"],
    11: ["T", "L1", "Eb"]
  };
  const FLUTE_SPECIAL = {
    72: ["L1", "Eb"],
    73: ["Eb"],
    74: ["T", "L2", "L3", "R1", "R2", "R3"],
    75: ["T", "L2", "L3", "R1", "R2", "R3", "Eb"],
    84: ["L1", "Eb"],
    85: ["Eb"],
    86: ["T", "L2", "L3", "R1", "R2", "R3"],
    87: ["T", "L1", "L2", "L3", "G#", "R1", "R2", "R3", "Eb"],
    88: ["T", "L1", "L2", "R1", "R2", "Eb"],
    89: ["T", "L1", "L3", "R1", "Eb"],
    90: ["T", "L1", "L3", "R3", "Eb"],
    91: ["L1", "L2", "L3", "Eb"],
    92: ["L2", "L3", "G#", "Eb"],
    93: ["T", "L2", "R1", "Eb"],
    94: ["T", "R1"],
    95: ["T", "L1", "L3"],
    96: ["L1", "L2", "L3", "G#", "R1"]
  };
  const FLUTE_KEYS = ["T", "L1", "L2", "L3", "G#", "R1", "R2", "R3", "Eb", "C", "C#"];
  // Common open-position shapes for standard tuning with no capo. Other
  // tunings, capo positions, and chords outside this list are searched.
  const CANONICAL_SHAPES = {
    C: [-1, 3, 2, 0, 1, 0], Cmaj7: [-1, 3, 2, 0, 0, 0], C7: [-1, 3, 2, 3, 1, 0],
    D: [-1, -1, 0, 2, 3, 2], Dm: [-1, -1, 0, 2, 3, 1], D7: [-1, -1, 0, 2, 1, 2], Dmaj7: [-1, -1, 0, 2, 2, 2],
    E: [0, 2, 2, 1, 0, 0], Em: [0, 2, 2, 0, 0, 0], E7: [0, 2, 0, 1, 0, 0],
    F: [1, 3, 3, 2, 1, 1], Fmaj7: [-1, -1, 3, 2, 1, 0], Fm: [1, 3, 3, 1, 1, 1],
    G: [3, 2, 0, 0, 0, 3], G7: [3, 2, 0, 0, 0, 1], Gmaj7: [3, 2, 0, 0, 0, 2],
    A: [-1, 0, 2, 2, 2, 0], Am: [-1, 0, 2, 2, 1, 0], A7: [-1, 0, 2, 0, 2, 0], Amaj7: [-1, 0, 2, 1, 2, 0], Am7: [-1, 0, 2, 0, 1, 0],
    B: [-1, 2, 4, 4, 4, 2], Bm: [-1, 2, 4, 4, 3, 2], B7: [-1, 2, 1, 2, 0, 2], Bm7: [-1, 2, 0, 2, 0, 2], Bb: [-1, 1, 3, 3, 3, 1], Bmaj7: [-1, 2, 4, 3, 4, 2],
    Cm: [-1, 3, 5, 5, 4, 3], "C#m": [-1, 4, 6, 6, 5, 4], "F#m": [2, 4, 4, 2, 2, 2], "F#": [2, 4, 4, 3, 2, 2],
    Eb: [-1, 6, 5, 3, 4, 3], Ab: [4, 6, 6, 5, 4, 4], "C#": [-1, 4, 6, 6, 6, 4], "G#m": [4, 6, 6, 4, 4, 4],
    sus4: [-1, 3, 3, 0, 1, 1], Asus4: [-1, 0, 2, 2, 3, 0], Dsus4: [-1, -1, 0, 2, 3, 3], Esus4: [0, 2, 2, 2, 0, 0], Gsus4: [3, 3, 0, 0, 1, 3]
  };

  function midiFromPitch(pitch) {
    const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(String(pitch || "").trim());
    if (!match) return null;
    const letter = match[1].toUpperCase();
    const accidental = match[2] === "b" ? -1 : match[2] === "#" ? 1 : 0;
    const octave = Number(match[3]);
    if (!Number.isFinite(octave)) return null;
    const midi = (octave + 1) * 12 + PC_BY_LETTER[letter] + accidental;
    return midi >= 0 && midi <= 127 ? midi : null;
  }

  function pitchFromMidi(midi) {
    const value = Math.round(Number(midi));
    if (!Number.isFinite(value)) return "";
    return `${NOTE_NAMES[((value % 12) + 12) % 12]}${Math.floor(value / 12) - 1}`;
  }

  function normalizeTuning(tuning) {
    return GUITAR_TUNINGS[tuning] ? tuning : (GUITAR_TUNINGS[String(tuning || "").toLowerCase()] ? String(tuning).toLowerCase() : "standard");
  }

  function normalizeCapo(capo) {
    const value = Number(capo);
    return Number.isFinite(value) ? Math.max(0, Math.min(12, Math.round(value))) : 0;
  }

  function guitarOpenMidis(tuning = "standard", capo = 0) {
    const key = normalizeTuning(tuning);
    const offset = normalizeCapo(capo);
    return GUITAR_TUNINGS[key].strings.map(midi => midi + offset);
  }

  function rangeFor(instrument, options = {}) {
    if (instrument === "Guitar") {
      const capo = normalizeCapo(options.capo);
      return [RANGES.Guitar[0] + capo, RANGES.Guitar[1] + capo];
    }
    return (RANGES[instrument] || RANGES.Other).slice();
  }

  function guitarNotePosition(midi, options = {}) {
    const value = Math.round(Number(midi));
    if (!Number.isFinite(value) || value < 0 || value > 127) return null;
    const maxFret = Number.isFinite(Number(options.maxFret)) ? Number(options.maxFret) : 24;
    const openMidis = guitarOpenMidis(options.tuning, options.capo);
    let best = null;
    openMidis.forEach((openMidi, index) => {
      const fret = value - openMidi;
      if (fret < 0 || fret > maxFret) return;
      const stringNumber = 6 - index;
      const score = fret + index * 0.12;
      if (!best || score < best.score) best = { score, string: stringNumber, stringIndex: index, fret, midi: value };
    });
    return best ? { string: best.string, stringIndex: best.stringIndex, fret: best.fret, midi: value } : null;
  }

  function parseChordShape(chord) {
    if (chord && typeof chord === "object") {
      if (Array.isArray(chord.pcs) && chord.pcs.length) {
        const rootPc = Number.isFinite(Number(chord.rootPc)) ? Number(chord.rootPc) : Number(chord.root);
        return { name: String(chord.name || ""), rootPc: ((rootPc % 12) + 12) % 12, pcs: chord.pcs.map(pc => ((Number(pc) % 12) + 12) % 12) };
      }
      if (chord.name) return parseChordShape(chord.name);
    }
    const raw = String(chord || "").trim().replace(/♯/g, "#").replace(/♭/g, "b");
    const match = /^([A-Ga-g])([#b]?)(.*)$/.exec(raw);
    if (!match) return null;
    const accidental = match[2] === "b" ? -1 : match[2] === "#" ? 1 : 0;
    const rootPc = ((PC_BY_LETTER[match[1].toUpperCase()] + accidental) % 12 + 12) % 12;
    const rawSuffix = match[3].trim();
    const suffix = rawSuffix === "M7" ? "maj7" : rawSuffix.toLowerCase();
    const intervals = CHORD_INTERVALS[suffix];
    if (!intervals) return null;
    return { name: raw, key: `${match[1].toUpperCase()}${match[2]}${suffix}`, rootPc, suffix, pcs: intervals.map(interval => (rootPc + interval) % 12) };
  }

  const shapeCache = new Map();

  function buildGuitarChordShape(chord, options = {}) {
    const parsed = parseChordShape(chord);
    if (!parsed) return null;
    const tuning = normalizeTuning(options.tuning);
    const capo = normalizeCapo(options.capo);
    const cacheKey = `${parsed.name}|${parsed.rootPc}|${parsed.pcs.join(",")}|${tuning}|${capo}`;
    if (shapeCache.has(cacheKey)) return shapeCache.get(cacheKey);
    const openMidis = guitarOpenMidis(tuning, capo);
    const required = new Set(parsed.pcs);
    const canonical = tuning === "standard" && capo === 0 && parsed.key ? CANONICAL_SHAPES[parsed.key] : null;
    if (canonical) {
      const positiveFrets = [...new Set(canonical.filter(fret => fret > 0))].sort((a, b) => a - b);
      const fingers = canonical.map(fret => fret < 0 ? -1 : fret === 0 ? 0 : Math.min(4, positiveFrets.indexOf(fret) + 1));
      const fretted = canonical.filter(fret => fret > 0);
      const shape = {
        name: parsed.name,
        frets: canonical.slice(),
        fingers,
        startFret: Math.max(1, Math.min(...fretted)),
        span: Math.max(...fretted) - Math.min(...fretted),
        pcs: parsed.pcs,
        rootPc: parsed.rootPc,
        tuning,
        capo,
        found: true
      };
      shapeCache.set(cacheKey, shape);
      return shape;
    }
    const maxFret = 12;
    const choices = openMidis.map(openMidi => {
      const list = [{ fret: -1, pc: -1 }];
      for (let fret = 0; fret <= maxFret; fret++) {
        const pc = (openMidi + fret) % 12;
        if (required.has(pc)) list.push({ fret, pc });
      }
      return list;
    });
    const minSounding = Math.min(4, required.size + 1);
    let best = null;
    const frets = new Array(6).fill(-1);
    function check() {
      const sounding = [];
      for (let index = 0; index < 6; index++) {
        if (frets[index] < 0) continue;
        sounding.push({ index, fret: frets[index], midi: openMidis[index] + frets[index], pc: (openMidis[index] + frets[index]) % 12 });
      }
      if (sounding.length < minSounding) return;
      const present = new Set(sounding.map(item => item.pc));
      for (const pc of required) if (!present.has(pc)) return;
      const lowest = sounding[0];
      if (lowest.pc !== parsed.rootPc) return;
      const positive = sounding.map(item => item.fret).filter(fret => fret > 0);
      const minPositive = positive.length ? Math.min(...positive) : 0;
      const maxPositive = positive.length ? Math.max(...positive) : 0;
      const startFret = Math.max(1, minPositive);
      const span = maxPositive - minPositive;
      if (span > 4) return;
      const openCount = sounding.filter(item => item.fret === 0).length;
      const muted = 6 - sounding.length;
      const rootCount = sounding.filter(item => item.pc === parsed.rootPc).length;
      let score = sounding.length * 0.95 + openCount * 0.30 + 1.0 + (rootCount > 1 ? 0.15 : 0);
      score -= startFret * 0.72 + span * 0.32 + muted * 0.06;
      if (sounding.length === 6) score += 0.10;
      if (!best || score > best.score) best = { score, frets: frets.slice(), sounding, startFret, span };
    }
    function walk(index) {
      if (index === 6) { check(); return; }
      for (const option of choices[index]) {
        frets[index] = option.fret;
        walk(index + 1);
      }
    }
    walk(0);
    if (!best) {
      const fallback = { name: parsed.name, frets: [-1, -1, -1, -1, -1, -1], fingers: [-1, -1, -1, -1, -1, -1], startFret: 1, pcs: parsed.pcs, rootPc: parsed.rootPc, tuning, capo, found: false };
      shapeCache.set(cacheKey, fallback);
      return fallback;
    }
    const positiveFrets = [...new Set(best.frets.filter(fret => fret > 0))].sort((a, b) => a - b);
    const fingers = best.frets.map(fret => {
      if (fret < 0) return -1;
      if (fret === 0) return 0;
      return Math.min(4, positiveFrets.indexOf(fret) + 1);
    });
    const shape = {
      name: parsed.name,
      frets: best.frets,
      fingers,
      startFret: best.startFret,
      span: best.span,
      pcs: parsed.pcs,
      rootPc: parsed.rootPc,
      tuning,
      capo,
      found: true
    };
    shapeCache.set(cacheKey, shape);
    return shape;
  }

  function violinNotePosition(midi) {
    const value = Math.round(Number(midi));
    if (!Number.isFinite(value) || value < 55 || value > 103) return null;
    const firstPositionFingers = [0, 1, 1, 2, 2, 3, 3, 4, 4, 4];
    const first = [];
    const higher = [];
    VIOLIN_STRINGS.forEach((string, index) => {
      const offset = value - string.open;
      if (offset < 0) return;
      if (offset <= 9) {
        first.push({ score: offset + index * 0.05, string: string.name, stringNumber: string.number, finger: firstPositionFingers[offset], position: 1, midi: value });
      } else if (offset <= 27) {
        const position = Math.max(2, Math.round((offset - 7) / 2) + 1);
        const lowFingerNote = Math.max(0, (position - 1) * 2 - 1);
        const finger = 1 + Math.max(0, Math.min(3, Math.floor((offset - lowFingerNote) / 2)));
        higher.push({ score: offset + index * 0.05, string: string.name, stringNumber: string.number, finger, position, midi: value });
      }
    });
    const pool = first.length ? first : higher;
    if (!pool.length) return null;
    pool.sort((a, b) => a.score - b.score);
    const best = pool[0];
    return { string: best.string, stringNumber: best.stringNumber, finger: best.finger, position: best.position, midi: value };
  }

  function ordinal(value) {
    const number = Number(value) || 1;
    const mod100 = number % 100;
    const suffix = mod100 >= 10 && mod100 <= 20 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[number % 10] || "th");
    return `${number}${suffix}`;
  }

  function violinLabel(position) {
    if (!position) return "Outside the violin range";
    const finger = position.finger === 0 ? "open" : `finger ${position.finger}`;
    return `${position.string} string · ${finger} · ${ordinal(position.position)} position`;
  }

  function fluteLabel(tokens) {
    const left = tokens.filter(token => ["L1", "L2", "L3"].includes(token));
    const right = tokens.filter(token => ["R1", "R2", "R3"].includes(token));
    const extra = tokens.filter(token => !["T", "L1", "L2", "L3", "R1", "R2", "R3"].includes(token));
    const parts = [];
    const upper = `${tokens.includes("T") ? "T " : ""}${left.join(" ")}`.trim();
    if (upper) parts.push(upper);
    if (right.length) parts.push(right.join(" "));
    let label = parts.length ? parts.join(" | ") : "";
    if (extra.length) {
      const joined = extra.map(token => (["C", "C#"].includes(token) ? `low ${token}` : token)).join(" + ");
      label = label ? `${label} + ${joined}` : joined;
    }
    return label;
  }

  function fluteFingering(midi) {
    const value = Math.round(Number(midi));
    if (!Number.isFinite(value) || value < 60 || value > 96) return null;
    const tokens = FLUTE_SPECIAL[value] ? FLUTE_SPECIAL[value].slice() : FLUTE_BASE[((value % 12) + 12) % 12].slice();
    return {
      midi: value,
      pitch: `${FLUTE_PITCH_NAMES[((value % 12) + 12) % 12]}${Math.floor(value / 12) - 1}`,
      keys: tokens,
      label: fluteLabel(tokens)
    };
  }

  function instrumentNoteInfo(instrument, midiOrNote, options = {}) {
    const midi = typeof midiOrNote === "object" && midiOrNote !== null ? midiFromPitch(midiOrNote.pitch) : Math.round(Number(midiOrNote));
    if (!Number.isFinite(midi)) return { instrument, label: "", string: "", fret: null, finger: "", position: null, keys: [] };
    if (instrument === "Guitar") {
      const position = guitarNotePosition(midi, options);
      return {
        instrument,
        label: position ? `String ${position.string} · fret ${position.fret}` : "Outside the guitar range",
        string: position ? String(position.string) : "",
        fret: position ? position.fret : null,
        finger: position ? (position.fret === 0 ? 0 : 1 + ((position.fret - 1) % 4)) : "",
        position: null,
        keys: []
      };
    }
    if (instrument === "Violin") {
      const position = violinNotePosition(midi);
      return {
        instrument,
        label: violinLabel(position),
        string: position ? position.string : "",
        fret: null,
        finger: position ? position.finger : "",
        position: position ? position.position : null,
        keys: []
      };
    }
    if (instrument === "Flute") {
      const fingering = fluteFingering(midi);
      return {
        instrument,
        label: fingering ? fingering.label : "Outside the flute range",
        string: "",
        fret: null,
        finger: "",
        position: null,
        keys: fingering ? fingering.keys : []
      };
    }
    return { instrument, label: "", string: "", fret: null, finger: "", position: null, keys: [] };
  }

  function annotateInstrumentNotes(instrument, notes, options = {}) {
    const list = Array.isArray(notes) ? notes : [];
    if (instrument === "Piano") return list.map(note => ({ ...note }));
    return list.map(note => {
      const copy = { ...note, finger: "", string: "", fret: null, position: null, instrumentFingering: "", fluteFingering: [] };
      const info = instrumentNoteInfo(instrument, note, options);
      copy.instrumentFingering = info.label;
      if (instrument === "Guitar") {
        copy.string = info.string;
        copy.fret = info.fret;
        copy.finger = info.finger;
      } else if (instrument === "Violin") {
        copy.string = info.string;
        copy.finger = info.finger;
        copy.position = info.position;
      } else if (instrument === "Flute") {
        copy.fluteFingering = info.keys.slice();
      }
      return copy;
    });
  }

  function beatsInBar(project) {
    const match = /^(\d+)\/(\d+)$/.exec(String(project?.meter || "4/4"));
    if (!match) return 4;
    const beats = Number(match[1]) * 4 / (Number(match[2]) || 4);
    return Number.isFinite(beats) && beats > 0 ? beats : 4;
  }

  function guitarTabMeasures(project, notes = [], options = {}) {
    const tuning = normalizeTuning(options.tuning);
    const capo = normalizeCapo(options.capo);
    const barBeats = beatsInBar(project);
    const allMeasures = [
      1,
      Number(project?.measureCount) || 1,
      ...(notes || []).map(note => Number(note.measure) || 1)
    ];
    const maxMeasure = Math.max(...allMeasures);
    const startMeasure = Math.max(1, Math.min(maxMeasure, Math.round(Number(options.startMeasure) || 1)));
    const endMeasure = Math.max(startMeasure, Math.min(maxMeasure, Math.round(Number(options.endMeasure) || maxMeasure)));
    const measures = [];
    for (let measure = startMeasure; measure <= endMeasure; measure++) {
      const groups = new Map();
      for (const note of notes || []) {
        if (Number(note.measure) !== measure) continue;
        const beat = Math.max(0, Math.min(barBeats - 0.0001, Number(note.beat) || 0));
        const key = beat.toFixed(4);
        if (!groups.has(key)) groups.set(key, { beat, entries: [] });
        const midi = midiFromPitch(note.pitch);
        const position = guitarNotePosition(midi, { tuning, capo });
        groups.get(key).entries.push({
          pitch: note.pitch,
          midi,
          string: position ? position.string : null,
          fret: position ? position.fret : null,
          outOfRange: !position
        });
      }
      const events = [...groups.values()]
        .sort((a, b) => a.beat - b.beat)
        .map(group => {
          const entries = group.entries
            .slice()
            .sort((a, b) => (a.string ?? 99) - (b.string ?? 99) || (a.fret ?? 99) - (b.fret ?? 99));
          return {
            beat: group.beat,
            left: 8 + Math.max(0, Math.min(1, group.beat / barBeats)) * 84,
            entries
          };
        });
      measures.push({ measure, events });
    }
    return { tuning, capo, barBeats, startMeasure, endMeasure, measures };
  }

  function tuningLabel(tuning) {
    return GUITAR_TUNINGS[normalizeTuning(tuning)].label;
  }

  return Object.freeze({
    NOTE_NAMES,
    GUITAR_TUNINGS,
    VIOLIN_STRINGS,
    RANGES,
    ANALYSIS_INSTRUMENTS,
    FLUTE_KEYS,
    midiFromPitch,
    pitchFromMidi,
    normalizeTuning,
    normalizeCapo,
    guitarOpenMidis,
    rangeFor,
    guitarNotePosition,
    parseChordShape,
    buildGuitarChordShape,
    violinNotePosition,
    violinLabel,
    ordinal,
    fluteFingering,
    fluteLabel,
    instrumentNoteInfo,
    annotateInstrumentNotes,
    beatsInBar,
    guitarTabMeasures,
    tuningLabel
  });
});
