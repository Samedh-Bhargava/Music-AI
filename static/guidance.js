(function (root, factory) {
  const isNode = typeof module !== "undefined" && module.exports;
  const practice = isNode ? require("./practice") : root.SonoraPractice;
  const instruments = isNode ? require("./instruments") : root.SonoraInstruments;
  const guidance = factory(practice, instruments);
  if (isNode) module.exports = guidance;
  root.SonoraGuidance = guidance;
})(globalThis, function (practice, instruments) {
  "use strict";

  const FINGER_NAMES = { 1: "thumb", 2: "index", 3: "middle", 4: "ring", 5: "little" };
  const GUITAR_FINGER_NAMES = { 1: "index", 2: "middle", 3: "ring", 4: "little" };
  const VIOLIN_FINGER_NAMES = { 1: "index", 2: "middle", 3: "ring", 4: "little" };
  const FLUTE_KEY_LABELS = {
    T: "left thumb",
    L1: "left index finger",
    L2: "left middle finger",
    L3: "left ring finger",
    "G#": "left little finger on the G-sharp key",
    R1: "right index finger",
    R2: "right middle finger",
    R3: "right ring finger",
    Eb: "right little finger on the E-flat key",
    C: "right little finger on the low C key",
    "C#": "right little finger on the low C-sharp key"
  };
  // Semitone offsets for a five-finger piano hand, counted from the thumb.
  const FIVE_FINGER = [0, 2, 4, 5, 7];

  const pitchMidi = value => {
    if (value && typeof value === "object") return instruments.midiFromPitch(value.pitch);
    if (typeof value === "string") return instruments.midiFromPitch(value);
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? number : null;
  };

  const pitchFromMidi = midi => instruments.pitchFromMidi(midi);

  function pitchLabel(midi) {
    const pitch = pitchFromMidi(midi);
    if (!pitch) return "";
    return Number(midi) === 60 ? `${pitch} (middle C)` : pitch;
  }

  function beatsText(value) {
    const beats = Number(value) > 0 ? Number(value) : 1;
    if (beats === 0.5) return "half a beat";
    if (beats === 0.25) return "a quarter of a beat";
    if (Number.isInteger(beats)) return `${beats} beat${beats === 1 ? "" : "s"}`;
    return `${beats} beats`;
  }

  function actionInfo(note) {
    const item = note || {};
    const duration = Number(item.duration) > 0 ? Number(item.duration) : 1;
    const arts = Array.isArray(item.articulations) ? item.articulations : [];
    const tied = (Array.isArray(item.ties) && item.ties.length > 0) || item.tie === true;
    const fermata = item.fermata === true || arts.includes("fermata");
    const tenuto = arts.includes("tenuto") || arts.includes("detached-legato");
    const staccato = arts.includes("staccato") || arts.includes("staccatissimo");
    const holdBeats = fermata ? Math.max(duration, 2) : duration;
    const hold = !staccato && (tied || tenuto || fermata || duration >= 1.5);
    if (hold) {
      const why = tied ? " and keep it down into the next note" : tenuto ? " for the full value" : fermata ? " and pause before you go on" : "";
      return { action: "hold", label: "HOLD", beats: holdBeats, text: `Hold for ${beatsText(holdBeats)}${why}.` };
    }
    if (staccato) {
      return { action: "press", label: "PRESS", beats: duration, text: "Press and release at once. Play it short and detached." };
    }
    return { action: "press", label: "PRESS", beats: duration, text: `Press, then release after ${beatsText(duration)}.` };
  }

  function pianoContext(midi, hand, finger, allNotes) {
    const explicit = Number(finger);
    let thumbMidi = null;
    if (Number.isFinite(explicit) && explicit >= 1 && explicit <= 5) {
      const step = FIVE_FINGER[Math.round(explicit) - 1];
      thumbMidi = hand === "L" ? midi + step : midi - step;
    }
    if (thumbMidi == null) {
      const handNotes = (Array.isArray(allNotes) ? allNotes : [])
        .filter(note => (note.hand === "L" ? "L" : "R") === hand)
        .map(note => pitchMidi(note))
        .filter(value => value != null);
      if (handNotes.length) thumbMidi = hand === "L" ? Math.max(...handNotes) : Math.min(...handNotes);
      else thumbMidi = midi;
    }
    let resolvedFinger = Number.isFinite(explicit) && explicit >= 1 && explicit <= 5 ? Math.round(explicit) : null;
    if (resolvedFinger == null) {
      const offset = hand === "L" ? thumbMidi - midi : midi - thumbMidi;
      let best = 0;
      let bestGap = Infinity;
      FIVE_FINGER.forEach((value, index) => {
        const gap = Math.abs(value - offset);
        if (gap < bestGap) { bestGap = gap; best = index; }
      });
      resolvedFinger = best + 1;
    }
    return { finger: resolvedFinger, thumbMidi };
  }

  function describeNote(instrument, input, options = {}) {
    const midi = pitchMidi(input);
    const note = input && typeof input === "object" ? input : {};
    if (midi == null) {
      return { midi: null, pitch: "", pitchLabel: "", target: "", fingerText: "", handText: "", short: "", action: "press", actionLabel: "PRESS", actionText: "", beats: 1 };
    }
    const pitch = pitchFromMidi(midi);
    const action = actionInfo(note);
    const base = {
      midi, pitch, pitchLabel: pitchLabel(midi), action: action.action, actionLabel: action.label,
      actionText: action.text, beats: action.beats
    };
    if (instrument === "Guitar") {
      const capo = instruments.normalizeCapo(options.capo);
      const tuning = instruments.normalizeTuning(options.tuning);
      const info = instruments.instrumentNoteInfo("Guitar", midi, { tuning, capo });
      if (!info.string) {
        return { ...base, target: `No guitar position for ${pitch}`, fingerText: "", handText: "Choose another octave or tuning.", short: "out of range" };
      }
      const fret = info.fret;
      const openText = fret === 0
        ? `Open string ${info.string}${capo ? ` (open against the capo on fret ${capo})` : ""}`
        : `String ${info.string}, fret ${fret}${capo ? ` with capo on fret ${capo}` : ""}`;
      return {
        ...base,
        target: `${openText} · sounds ${pitch}`,
        fingerText: fret === 0
          ? "No left-hand finger: pluck the open string"
          : `Finger ${info.finger} (${GUITAR_FINGER_NAMES[info.finger] || "finger"}) of the left hand`,
        handText: `Left hand on the neck, thumb behind the neck · ${instruments.tuningLabel(tuning)}${capo ? ` · capo on fret ${capo}` : " · no capo"}`,
        short: `S${info.string} f${fret}${capo ? ` c${capo}` : ""}`
      };
    }
    if (instrument === "Violin") {
      const position = instruments.violinNotePosition(midi);
      if (!position) {
        return { ...base, target: `No violin position for ${pitch}`, fingerText: "", handText: "Choose another octave.", short: "out of range" };
      }
      const open = position.finger === 0;
      return {
        ...base,
        target: `${position.string} string, ${open ? "open string" : `finger ${position.finger} (${VIOLIN_FINGER_NAMES[position.finger] || "finger"})`} · sounds ${pitch}`,
        fingerText: open ? "No left-hand finger: play the open string" : `Finger ${position.finger} (${VIOLIN_FINGER_NAMES[position.finger] || "finger"}) of the left hand`,
        handText: `Left hand in ${instruments.ordinal(position.position)} position, thumb on the neck`,
        short: `${position.string} ${open ? "open" : `f${position.finger}`}`
      };
    }
    if (instrument === "Flute") {
      const fingering = instruments.fluteFingering(midi);
      if (!fingering) {
        return { ...base, target: `No flute keys for ${pitch}`, fingerText: "", handText: "Choose another octave.", short: "out of range" };
      }
      const labels = fingering.keys.map(key => FLUTE_KEY_LABELS[key] || key);
      return {
        ...base,
        target: `Flute keys: ${fingering.label} · sounds ${pitch}`,
        fingerText: `Cover these keys: ${labels.join(", ")}`,
        handText: "Hold the flute with both hands: left hand on the left keys, right hand on the right keys",
        short: fingering.label
      };
    }
    const hand = note.hand === "L" ? "L" : "R";
    const handName = hand === "L" ? "left hand" : "right hand";
    const context = pianoContext(midi, hand, note.finger, options.allNotes);
    const thumbMidi = context.thumbMidi;
    const littleMidi = hand === "L" ? thumbMidi - 7 : thumbMidi + 7;
    const finger = context.finger;
    return {
      ...base,
      target: `Key ${pitchLabel(midi)}`,
      fingerText: `Finger ${finger} (${FINGER_NAMES[finger]}) of the ${handName}`,
      handText: `${hand === "L" ? "Left" : "Right"} hand: thumb on ${pitchLabel(thumbMidi)}, little finger on ${pitchLabel(littleMidi)}`,
      short: `${hand === "L" ? "LH" : "RH"} f${finger}`
    };
  }

  function describeStep(instrument, step, options = {}) {
    const source = step || {};
    const midis = Array.isArray(source.midis) && source.midis.length
      ? source.midis.map(value => Math.round(Number(value))).filter(value => Number.isFinite(value))
      : (Array.isArray(source.pitches) ? source.pitches.map(pitchMidi).filter(value => value != null) : []);
    const stepNotes = Array.isArray(source.notes) ? source.notes : [];
    const items = midis.map((midi, index) => {
      const note = stepNotes[index] && pitchMidi(stepNotes[index]) === midi
        ? stepNotes[index]
        : (stepNotes.find(note => pitchMidi(note) === midi) || { pitch: pitchFromMidi(midi), duration: source.duration, hand: source.hand || options.hand });
      return { ...describeNote(instrument, { ...note, pitch: pitchFromMidi(midi) }, { ...options, hand: note.hand || options.hand }), position: index + 1 };
    });
    const chord = items.length > 1;
    if (!items.length) {
      return { pitches: [], items: [], chord: false, action: "press", actionLabel: "PRESS", actionText: "There is no note here.", beats: 1, title: "" };
    }
    const holdBeats = Math.max(...items.map(item => item.beats || 1));
    const hold = items.some(item => item.action === "hold");
    let actionLabel = items[0].actionLabel;
    let actionText = items[0].actionText;
    if (chord) {
      actionLabel = hold ? "HOLD CHORD" : "PRESS CHORD";
      actionText = hold
        ? `Press all ${items.length} notes together and hold for ${beatsText(holdBeats)}.`
        : `Press all ${items.length} notes together, then release after ${beatsText(holdBeats)}.`;
    }
    return {
      pitches: items.map(item => item.pitch),
      items,
      chord,
      action: hold ? "hold" : "press",
      actionLabel,
      actionText,
      beats: holdBeats,
      title: items.map(item => item.pitch).join(" + ")
    };
  }

  function describeChord(instrument, chord, options = {}) {
    const rootPc = Number.isFinite(Number(chord?.rootPc)) ? Number(chord.rootPc) : 0;
    const intervals = Array.isArray(chord?.intervals) ? chord.intervals : [0, 4, 7];
    const midis = intervals.map(interval => 60 + (((rootPc + Number(interval)) % 12) + 12) % 12).sort((a, b) => a - b);
    const info = describeStep(instrument, { midis, duration: 1, notes: midis.map(midi => ({ pitch: pitchFromMidi(midi), duration: 1, hand: "R" })) }, options);
    return { ...info, chordName: String(chord?.name || "") };
  }

  function nextUp(instrument, steps, currentIndex, options = {}) {
    const list = Array.isArray(steps) ? steps : [];
    const start = Math.max(0, Math.min(list.length, Math.round(Number(currentIndex) || 0)));
    const count = Math.max(1, Math.round(Number(options.count) || 6));
    const result = [];
    for (let index = start; index < Math.min(list.length, start + count); index++) {
      const info = describeStep(instrument, list[index], options);
      const offset = index - start;
      const hints = [...new Set(info.items.map(item => item.short).filter(Boolean))];
      result.push({
        number: index + 1,
        offset,
        current: offset === 0,
        state: offset === 0 ? "current" : "future",
        label: info.title || "—",
        hint: hints.slice(0, 3).join(" + ") + (info.items.length > 3 ? ` +${info.items.length - 3}` : ""),
        action: info.action,
        actionLabel: info.actionLabel,
        pitches: info.pitches,
        opacity: offset === 0 ? 1 : Math.max(0.25, 0.8 - offset * 0.12)
      });
    }
    return result;
  }

  function orderNumbers(notes) {
    const sorted = (Array.isArray(notes) ? notes : [])
      .filter(note => note && pitchMidi(note) != null)
      .slice()
      .sort((a, b) => (Number(a.measure) || 1) - (Number(b.measure) || 1)
        || (Number(a.beat) || 0) - (Number(b.beat) || 0)
        || pitchMidi(a) - pitchMidi(b));
    const map = {};
    let order = 0;
    let lastKey = "";
    for (const note of sorted) {
      const key = `${Number(note.measure) || 1}:${(Number(note.beat) || 0).toFixed(4)}`;
      if (key !== lastKey) { order += 1; lastKey = key; }
      map[note.id] = order;
    }
    return map;
  }

  return Object.freeze({
    FINGER_NAMES,
    GUITAR_FINGER_NAMES,
    VIOLIN_FINGER_NAMES,
    FLUTE_KEY_LABELS,
    beatsText,
    actionInfo,
    describeNote,
    describeStep,
    describeChord,
    nextUp,
    orderNumbers
  });
});
