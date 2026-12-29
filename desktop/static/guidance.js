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
  const SECOND_NAMES = {
    1: "minor 2nd", 2: "major 2nd", 3: "minor 3rd", 4: "major 3rd", 5: "perfect 4th",
    6: "tritone", 7: "perfect 5th", 8: "minor 6th", 9: "major 6th", 10: "minor 7th",
    11: "major 7th", 12: "one octave", 13: "minor 9th", 14: "major 9th", 15: "minor 10th",
    16: "major 10th", 17: "perfect 11th", 18: "augmented 11th", 19: "perfect 12th",
    20: "minor 13th", 21: "major 13th", 22: "minor 14th", 23: "major 14th", 24: "two octaves"
  };
  const PC_DISPLAY = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const CHORD_QUALITIES = [
    { label: "major", intervals: [0, 4, 7] },
    { label: "minor", intervals: [0, 3, 7] },
    { label: "diminished", intervals: [0, 3, 6] },
    { label: "augmented", intervals: [0, 4, 8] },
    { label: "suspended 2nd", intervals: [0, 2, 7] },
    { label: "suspended 4th", intervals: [0, 5, 7] },
    { label: "dominant 7th", intervals: [0, 4, 7, 10] },
    { label: "major 7th", intervals: [0, 4, 7, 11] },
    { label: "minor 7th", intervals: [0, 3, 7, 10] },
    { label: "half-diminished 7th", intervals: [0, 3, 6, 10] },
    { label: "diminished 7th", intervals: [0, 3, 6, 9] },
    { label: "minor major 7th", intervals: [0, 3, 7, 11] },
    { label: "major 6th", intervals: [0, 4, 7, 9] },
    { label: "minor 6th", intervals: [0, 3, 7, 9] }
  ];
  const VERBS = {
    Piano: {
      first: "Press", holdWord: "Hold", keep: "keep the key down", release: "release the key",
      doNotAgain: "Do not press again.", labelPress: "PRESS", labelHold: "HOLD",
      chordHold: "HOLD CHORD", chordPress: "PRESS CHORD", chordNoun: "keys", chordRelease: "release",
      togetherHold: n => `Press all ${n} keys together and hold`, togetherPress: n => `Press all ${n} keys together, then release`,
      short: "Press and release at once. Play it short and detached.",
      hold: beatsText => `Hold for ${beatsText}`,
      press: beatsText => `Press, then release after ${beatsText}`
    },
    Guitar: {
      first: "Pluck", holdWord: "Hold", keep: "keep the string ringing", release: "damp the string",
      doNotAgain: "Do not pluck again.", labelPress: "PLUCK", labelHold: "SUSTAIN",
      chordHold: "SUSTAIN CHORD", chordPress: "STRUM", chordNoun: "strings", chordRelease: "damp",
      togetherHold: n => `Strum all ${n} strings together and hold`, togetherPress: n => `Strum all ${n} strings together, then damp`,
      short: "Pluck and mute at once. Play it short and detached.",
      hold: beatsText => `Pluck and let the string ring for ${beatsText}`,
      press: beatsText => `Pluck, then damp after ${beatsText}`
    },
    Violin: {
      first: "Bow", holdWord: "Hold", keep: "keep the bow moving on the string", release: "stop the bow",
      doNotAgain: "Do not start a new bow stroke.", labelPress: "BOW", labelHold: "SUSTAIN",
      chordHold: "SUSTAIN", chordPress: "PLAY", chordNoun: "strings", chordRelease: "release",
      togetherHold: n => n >= 4 ? `Roll across all ${n} strings from the lowest string to the highest and hold` : `Play all ${n} strings together as a ${stopName(n)} and hold`,
      togetherPress: n => n >= 4 ? `Roll across all ${n} strings from the lowest string to the highest, then stop the bow` : `Play all ${n} strings together as a ${stopName(n)}, then stop the bow`,
      short: "Short detached bow stroke.",
      hold: beatsText => `Bow and sustain for ${beatsText}`,
      press: beatsText => `Bow, then stop after ${beatsText}`
    },
    Flute: {
      first: "Tongue", holdWord: "Hold", keep: "keep blowing", release: "stop the airstream",
      doNotAgain: "Do not tongue again.", labelPress: "TONGUE", labelHold: "SUSTAIN",
      chordHold: "SUSTAIN", chordPress: "PLAY", chordNoun: "notes", chordRelease: "release",
      togetherHold: n => `Play all ${n} notes together and hold`, togetherPress: n => `Play all ${n} notes together, then release`,
      short: "Tongue and release at once. Play it short and detached.",
      hold: beatsText => `Hold the note for ${beatsText}`,
      press: beatsText => `Tongue, then release after ${beatsText}`
    }
  };
  VERBS.Other = VERBS.Piano;

  function stopName(count) {
    if (count === 2) return "double stop";
    if (count === 3) return "triple stop";
    return "chord";
  }

  function capitalize(text) {
    const value = String(text || "");
    return value ? value[0].toUpperCase() + value.slice(1) : value;
  }

  const pitchMidi = value => {
    if (value && typeof value === "object") return instruments.midiFromPitch(value.pitch);
    if (typeof value === "string") return instruments.midiFromPitch(value);
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? number : null;
  };

  const pitchFromMidi = midi => instruments.pitchFromMidi(midi);

  function parseWrittenPitch(pitch) {
    const match = /^([A-Ga-g])([#b♯♭]?)(-?\d+)$/.exec(String(pitch || "").trim());
    if (!match) return null;
    const accidental = match[2] === "#" || match[2] === "♯" ? "#" : (match[2] === "b" || match[2] === "♭") ? "b" : "";
    return { letter: match[1].toUpperCase(), accidental, octave: Number(match[3]) };
  }

  function pitchSymbol(pitch) {
    const parsed = parseWrittenPitch(pitch);
    if (!parsed) return String(pitch || "");
    return `${parsed.letter}${parsed.accidental === "#" ? "♯" : parsed.accidental === "b" ? "♭" : ""}${parsed.octave}`;
  }

  function pitchSpoken(pitch) {
    const parsed = parseWrittenPitch(pitch);
    if (!parsed) return String(pitch || "");
    const accidental = parsed.accidental === "#" ? " sharp" : parsed.accidental === "b" ? " flat" : "";
    return `${parsed.letter}${accidental} ${parsed.octave}`;
  }

  function pitchLabel(midi, written) {
    const raw = written && pitchMidi(written) === Number(midi) ? String(written).trim() : pitchFromMidi(midi);
    const parsed = parseWrittenPitch(raw);
    const symbol = parsed ? pitchSymbol(raw) : raw;
    let label = symbol;
    if (parsed && parsed.accidental) label = `${symbol} (${pitchSpoken(raw)})`;
    if (Number(midi) === 60) label = `${label} (middle C)`;
    return label;
  }

  function pitchInfo(midi, written) {
    const raw = written && pitchMidi(written) === Number(midi) ? String(written).trim().replace(/♯/g, "#").replace(/♭/g, "b") : pitchFromMidi(midi);
    const symbol = pitchSymbol(raw);
    const spoken = pitchSpoken(raw);
    const parsed = parseWrittenPitch(raw);
    const soundLabel = parsed && parsed.accidental ? `${symbol} (${spoken})` : symbol;
    return {
      pitch: raw,
      pitchLabel: pitchLabel(midi, raw),
      pitchSymbol: symbol,
      spokenPitch: spoken,
      soundLabel,
      hasAccidental: Boolean(parsed && parsed.accidental)
    };
  }

  function beatsText(value) {
    const beats = Number(value) > 0 ? Number(value) : 1;
    if (beats === 0.5) return "half a beat";
    if (beats === 0.25) return "a quarter of a beat";
    if (Number.isInteger(beats)) return `${beats} beat${beats === 1 ? "" : "s"}`;
    return `${beats} beats`;
  }

  function secondsFor(beats, tempo) {
    const bpm = Number(tempo);
    if (!Number.isFinite(bpm) || bpm <= 0) return null;
    return Math.round((Number(beats) || 0) * 60 / bpm * 100) / 100;
  }

  function secondsText(beats, tempo) {
    const seconds = secondsFor(beats, tempo);
    if (seconds == null) return "";
    const bpm = Math.round(Number(tempo) * 100) / 100;
    const shown = seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1);
    return ` (${shown} s at ${bpm} bpm)`;
  }

  function beatsPhrase(beats, tempo) {
    return `${beatsText(beats)}${secondsText(beats, tempo)}`;
  }

  function tieSet(note) {
    const set = new Set((Array.isArray(note?.ties) ? note.ties : [])
      .filter(value => value === "start" || value === "stop" || value === "continue"));
    if (note?.tie === true) set.add("start");
    if (set.delete("continue")) { set.add("start"); set.add("stop"); }
    return set;
  }

  function actionInfo(note, instrument = "Piano", options = {}) {
    const item = note || {};
    const verbs = VERBS[instrument] || VERBS.Piano;
    const tempo = options.tempo;
    const duration = Number(item.duration) > 0 ? Number(item.duration) : 1;
    const arts = Array.isArray(item.articulations) ? item.articulations : [];
    const ties = tieSet(item);
    const tie = options.tie && typeof options.tie === "object" ? options.tie : null;
    const tieStart = ties.has("start");
    const tieStop = ties.has("stop");
    const tieState = tie ? (tie.state || "none")
      : (tieStart && tieStop ? "through" : tieStart ? "start" : tieStop ? "stop" : "none");
    const chainBeats = Number(tie?.holdBeats) > 0 ? Number(tie.holdBeats) : duration;
    const fromHereBeats = Number(tie?.fromHereBeats) > 0 ? Number(tie.fromHereBeats) : duration;
    const fermata = item.fermata === true || arts.includes("fermata");
    const tenuto = arts.includes("tenuto") || arts.includes("detached-legato");
    const staccato = arts.includes("staccato") || arts.includes("staccatissimo");
    const grace = item.grace === true;
    const base = { tieState, grace, beats: duration, seconds: secondsFor(duration, tempo) };

    if (grace) {
      return {
        ...base, action: "press", label: "GRACE",
        text: "Grace note: play very quickly right before the next note. Do not hold it."
      };
    }
    if (tieState === "stop") {
      const text = `Tied from the previous note: ${verbs.keep}. ${verbs.doNotAgain} After ${beatsPhrase(duration, tempo)}, ${verbs.release}.`;
      return { ...base, action: "hold", label: "KEEP HELD", text, seconds: secondsFor(duration, tempo) };
    }
    if (tieState === "through") {
      const text = `Tied through: ${verbs.keep}. ${verbs.doNotAgain} Hold ${beatsPhrase(fromHereBeats, tempo)} more to finish the tie.`;
      return { ...base, action: "hold", label: "KEEP HELD", beats: fromHereBeats, seconds: secondsFor(fromHereBeats, tempo), text };
    }
    if (tieState === "start") {
      const text = `${verbs.first} once, then ${verbs.keep} through the tie. Hold ${beatsPhrase(chainBeats, tempo)} in total.`;
      return { ...base, action: "hold", label: verbs.labelHold, beats: chainBeats, seconds: secondsFor(chainBeats, tempo), text };
    }
    if (staccato) {
      return { ...base, action: "press", label: verbs.labelPress, text: verbs.short };
    }
    if (tenuto) {
      const text = `${verbs.holdWord} for the full value: ${beatsPhrase(duration, tempo)}.`;
      return { ...base, action: "hold", label: verbs.labelHold, text };
    }
    if (fermata) {
      const holdBeats = Math.max(duration, 2);
      const text = `${verbs.holdWord} for ${beatsPhrase(holdBeats, tempo)} and pause before you go on.`;
      return { ...base, action: "hold", label: verbs.labelHold, beats: holdBeats, seconds: secondsFor(holdBeats, tempo), text };
    }
    if (duration >= 1.5) {
      const text = `${verbs.hold(beatsPhrase(duration, tempo))}.`;
      return { ...base, action: "hold", label: verbs.labelHold, text };
    }
    const text = `${verbs.press(beatsPhrase(duration, tempo))}.`;
    return { ...base, action: "press", label: verbs.labelPress, text };
  }

  function nearestFinger(midi, thumb, hand) {
    const offset = hand === "L" ? thumb - midi : midi - thumb;
    let best = 0;
    let bestGap = Infinity;
    FIVE_FINGER.forEach((value, index) => {
      const gap = Math.abs(value - offset);
      if (gap < bestGap || (gap === bestGap && value > FIVE_FINGER[best])) { bestGap = gap; best = index; }
    });
    return best + 1;
  }

  function fitsFiveFinger(thumb, midi, hand) {
    const offset = hand === "L" ? thumb - midi : midi - thumb;
    return offset >= 0 && offset <= 7;
  }

  function computeHandPosition(entries, hand, previousThumb = null) {
    const list = Array.isArray(entries) ? entries : [];
    if (!list.length) return null;
    const valid = list.filter(entry => Number.isFinite(Number(entry.finger)) && Number(entry.finger) >= 1 && Number(entry.finger) <= 5);
    let thumbMidi = null;
    if (valid.length) {
      const candidates = [...new Set(valid.map(entry => hand === "L"
        ? Number(entry.midi) + FIVE_FINGER[Math.round(Number(entry.finger)) - 1]
        : Number(entry.midi) - FIVE_FINGER[Math.round(Number(entry.finger)) - 1]))];
      let bestScore = -Infinity;
      for (const candidate of candidates) {
        const support = list.filter(entry => fitsFiveFinger(candidate, entry.midi, hand)).length;
        const distance = previousThumb == null ? 0 : Math.abs(candidate - previousThumb);
        const score = support * 100 - distance;
        if (score > bestScore) { bestScore = score; thumbMidi = candidate; }
      }
    } else if (previousThumb != null && list.every(entry => fitsFiveFinger(previousThumb, entry.midi, hand))) {
      thumbMidi = previousThumb;
    } else {
      thumbMidi = hand === "L" ? Math.max(...list.map(entry => Number(entry.midi))) : Math.min(...list.map(entry => Number(entry.midi)));
    }
    const fingers = list.map(entry => {
      const explicit = Number(entry.finger);
      return {
        midi: Number(entry.midi),
        finger: Number.isFinite(explicit) && explicit >= 1 && explicit <= 5 ? Math.round(explicit) : nearestFinger(entry.midi, thumbMidi, hand)
      };
    });
    return {
      hand,
      thumbMidi,
      littleMidi: hand === "L" ? thumbMidi - 7 : thumbMidi + 7,
      fingers
    };
  }

  function stepEntries(step, hand) {
    const source = step || {};
    const midis = Array.isArray(source.midis) && source.midis.length
      ? source.midis.map(value => Math.round(Number(value))).filter(value => Number.isFinite(value))
      : (Array.isArray(source.pitches) ? source.pitches.map(pitchMidi).filter(value => value != null) : []);
    const stepNotes = Array.isArray(source.notes) ? source.notes : [];
    const entries = [];
    midis.forEach((midi, index) => {
      const note = stepNotes[index] && pitchMidi(stepNotes[index]) === midi
        ? stepNotes[index]
        : (stepNotes.find(item => pitchMidi(item) === midi) || {});
      const noteHand = note.hand === "L" || note.hand === "R"
        ? note.hand
        : (source.hand === "L" || source.hand === "R" ? source.hand : "R");
      if (noteHand !== hand) return;
      entries.push({ midi, finger: note.finger });
    });
    return entries;
  }

  function analyzeHandPositions(steps) {
    const list = Array.isArray(steps) ? steps : [];
    const lastThumb = { R: null, L: null };
    return list.map(step => {
      const result = { R: null, L: null, moves: {} };
      for (const hand of ["R", "L"]) {
        const entries = stepEntries(step, hand);
        if (!entries.length) continue;
        const position = computeHandPosition(entries, hand, lastThumb[hand]);
        if (!position) continue;
        let moveText = "";
        if (lastThumb[hand] != null && lastThumb[hand] !== position.thumbMidi) {
          const diff = position.thumbMidi - lastThumb[hand];
          const direction = diff > 0 ? "up" : "down";
          const interval = SECOND_NAMES[Math.abs(diff)] || `${Math.abs(diff)} semitones`;
          moveText = `Move the ${hand === "L" ? "left" : "right"} hand ${direction} ${interval} before this note: thumb from ${pitchLabel(lastThumb[hand])} to ${pitchLabel(position.thumbMidi)}.`;
        }
        result[hand] = { ...position, moveText };
        result.moves[hand] = moveText;
        lastThumb[hand] = position.thumbMidi;
      }
      return result;
    });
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
      resolvedFinger = nearestFinger(midi, thumbMidi, hand);
    }
    return { finger: resolvedFinger, thumbMidi };
  }

  function fluteRegister(midi) {
    if (midi >= 84) return "third octave";
    if (midi >= 72) return "second octave";
    return "first octave";
  }

  function fluteRegisterText(midi) {
    const register = fluteRegister(midi);
    if (register === "third octave") return "third octave — high overblow, no separate octave key";
    if (register === "second octave") return "second octave — overblow, no separate octave key";
    return "first octave — no overblow, no separate octave key";
  }

  function violinBowText(note) {
    const arts = Array.isArray(note?.articulations) ? note.articulations : [];
    const raw = String(note?.bow || "").toLowerCase();
    if (raw === "up" || raw === "up-bow" || arts.includes("up-bow")) return "Up-bow.";
    if (raw === "down" || raw === "down-bow" || arts.includes("down-bow")) return "Down-bow.";
    return "Bow direction not marked.";
  }

  function describeNote(instrument, input, options = {}) {
    const kind = VERBS[instrument] ? instrument : "Other";
    const midi = pitchMidi(input);
    const note = input && typeof input === "object" ? input : {};
    if (midi == null) {
      return {
        midi: null, pitch: "", pitchLabel: "", pitchSymbol: "", spokenPitch: "", target: "",
        fingerText: "", handText: "", moveText: "", short: "", action: "press", actionLabel: "PRESS",
        actionText: "", beats: 1, seconds: null, durationText: beatsText(1), tieState: "none",
        grace: false, placement: null, bow: ""
      };
    }
    const display = pitchInfo(midi, note.pitch);
    const action = actionInfo({ ...note, pitch: display.pitch }, kind, options);
    const base = {
      midi, pitch: display.pitch, pitchLabel: display.pitchLabel, pitchSymbol: display.pitchSymbol,
      spokenPitch: display.spokenPitch, action: action.action, actionLabel: action.label,
      actionText: action.text, beats: action.beats, seconds: action.seconds,
      durationText: beatsPhrase(action.beats, options.tempo), tieState: action.tieState, grace: action.grace
    };
    if (instrument === "Guitar") {
      const capo = instruments.normalizeCapo(options.capo);
      const tuning = instruments.normalizeTuning(options.tuning);
      const hasPlacement = note.string !== "" && note.string != null && note.fret != null && Number.isFinite(Number(note.fret));
      const info = hasPlacement
        ? (() => {
            const stringNumber = Math.max(1, Math.min(6, Math.round(Number(note.string))));
            const fret = Math.max(0, Math.min(24, Math.round(Number(note.fret))));
            const givenFinger = Number(note.finger);
            return { string: String(stringNumber), fret, finger: fret === 0 ? 0 : (Number.isFinite(givenFinger) && givenFinger >= 1 && givenFinger <= 4 ? Math.round(givenFinger) : 1 + ((fret - 1) % 4)) };
          })()
        : instruments.instrumentNoteInfo("Guitar", midi, { tuning, capo });
      if (!info.string) {
        return { ...base, target: `No guitar position for ${display.pitchLabel}`, fingerText: "", handText: "Choose another octave or tuning.", moveText: "", short: "out of range", placement: null };
      }
      const fret = info.fret;
      const finger = fret === 0 ? 0 : info.finger;
      const openText = fret === 0
        ? `Open string ${info.string}${capo ? ` (open against the capo on fret ${capo})` : ""}`
        : `String ${info.string}, fret ${fret}${capo ? ` with capo on fret ${capo}` : ""}`;
      return {
        ...base,
        target: `${openText} · sounds ${display.soundLabel}`,
        fingerText: fret === 0
          ? "No left-hand finger: pluck the open string"
          : `Finger ${finger} (${GUITAR_FINGER_NAMES[finger] || "finger"}) of the left hand`,
        handText: `Left hand on the neck, thumb behind the neck · ${instruments.tuningLabel(tuning)}${capo ? ` · capo on fret ${capo}` : " · no capo"}`,
        moveText: "",
        short: `S${info.string} f${fret}${capo ? ` c${capo}` : ""}`,
        placement: { string: Number(info.string), fret, capo, finger, tuning }
      };
    }
    if (instrument === "Violin") {
      const position = instruments.violinNotePosition(midi);
      if (!position) {
        return { ...base, target: `No violin position for ${display.pitchLabel}`, fingerText: "", handText: "Choose another octave.", moveText: "", short: "out of range", placement: null };
      }
      const open = position.finger === 0;
      const bow = violinBowText(note);
      return {
        ...base,
        target: `${position.string} string, ${open ? "open string" : `finger ${position.finger} (${VIOLIN_FINGER_NAMES[position.finger] || "finger"})`} · sounds ${display.soundLabel}`,
        fingerText: open ? "No left-hand finger: play the open string" : `Finger ${position.finger} (${VIOLIN_FINGER_NAMES[position.finger] || "finger"}) of the left hand`,
        handText: `Left hand in ${instruments.ordinal(position.position)} position, thumb on the neck`,
        moveText: "",
        actionText: `${action.text} ${bow}`,
        short: `${position.string} ${open ? "open" : `f${position.finger}`}`,
        bow,
        placement: { string: position.string, finger: position.finger, position: position.position, open }
      };
    }
    if (instrument === "Flute") {
      const fingering = instruments.fluteFingering(midi);
      if (!fingering) {
        return { ...base, target: `No flute keys for ${display.pitchLabel}`, fingerText: "", handText: "Choose another octave.", moveText: "", short: "out of range", placement: null };
      }
      const labels = fingering.keys.map(key => FLUTE_KEY_LABELS[key] || key);
      const register = fluteRegisterText(midi);
      return {
        ...base,
        target: `Flute keys: ${fingering.label} · ${register} · sounds ${display.soundLabel}`,
        fingerText: labels.join(", "),
        handText: "Hold the flute with both hands: left hand on the left keys, right hand on the right keys",
        moveText: "",
        short: fingering.label,
        placement: { keys: fingering.keys.slice(), register: fluteRegister(midi), label: fingering.label }
      };
    }
    const hand = note.hand === "L" ? "L" : "R";
    const handName = hand === "L" ? "left hand" : "right hand";
    const stepPosition = options.handPosition && typeof options.handPosition === "object" ? options.handPosition[hand] : null;
    let finger = null;
    let thumbMidi = null;
    let moveText = "";
    if (stepPosition) {
      thumbMidi = stepPosition.thumbMidi;
      const found = (Array.isArray(stepPosition.fingers) ? stepPosition.fingers : []).find(entry => entry.midi === midi);
      if (Number.isFinite(Number(note.finger)) && Number(note.finger) >= 1 && Number(note.finger) <= 5) finger = Math.round(Number(note.finger));
      else if (found && Number.isFinite(Number(found.finger))) finger = found.finger;
      else finger = nearestFinger(midi, thumbMidi, hand);
      moveText = stepPosition.moveText || "";
    } else {
      const context = pianoContext(midi, hand, note.finger, options.allNotes);
      thumbMidi = context.thumbMidi;
      finger = context.finger;
    }
    const littleMidi = hand === "L" ? thumbMidi - 7 : thumbMidi + 7;
    const handText = `${hand === "L" ? "Left" : "Right"} hand: thumb on ${pitchLabel(thumbMidi)}, little finger on ${pitchLabel(littleMidi)} · finger ${finger} (${FINGER_NAMES[finger]}) on ${display.pitchLabel}`;
    return {
      ...base,
      target: `Key ${display.pitchLabel}`,
      fingerText: `Finger ${finger} (${FINGER_NAMES[finger]}) of the ${handName}`,
      handText,
      moveText,
      short: `${hand === "L" ? "LH" : "RH"} f${finger}`,
      placement: { midi, hand, finger, thumbMidi, littleMidi }
    };
  }

  function chordNameForMidis(midis) {
    const list = (Array.isArray(midis) ? midis : []).map(value => Math.round(Number(value))).filter(value => Number.isFinite(value));
    if (list.length < 2) return "";
    const pcs = [...new Set(list.map(value => ((value % 12) + 12) % 12))].sort((a, b) => a - b);
    if (pcs.length < 2) return "";
    const bassPc = ((Math.min(...list) % 12) + 12) % 12;
    const roots = [bassPc, ...pcs.filter(pc => pc !== bassPc)];
    for (const root of roots) {
      for (const quality of CHORD_QUALITIES) {
        const set = new Set(quality.intervals.map(interval => (root + interval) % 12));
        if (set.size !== pcs.length) continue;
        if (pcs.every(pc => set.has(pc))) {
          const name = `${PC_DISPLAY[root]} ${quality.label}`;
          return root === bassPc ? name : `${name} (${PC_DISPLAY[bassPc]} in the bass)`;
        }
      }
    }
    return "";
  }

  function describeStep(instrument, step, options = {}) {
    const kind = VERBS[instrument] ? instrument : "Other";
    const verbs = VERBS[kind];
    const source = step || {};
    const midis = Array.isArray(source.midis) && source.midis.length
      ? source.midis.map(value => Math.round(Number(value))).filter(value => Number.isFinite(value))
      : (Array.isArray(source.pitches) ? source.pitches.map(pitchMidi).filter(value => value != null) : []);
    const stepNotes = Array.isArray(source.notes) ? source.notes : [];
    const allSource = Array.isArray(options.allNotes) && options.allNotes.length
      ? [...options.allNotes, ...stepNotes]
      : stepNotes;
    const seen = new Set();
    const tieSource = allSource.filter(note => {
      if (!note) return false;
      if (note.id != null) {
        if (seen.has(note.id)) return false;
        seen.add(note.id);
        return true;
      }
      return true;
    });
    const tieMap = options.tieMap || analyzeTies(tieSource);
    const stepPosition = options.handPositions && Number.isInteger(options.stepIndex)
      ? options.handPositions[options.stepIndex]
      : null;
    const used = new Set();
    const items = midis.map((midi, index) => {
      let note = stepNotes[index] && pitchMidi(stepNotes[index]) === midi && !used.has(stepNotes[index])
        ? stepNotes[index]
        : stepNotes.find(candidate => pitchMidi(candidate) === midi && !used.has(candidate));
      if (!note) note = { pitch: pitchFromMidi(midi), duration: source.duration, hand: source.hand || options.hand };
      used.add(note);
      const hand = note.hand === "L" || note.hand === "R" ? note.hand : (options.hand === "L" || options.hand === "R" ? options.hand : "R");
      let finger = note.finger;
      if (kind !== "Guitar" && kind !== "Violin" && kind !== "Flute" && (finger === "" || finger == null) && stepPosition) {
        const pos = stepPosition[hand];
        const found = pos && (pos.fingers || []).find(entry => entry.midi === midi);
        if (found) finger = found.finger;
      }
      const tie = note.id != null ? tieMap[note.id] : null;
      const described = describeNote(kind, { ...note, hand, finger, pitch: note.pitch || pitchFromMidi(midi) }, {
        ...options,
        hand,
        tie,
        handPosition: stepPosition
      });
      return { ...described, position: index + 1 };
    });
    if (!items.length) {
      return { pitches: [], items: [], chord: false, chordName: "", action: "press", actionLabel: "PRESS", actionText: "There is no note here.", beats: 1, durationText: beatsText(1), title: "", measure: source.measure, beat: source.beat };
    }
    const shownMoves = new Set();
    for (const item of items) {
      const handKey = item.placement && item.placement.hand ? item.placement.hand : "";
      if (item.moveText) {
        if (shownMoves.has(handKey)) item.moveText = "";
        else shownMoves.add(handKey);
      }
    }
    const chord = items.length > 1;
    const holdBeats = Math.max(...items.map(item => item.beats || 1));
    const hold = items.some(item => item.action === "hold");
    const chordName = chord ? (String(options.chordName || "").trim() || chordNameForMidis(midis)) : "";
    let actionLabel = items[0].actionLabel;
    let actionText = items[0].actionText;
    if (chord && kind === "Flute") {
      const count = items.length;
      const durationMax = beatsPhrase(holdBeats, options.tempo);
      actionLabel = "ONE AT A TIME";
      const names = items.map(item => item.pitchSymbol || item.pitch).join(", ");
      actionText = `Flute plays one note at a time. Play these ${count} chord tones in order from lowest to highest: ${names}. Each lasts ${durationMax}.`;
    } else if (chord && kind === "Violin" && items.some((item, index) => item.placement?.string && items.findIndex(other => other.placement?.string === item.placement.string) !== index)) {
      const count = items.length;
      const durationMax = beatsPhrase(holdBeats, options.tempo);
      actionLabel = "ARPEGGIATE";
      const names = items.map(item => item.pitchSymbol || item.pitch).join(", ");
      actionText = `Play these ${count} chord tones one after another (arpeggiated), lowest to highest: ${names}. Each lasts ${durationMax}.`;
    } else if (chord) {
      const count = items.length;
      actionLabel = hold ? verbs.chordHold : verbs.chordPress;
      const durationMax = beatsPhrase(holdBeats, options.tempo);
      const allSame = items.every(item => item.action === items[0].action && Number(item.beats) === Number(items[0].beats));
      if (allSame) {
        actionText = hold
          ? `${verbs.togetherHold(count)} for ${durationMax}.`
          : `${verbs.togetherPress(count)} after ${durationMax}.`;
      } else {
        const clauses = items.map(item => item.action === "hold"
          ? `hold ${item.pitchSymbol} for ${beatsPhrase(item.beats, options.tempo)}`
          : `${verbs.chordRelease} ${item.pitchSymbol} after ${beatsPhrase(item.beats, options.tempo)}`);
        actionText = `${verbs.togetherPress(count).split(",")[0]}. Then ${clauses.join("; ")}.`;
      }
    }
    return {
      pitches: items.map(item => item.pitch),
      items,
      chord,
      chordName,
      action: hold ? "hold" : "press",
      actionLabel,
      actionText,
      beats: holdBeats,
      durationText: beatsPhrase(holdBeats, options.tempo),
      title: items.map(item => item.pitchSymbol || item.pitch).join(" + "),
      measure: source.measure,
      beat: source.beat
    };
  }

  function describeChord(instrument, chord, options = {}) {
    const rootPc = Number.isFinite(Number(chord?.rootPc)) ? Number(chord.rootPc) : 0;
    const intervals = Array.isArray(chord?.intervals) ? chord.intervals : [0, 4, 7];
    const midis = intervals.map(interval => 60 + (((rootPc + Number(interval)) % 12) + 12) % 12).sort((a, b) => a - b);
    const info = describeStep(instrument, { midis, duration: 1, notes: midis.map(midi => ({ pitch: pitchFromMidi(midi), duration: 1, hand: "R" })) }, { ...options, chordName: chord?.name || "" });
    return { ...info, chordName: String(chord?.name || info.chordName || "") };
  }

  function nextUp(instrument, steps, currentIndex, options = {}) {
    const list = Array.isArray(steps) ? steps : [];
    const start = Math.max(0, Math.min(list.length, Math.round(Number(currentIndex) || 0)));
    const count = Math.max(1, Math.round(Number(options.count) || 6));
    const result = [];
    for (let index = start; index < Math.min(list.length, start + count); index++) {
      const kind = typeof options.instrumentForStep === "function" ? (options.instrumentForStep(list[index]) || instrument) : instrument;
      const info = describeStep(kind, list[index], { ...options, stepIndex: index });
      const offset = index - start;
      const hints = [...new Set(info.items.map(item => item.short).filter(Boolean))];
      const moves = [...new Set(info.items.map(item => item.moveText).filter(Boolean))];
      const duration = info.durationText || beatsPhrase(info.beats, options.tempo);
      const detailParts = [];
      if (info.chordName) detailParts.push(info.chordName);
      detailParts.push(info.items.map(item => `${item.pitchSymbol || item.pitchLabel} (${item.short || item.actionLabel})`).join(" + "));
      detailParts.push(duration);
      result.push({
        number: index + 1,
        offset,
        current: offset === 0,
        state: offset === 0 ? "current" : "future",
        label: info.title || "—",
        hint: hints.slice(0, 3).join(" + ") + (info.items.length > 3 ? ` +${info.items.length - 3}` : ""),
        detail: detailParts.join(" · "),
        durationText: duration,
        moveText: moves.join(" "),
        action: info.action,
        actionLabel: info.actionLabel,
        pitches: info.pitches,
        measure: list[index]?.measure,
        beat: list[index]?.beat,
        opacity: offset === 0 ? 1 : Math.max(0.25, 0.8 - offset * 0.12)
      });
    }
    return result;
  }

  function orderNumbers(notes) {
    const sorted = (Array.isArray(notes) ? notes : [])
      .map((note, index) => ({ note, index }))
      .filter(({ note }) => note && pitchMidi(note) != null)
      .sort((a, b) => (Number(a.note.measure) || 1) - (Number(b.note.measure) || 1)
        || (Number(a.note.beat) || 0) - (Number(b.note.beat) || 0)
        || ((a.note.grace ? 0 : 1) - (b.note.grace ? 0 : 1))
        || a.index - b.index);
    const map = {};
    const openTieOrder = new Map();
    let order = 0;
    let lastKey = "";
    for (const { note, index } of sorted) {
      const measure = Number(note.measure) || 1;
      const beat = Number(note.beat) || 0;
      const ties = tieSet(note);
      const tieKey = `${note.hand === "L" ? "L" : "R"}|${note.voice || "1"}|${pitchMidi(note)}`;
      const tieOrder = ties.has("stop") && openTieOrder.has(tieKey) ? openTieOrder.get(tieKey) : null;
      if (tieOrder != null) {
        map[note.id] = tieOrder;
        if (!ties.has("start")) openTieOrder.delete(tieKey);
        continue;
      }
      const key = note.grace ? `g:${measure}:${beat.toFixed(4)}:${index}` : `${measure}:${beat.toFixed(4)}`;
      if (key !== lastKey) { order += 1; lastKey = key; }
      map[note.id] = order;
      if (ties.has("start")) openTieOrder.set(tieKey, order);
      else if (ties.has("stop")) openTieOrder.delete(tieKey);
    }
    return map;
  }

  function analyzeTies(notes) {
    const list = (Array.isArray(notes) ? notes : [])
      .map((note, index) => ({ note, index, midi: pitchMidi(note), measure: Number(note?.measure) || 1, beat: Number(note?.beat) || 0 }))
      .filter(item => item.midi != null)
      .sort((a, b) => a.measure - b.measure || a.beat - b.beat || a.index - b.index);
    const map = {};
    const open = new Map();
    const chains = [];
    for (const item of list) {
      const { note, index } = item;
      if (note?.id == null) continue;
      if (!map[note.id]) {
        map[note.id] = {
          state: "none", fromPrevious: false, toNext: false,
          holdBeats: Number(note.duration) > 0 ? Number(note.duration) : 1,
          fromHereBeats: Number(note.duration) > 0 ? Number(note.duration) : 1
        };
      }
      const entry = map[note.id];
      const ties = tieSet(note);
      if (!ties.size) continue;
      const duration = Number(note.duration) > 0 ? Number(note.duration) : 1;
      const key = `${note.hand === "L" ? "L" : "R"}|${note.voice || "1"}|${item.midi}`;
      entry.startMark = ties.has("start");
      entry.stopMark = ties.has("stop");
      if (ties.has("stop")) {
        const chain = open.get(key);
        if (chain) {
          chain.ids.push(note.id);
          chain.durations.push(duration);
          if (!ties.has("start")) open.delete(key);
        } else {
          const fresh = { ids: [note.id], durations: [duration] };
          chains.push(fresh);
          if (ties.has("start")) open.set(key, fresh);
          entry.fromPrevious = true;
        }
      } else if (ties.has("start")) {
        const chain = { ids: [note.id], durations: [duration] };
        chains.push(chain);
        open.set(key, chain);
      }
    }
    for (const chain of chains) {
      const total = chain.durations.reduce((sum, value) => sum + value, 0);
      let remaining = total;
      chain.ids.forEach((id, position) => {
        const entry = map[id];
        if (!entry) return;
        entry.holdBeats = total;
        entry.fromHereBeats = remaining;
        entry.toNext = position < chain.ids.length - 1;
        if (position > 0) entry.fromPrevious = true;
        remaining -= chain.durations[position];
      });
    }
    for (const entry of Object.values(map)) {
      if (entry.startMark && entry.stopMark) entry.state = "through";
      else if (entry.startMark) entry.state = "start";
      else if (entry.stopMark) entry.state = "stop";
      delete entry.startMark;
      delete entry.stopMark;
    }
    return map;
  }

  function stripLabelPrefix(text, label) {
    const value = String(text ?? "");
    const prefix = `${String(label ?? "")}: `;
    return prefix !== ": " && value.startsWith(prefix) ? value.slice(prefix.length) : value;
  }

  return Object.freeze({
    FINGER_NAMES,
    stripLabelPrefix,
    GUITAR_FINGER_NAMES,
    VIOLIN_FINGER_NAMES,
    FLUTE_KEY_LABELS,
    beatsText,
    secondsFor,
    secondsText,
    beatsPhrase,
    pitchSymbol,
    pitchSpoken,
    pitchLabel,
    actionInfo,
    describeNote,
    describeStep,
    describeChord,
    chordNameForMidis,
    analyzeTies,
    analyzeHandPositions,
    computeHandPosition,
    nextUp,
    orderNumbers
  });
});
