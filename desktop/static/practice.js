(function (root, factory) {
  const practice = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = practice;
  root.SonoraPractice = practice;
})(globalThis, function () {
  "use strict";

  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const PC_BY_LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  const QUALITIES = [
    { id: "maj", aliases: ["", "maj", "major"], label: "major", intervals: [0, 4, 7] },
    { id: "min", aliases: ["m", "min", "minor"], label: "minor", intervals: [0, 3, 7] },
    { id: "7", aliases: ["7", "dom7"], label: "dominant 7th", intervals: [0, 4, 7, 10] },
    { id: "maj7", aliases: ["maj7"], label: "major 7th", intervals: [0, 4, 7, 11] },
    { id: "m7", aliases: ["m7", "min7"], label: "minor 7th", intervals: [0, 3, 7, 10] },
    { id: "dim", aliases: ["dim"], label: "diminished", intervals: [0, 3, 6] },
    { id: "aug", aliases: ["aug"], label: "augmented", intervals: [0, 4, 8] },
    { id: "sus4", aliases: ["sus4"], label: "suspended 4th", intervals: [0, 5, 7] },
    { id: "sus2", aliases: ["sus2"], label: "suspended 2nd", intervals: [0, 2, 7] },
    { id: "6", aliases: ["6"], label: "major 6th", intervals: [0, 4, 7, 9] },
    { id: "m6", aliases: ["m6"], label: "minor 6th", intervals: [0, 3, 7, 9] }
  ];

  const FALLBACK_CHORDS = ["C", "G", "F", "Am", "Dm", "Em", "G7", "D", "A", "E", "Bm", "Cmaj7", "Fmaj7", "Am7", "Dm7"];

  function midiFromPitch(pitch) {
    const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(String(pitch || "").trim());
    if (!match) return null;
    const letter = match[1].toUpperCase();
    const accidental = match[2] === "b" ? -1 : match[2] === "#" ? 1 : 0;
    const octave = Number(match[3]);
    if (!Number.isFinite(octave)) return null;
    const pitchClass = ((PC_BY_LETTER[letter] + accidental) % 12 + 12) % 12;
    return (octave + 1) * 12 + pitchClass;
  }

  function pitchFromMidi(midi) {
    const value = Math.round(Number(midi));
    if (!Number.isFinite(value)) return "";
    return `${NOTE_NAMES[((value % 12) + 12) % 12]}${Math.floor(value / 12) - 1}`;
  }

  function pitchClassName(pc) {
    const value = Math.round(Number(pc));
    if (!Number.isFinite(value)) return "";
    return NOTE_NAMES[((value % 12) + 12) % 12];
  }

  function parseChord(name) {
    const raw = String(name || "").trim().replace(/♯/g, "#").replace(/♭/g, "b");
    const match = /^([A-Ga-g])([#b]?)(.*)$/.exec(raw);
    if (!match) return null;
    const root = `${match[1].toUpperCase()}${match[2]}`;
    const accidental = match[2] === "b" ? -1 : match[2] === "#" ? 1 : 0;
    const rootPc = ((PC_BY_LETTER[match[1].toUpperCase()] + accidental) % 12 + 12) % 12;
    const rawSuffix = match[3].trim();
    const suffix = rawSuffix === "M7" ? "maj7" : rawSuffix.toLowerCase();
    const quality = QUALITIES.find(item => item.aliases.includes(suffix));
    if (!quality) return null;
    const pcs = quality.intervals.map(interval => (rootPc + interval) % 12);
    return {
      name: raw,
      root,
      rootPc,
      suffix: quality.id === "maj" ? "" : rawSuffix ? rawSuffix : quality.id,
      quality: quality.id,
      qualityLabel: quality.label,
      intervals: quality.intervals.slice(),
      pcs,
      requiredNames: pcs.map(pitchClassName)
    };
  }

  function chordBankFromScore(chords) {
    const seen = new Set();
    const bank = [];
    for (const item of Array.isArray(chords) ? chords : []) {
      const chord = parseChord(typeof item === "string" ? item : item?.name);
      if (!chord) continue;
      const key = chord.pcs.join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      bank.push(chord);
    }
    return bank;
  }

  function buildChordQuestions(chordNames = [], count = 8, random = Math.random) {
    const total = Math.max(1, Math.min(40, Math.round(Number(count) || 8)));
    const pool = chordBankFromScore(chordNames);
    for (const name of FALLBACK_CHORDS) {
      const chord = parseChord(name);
      if (!chord) continue;
      const key = chord.pcs.join(",");
      if (pool.some(item => item.pcs.join(",") === key)) continue;
      pool.push(chord);
      if (pool.length >= 8) break;
    }
    if (!pool.length) return [];
    const questions = [];
    let previousKey = "";
    for (let index = 0; index < total; index++) {
      let choice = pool[0];
      for (let attempt = 0; attempt < 24; attempt++) {
        const candidate = pool[Math.floor(Math.max(0, Math.min(0.999999, Number(random()) || 0)) * pool.length)] || pool[0];
        choice = candidate;
        if (pool.length === 1 || candidate.pcs.join(",") !== previousKey) break;
      }
      if (pool.length > 1 && choice.pcs.join(",") === previousKey) {
        const nextIndex = (pool.indexOf(choice) + 1) % pool.length;
        choice = pool[nextIndex];
      }
      previousKey = choice.pcs.join(",");
      questions.push({
        ...choice,
        intervals: choice.intervals.slice(),
        pcs: choice.pcs.slice(),
        requiredNames: choice.requiredNames.slice(),
        number: index + 1
      });
    }
    return questions;
  }

  function checkChordAnswer(question, midis) {
    const required = new Set(Array.isArray(question?.pcs) ? question.pcs : []);
    const selected = new Set();
    for (const midi of Array.isArray(midis) ? midis : []) {
      const value = Number(midi);
      if (!Number.isFinite(value)) continue;
      selected.add(((Math.round(value) % 12) + 12) % 12);
    }
    const missingPcs = [...required].filter(pc => !selected.has(pc));
    const extraPcs = [...selected].filter(pc => !required.has(pc));
    return {
      correct: required.size > 0 && missingPcs.length === 0 && extraPcs.length === 0,
      missingPcs,
      extraPcs,
      missing: missingPcs.map(pitchClassName),
      extra: extraPcs.map(pitchClassName)
    };
  }

  function meterBeats(meter) {
    const match = /^(\d+)\s*\/\s*(\d+)$/.exec(String(meter || "").trim());
    if (!match) return 4;
    const numerator = Number(match[1]);
    const denominator = Number(match[2]) || 4;
    const beats = numerator * 4 / denominator;
    return beats > 0 && Number.isFinite(beats) ? beats : 4;
  }

  function effectiveTempo(projectTempo, override, speed = 1) {
    const baseProject = Number(projectTempo) > 0 ? Number(projectTempo) : 96;
    const rawOverride = Number(override);
    const base = override !== null && override !== "" && Number.isFinite(rawOverride) && rawOverride > 0
      ? Math.max(20, Math.min(300, rawOverride))
      : baseProject;
    const rawSpeed = Number(speed);
    const multiplier = Number.isFinite(rawSpeed) && rawSpeed > 0 ? Math.max(0.25, Math.min(2, rawSpeed)) : 1;
    return Math.max(5, Math.round(base * multiplier * 100) / 100);
  }

  const roundSeconds = value => Math.round(value * 1000) / 1000;

  function buildLoopPlan(options = {}) {
    const measureCount = Math.max(1, Math.round(Number(options.measureCount) || 1), Math.round(Number(options.endMeasure) || 1), Math.round(Number(options.startMeasure) || 1));
    const endMeasure = Math.max(1, Math.min(measureCount, Math.round(Number(options.endMeasure) || measureCount)));
    const startMeasure = Math.max(1, Math.min(endMeasure, Math.round(Number(options.startMeasure) || 1)));
    const barBeats = meterBeats(options.meter);
    const bpm = effectiveTempo(options.projectTempo, options.tempoOverride, options.speed);
    const secondsPerBeat = roundSeconds(60 / Math.max(1, bpm));
    const measures = endMeasure - startMeasure + 1;
    const musicBeats = measures * barBeats;
    const countInBeats = options.countIn ? Math.max(1, Math.round(barBeats)) : 0;
    const countInSeconds = roundSeconds(countInBeats * secondsPerBeat);
    const musicSeconds = roundSeconds(musicBeats * secondsPerBeat);
    const totalSeconds = roundSeconds(countInSeconds + musicSeconds);
    const clicks = [];
    for (let beat = 0; beat < countInBeats; beat++) {
      clicks.push({ when: roundSeconds(beat * secondsPerBeat), beat, accent: beat === 0, isCountIn: true });
    }
    for (let beat = 0; beat < musicBeats; beat++) {
      clicks.push({
        when: roundSeconds(countInSeconds + beat * secondsPerBeat),
        beat,
        accent: beat % barBeats === 0,
        isCountIn: false
      });
    }
    return {
      barBeats,
      bpm,
      secondsPerBeat,
      countInBeats,
      countInSeconds,
      musicSeconds,
      totalSeconds,
      loop: Boolean(options.loop),
      startMeasure,
      endMeasure,
      startBeat: (startMeasure - 1) * barBeats,
      endBeat: endMeasure * barBeats,
      clicks
    };
  }

  function loopPositionAt(plan, elapsedSeconds) {
    if (!plan) return { phase: "idle", measure: 1, localBeat: 0, percent: 0 };
    const elapsed = Number(elapsedSeconds) || 0;
    if (plan.countInSeconds > 0 && elapsed < 0) {
      const remaining = Math.max(1, Math.min(plan.countInBeats, Math.ceil(-elapsed / plan.secondsPerBeat)));
      return { phase: "count-in", countInBeat: remaining, measure: plan.startMeasure, localBeat: 0, percent: 0 };
    }
    const beatOffset = elapsed / plan.secondsPerBeat;
    if (beatOffset > plan.endBeat - plan.startBeat + 0.15) {
      return { phase: "finished", measure: plan.endMeasure, localBeat: 0, percent: 100 };
    }
    const clamped = Math.max(0, Math.min(plan.endBeat - plan.startBeat - 0.0001, beatOffset));
    const absoluteBeat = plan.startBeat + clamped;
    const measure = Math.floor(absoluteBeat / plan.barBeats) + 1;
    const localBeat = Math.max(0, Math.min(plan.barBeats - 0.0001, absoluteBeat - (measure - 1) * plan.barBeats));
    return {
      phase: "playing",
      measure,
      localBeat,
      percent: Math.max(0, Math.min(100, elapsed / Math.max(0.01, plan.musicSeconds) * 100))
    };
  }

  const SONG_SPEEDS = [0.5, 0.6, 0.75, 1, 1.25];

  function normalizeSpeed(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.max(0.25, Math.min(2, number)) : 1;
  }

  /* Loop window in seconds for the original song audio. Measures are
     one-based and use the score tempo, not the slowed playback speed. */
  function songLoopTimes(options = {}) {
    const barBeats = meterBeats(options.meter);
    const tempo = Number(options.tempo) > 0 ? Number(options.tempo) : 96;
    const secondsPerBeat = roundSeconds(60 / tempo);
    const measureCount = Math.max(1, Math.round(Number(options.measureCount) || 1));
    const startMeasure = Math.max(1, Math.min(measureCount, Math.round(Number(options.startMeasure) || 1)));
    const endMeasure = Math.max(startMeasure, Math.min(measureCount, Math.round(Number(options.endMeasure) || measureCount)));
    const startSeconds = roundSeconds((startMeasure - 1) * barBeats * secondsPerBeat);
    const endSeconds = roundSeconds(endMeasure * barBeats * secondsPerBeat);
    return {
      barBeats,
      tempo,
      secondsPerBeat,
      startMeasure,
      endMeasure,
      startSeconds,
      endSeconds,
      durationSeconds: roundSeconds(Math.max(0.1, endSeconds - startSeconds))
    };
  }

  function loopAudioTime(times, currentSeconds) {
    if (!times) return Number(currentSeconds) || 0;
    const value = Number(currentSeconds) || 0;
    return value >= times.endSeconds - 0.02 ? times.startSeconds : value;
  }

  function groupCoachSteps(notes, hand = "both") {
    const tieTypes = note => {
      const set = new Set((Array.isArray(note?.ties) ? note.ties : []).filter(value => value === "start" || value === "stop" || value === "continue"));
      if (note?.tie === true) set.add("start");
      if (set.delete("continue")) { set.add("start"); set.add("stop"); }
      return set;
    };
    const list = (Array.isArray(notes) ? notes : [])
      .map((note, index) => ({ note, index, midi: note ? midiFromPitch(note.pitch) : null }))
      .filter(item => item.note && item.midi != null && (hand === "both" || item.note.hand === hand))
      .sort((a, b) => (Math.max(1, Math.round(Number(a.note.measure) || 1)) - Math.max(1, Math.round(Number(b.note.measure) || 1)))
        || (Math.max(0, Number(a.note.beat) || 0) - Math.max(0, Number(b.note.beat) || 0))
        || ((a.note.grace ? 0 : 1) - (b.note.grace ? 0 : 1))
        || a.index - b.index);
    const groups = [];
    const groupsByKey = new Map();
    const openTies = new Map();
    const graceCounts = new Map();
    for (const item of list) {
      const { note, midi } = item;
      const measure = Math.max(1, Math.round(Number(note.measure) || 1));
      const beat = Math.max(0, Number(note.beat) || 0);
      const ties = tieTypes(note);
      const tieKey = `${note.hand === "L" ? "L" : "R"}|${note.voice || "1"}|${midi}`;
      if (ties.has("stop") && openTies.has(tieKey)) {
        const group = openTies.get(tieKey);
        group.entries.push({ midi, note });
        if (!ties.has("start")) openTies.delete(tieKey);
        continue;
      }
      const beatKey = `${measure}:${beat.toFixed(4)}`;
      const graceKey = note.grace ? `g${graceCounts.get(beatKey) || 0}` : "n";
      if (note.grace) graceCounts.set(beatKey, (graceCounts.get(beatKey) || 0) + 1);
      const key = `${beatKey}:${graceKey}`;
      let group = groupsByKey.get(key);
      if (!group) {
        group = { key, measure, beat, entries: [] };
        groupsByKey.set(key, group);
        groups.push(group);
      }
      group.entries.push({ midi, note });
      if (ties.has("start")) openTies.set(tieKey, group);
      if (note.grace) group.grace = true;
    }
    return groups
      .sort((a, b) => a.measure - b.measure || a.beat - b.beat || ((a.grace ? 0 : 1) - (b.grace ? 0 : 1)))
      .map(group => {
        const unique = new Map();
        for (const entry of group.entries) {
          if (!unique.has(entry.midi)) unique.set(entry.midi, entry);
        }
        const entries = [...unique.values()].sort((a, b) => a.midi - b.midi);
        const midis = entries.map(entry => entry.midi);
        return {
          id: `${group.measure}-${group.beat.toFixed(4)}${group.grace ? "-g" : ""}`,
          measure: group.measure,
          beat: group.beat,
          grace: Boolean(group.grace),
          midis,
          pitches: midis.map(pitchFromMidi),
          hand: hand === "both" ? (entries[0].note.hand || "R") : hand,
          finger: entries.map(entry => entry.note.finger).find(value => value !== "" && value != null) ?? "",
          notes: group.entries.map(entry => entry.note)
        };
      });
  }

  function measureBreakdown(session) {
    const map = new Map();
    if (!session || !Array.isArray(session.steps)) return [];
    session.steps.forEach((step, index) => {
      const measure = Math.max(1, Math.round(Number(step.measure) || 1));
      if (!map.has(measure)) map.set(measure, { measure, total: 0, clean: 0, skipped: 0, wrong: 0 });
      const row = map.get(measure);
      const result = Array.isArray(session.results) ? session.results[index] : null;
      const target = Array.isArray(step.midis) ? step.midis : [];
      const hit = Array.isArray(result?.hit) ? result.hit : [];
      const missed = Math.max(0, target.length - hit.length);
      row.total += target.length;
      row.clean += result?.clean === true && !result?.skipped && missed === 0 ? target.length : 0;
      row.skipped += result?.skipped ? missed : 0;
      row.wrong += Number(result?.wrong) || 0;
    });
    return [...map.values()].sort((a, b) => a.measure - b.measure).map(row => ({ ...row, accuracy: row.total ? Math.round(row.clean / row.total * 100) : 0 }));
  }

  function createCoachSession(notes, hand = "both", options = {}) {
    const steps = groupCoachSteps(notes, hand);
    const results = steps.map(step => ({ hit: [], clean: true, wrong: 0, skipped: false }));
    return {
      steps,
      index: 0,
      results,
      finished: steps.length === 0,
      wrongPresses: 0,
      hits: 0,
      skippedNotes: 0,
      startedAt: Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now(),
      completedAt: null
    };
  }

  function coachCurrentStep(session) {
    if (!session || session.finished) return null;
    return session.steps[session.index] || null;
  }

  function coachRemaining(session) {
    const step = coachCurrentStep(session);
    if (!step) return [];
    const result = session.results[session.index];
    return step.midis.filter(midi => !result.hit.includes(midi));
  }

  function coachPress(session, midi) {
    const value = Math.round(Number(midi));
    if (!session || session.finished) return { event: "ignored", session };
    const step = coachCurrentStep(session);
    if (!step) return { event: "ignored", session };
    if (!Number.isFinite(value) || value < 0 || value > 127) return { event: "ignored", session };
    const result = session.results[session.index];
    if (!step.midis.includes(value)) {
      result.clean = false;
      result.wrong += 1;
      session.wrongPresses += 1;
      return {
        event: "wrong",
        midi: value,
        pitch: pitchFromMidi(value),
        target: step,
        remaining: coachRemaining(session),
        session
      };
    }
    if (result.hit.includes(value)) {
      return {
        event: "repeat",
        midi: value,
        pitch: pitchFromMidi(value),
        target: step,
        remaining: coachRemaining(session),
        session
      };
    }
    result.hit.push(value);
    session.hits += 1;
    const remaining = step.midis.filter(item => !result.hit.includes(item));
    if (remaining.length) {
      return {
        event: "hit",
        midi: value,
        pitch: pitchFromMidi(value),
        target: step,
        remaining,
        session
      };
    }
    const completed = step;
    session.index += 1;
    if (session.index >= session.steps.length) {
      session.finished = true;
      session.completedAt = Date.now();
      return {
        event: "finished",
        midi: value,
        pitch: pitchFromMidi(value),
        target: completed,
        remaining: [],
        session,
        summary: coachSummary(session)
      };
    }
    return {
      event: "step",
      midi: value,
      pitch: pitchFromMidi(value),
      target: completed,
      remaining: coachRemaining(session),
      next: coachCurrentStep(session),
      session
    };
  }

  function coachSkip(session) {
    if (!session || session.finished) return { event: "ignored", session };
    const step = coachCurrentStep(session);
    if (!step) return { event: "ignored", session };
    const result = session.results[session.index];
    result.clean = false;
    result.skipped = true;
    result.wrong += 0;
    session.skippedNotes += Math.max(0, step.midis.length - result.hit.length);
    session.index += 1;
    if (session.index >= session.steps.length) {
      session.finished = true;
      session.completedAt = Date.now();
      return { event: "finished", target: step, remaining: [], session, summary: coachSummary(session) };
    }
    return {
      event: "skipped",
      target: step,
      remaining: coachRemaining(session),
      next: coachCurrentStep(session),
      session
    };
  }

  function coachFinish(session) {
    if (!session) return coachSummary(session);
    if (!session.finished) {
      const remainingCurrent = coachRemaining(session).length;
      const future = session.steps.slice(session.index + 1).reduce((sum, step) => sum + step.midis.length, 0);
      session.skippedNotes += remainingCurrent + future;
      session.finished = true;
      session.completedAt = Date.now();
    }
    return coachSummary(session);
  }

  function gradeFor(accuracy, totalNotes) {
    if (!totalNotes) return "No notes";
    if (accuracy >= 90) return "Excellent";
    if (accuracy >= 75) return "Great";
    if (accuracy >= 50) return "Good start";
    return "Keep practicing";
  }

  function coachSummary(session) {
    if (!session) {
      return { totalNotes: 0, hitNotes: 0, cleanNotes: 0, wrongPresses: 0, skippedNotes: 0, accuracy: 0, grade: "No notes", message: "There are no notes in this run." };
    }
    let totalNotes = 0;
    let cleanNotes = 0;
    session.steps.forEach((step, index) => {
      totalNotes += step.midis.length;
      const result = session.results[index];
      if (result && result.clean && !result.skipped && result.hit.length >= step.midis.length) cleanNotes += step.midis.length;
    });
    const accuracy = totalNotes ? Math.round(cleanNotes / totalNotes * 100) : 0;
    return {
      totalNotes,
      hitNotes: session.hits,
      cleanNotes,
      wrongPresses: session.wrongPresses,
      skippedNotes: session.skippedNotes,
      accuracy,
      grade: gradeFor(accuracy, totalNotes),
      message: totalNotes ? `You hit ${cleanNotes} of ${totalNotes} notes on the first try.` : "There are no notes in this run."
    };
  }

  // Pause and resume math for the built-in player. Times are in seconds.
  // "elapsed" is measured from the start of the playback block, count-in included.
  function seconds(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }
  function pausePosition(now, playStarted, totalSeconds) {
    const total = Math.max(0, seconds(totalSeconds));
    return Math.max(0, Math.min(total, seconds(now) - seconds(playStarted)));
  }

  // Shift an event and click timeline so it starts at a saved position.
  // events carry offsetSeconds from the start of the music; clicks carry
  // "when" seconds from the start of the playback block (count-in included).
  // Returned times are offsets from the new block start.
  function resumeTimeline({ countInSeconds, totalSeconds, elapsed, events, clicks }) {
    const countIn = Math.max(0, seconds(countInSeconds));
    const total = Math.max(0, seconds(totalSeconds));
    const from = Math.max(0, Math.min(total, seconds(elapsed)));
    const remaining = Math.max(0, total - from);
    const epsilon = 1e-6;
    const keptEvents = (Array.isArray(events) ? events : [])
      .map(event => ({ ...event, when: countIn + seconds(event.offsetSeconds) - from }))
      .filter(event => event.when >= -epsilon)
      .map(event => ({ ...event, when: Math.max(0, event.when) }));
    const keptClicks = (Array.isArray(clicks) ? clicks : [])
      .map(click => ({ ...click, when: seconds(click.when) - from }))
      .filter(click => click.when >= -epsilon)
      .map(click => ({ ...click, when: Math.max(0, click.when) }));
    return { elapsed: from, remaining, finished: remaining <= 0.02, musicStartAtOffset: countIn - from, events: keptEvents, clicks: keptClicks };
  }

  // Keep the playhead inside the last beat of the range so the screen does
  // not show the first beat of the next measure at the loop boundary.
  function clampPlayheadBeat(beat, endBeat) {
    const value = Number(beat);
    const end = Number(endBeat);
    if (!Number.isFinite(value)) return 0;
    if (!Number.isFinite(end) || end <= 0) return Math.max(0, value);
    return Math.min(Math.max(0, value), Math.max(0, end - 0.0001));
  }

  return Object.freeze({
    NOTE_NAMES,
    FALLBACK_CHORDS,
    midiFromPitch,
    pitchFromMidi,
    pitchClassName,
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
    measureBreakdown,
    gradeFor,
    pausePosition,
    resumeTimeline,
    clampPlayheadBeat
  });
});
