/* Sonora shared MIDI subsystem.
   Part A: score-to-MIDI timeline builder and look-ahead MIDI player.
   Part B: Web MIDI output bridge (USB MIDI, and Bluetooth MIDI where the
   browser/OS exposes it as a MIDI output port). No DOM, no audio APIs. */
(function (root, factory) {
  const midi = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = midi;
  root.SonoraMidi = midi;
})(globalThis, function () {
  "use strict";

  const BLE_MIDI_SERVICE_UUID = "03b80e5a-ede8-4b33-a751-6ce34ec4c700";
  const PEDAL_CC = 64;
  const ALL_SOUND_OFF_CC = 120;
  const RESET_CONTROLLERS_CC = 121;
  const ALL_NOTES_OFF_CC = 123;
  const DYNAMIC_VELOCITY = { pp: 34, p: 48, mp: 64, mf: 80, f: 98, ff: 114 };
  const MELODIC_CHANNELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16];
  const MAX_MEASURE = 20000;
  const MAX_DURATION_BEATS = 100000;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const roundSeconds = value => Math.round(value * 1000000) / 1000000;

  function clampTempo(value, fallback = 96) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? clamp(Math.round(number * 100) / 100, 5, 400) : fallback;
  }

  function clampTranspose(value) {
    const number = Math.round(Number(value));
    return Number.isFinite(number) ? clamp(number, -24, 24) : 0;
  }

  function clampVelocityPercent(value) {
    const number = Number(value);
    return Number.isFinite(number) ? clamp(Math.round(number), 10, 150) : 100;
  }

  function normalizeHand(value) {
    const text = String(value || "").trim().toLowerCase();
    return text === "l" || text === "left" ? "L" : text === "r" || text === "right" ? "R" : "both";
  }

  function normalizeStaff(value) {
    const text = String(value ?? "").trim();
    return text === "1" || text === "2" ? text : "all";
  }

  function parseMeter(meter) {
    const match = /^(\d+)\s*\/\s*(\d+)$/.exec(String(meter || "").trim());
    if (!match) return { numerator: 4, denominator: 4, beatsPerBar: 4 };
    const numerator = Math.round(Number(match[1]));
    const denominator = Math.round(Number(match[2]));
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator <= 0 || denominator <= 0) {
      return { numerator: 4, denominator: 4, beatsPerBar: 4 };
    }
    const beatsPerBar = numerator * 4 / denominator;
    if (!Number.isFinite(beatsPerBar) || beatsPerBar <= 0 || beatsPerBar > 512) {
      return { numerator: 4, denominator: 4, beatsPerBar: 4 };
    }
    return { numerator, denominator, beatsPerBar };
  }

  function parsePitch(pitch) {
    const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(String(pitch || "").trim());
    if (!match) return null;
    const letters = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    const base = letters[match[1].toUpperCase()];
    const accidental = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0;
    const octave = Number(match[3]);
    if (!Number.isFinite(octave) || octave < -2 || octave > 9) return null;
    const value = (octave + 1) * 12 + base + accidental;
    return Number.isInteger(value) && value >= 0 && value <= 127 ? value : null;
  }

  function validTies(note) {
    const list = Array.isArray(note && note.ties) ? note.ties : [];
    return list.map(item => String(item || "").trim().toLowerCase()).filter(Boolean);
  }

  function pedalValue(raw) {
    const text = String(raw || "").trim().toLowerCase();
    if (!text) return null;
    if (/\b(stop|up|off|end|release)\b/.test(text)) return 0;
    if (/\b(start|down|on|sustain|continue|change)\b/.test(text)) return 127;
    return null;
  }

  function buildMeasureMap(project) {
    const changes = [{ measure: 1, beat: 0, meter: String(project && project.meter || "4/4") }];
    for (const event of Array.isArray(project && project.meters) ? project.meters : []) {
      if (!event || typeof event !== "object") continue;
      const measure = Number(event.measure);
      const beat = Number(event.beat);
      if (!Number.isFinite(measure) || measure < 1 || measure > MAX_MEASURE) continue;
      if (!Number.isFinite(beat) || beat < 0) continue;
      if (!/^\d+\s*\/\s*\d+$/.test(String(event.meter || "").trim())) continue;
      const parsed = parseMeter(event.meter);
      if (parsed.numerator * 4 / parsed.denominator !== parsed.beatsPerBar) continue;
      changes.push({ measure: Math.floor(measure), beat, meter: String(event.meter).trim() });
    }
    changes.sort((a, b) => a.measure - b.measure || a.beat - b.beat);
    const cache = new Map();
    function meterAtMeasure(measure) {
      if (cache.has(measure)) return cache.get(measure);
      let chosen = changes[0].meter;
      for (const change of changes) {
        if (change.measure < measure || (change.measure === measure && change.beat === 0)) chosen = change.meter;
        else if (change.measure > measure) break;
      }
      const parsed = parseMeter(chosen);
      cache.set(measure, parsed);
      return parsed;
    }
    const noteMaxMeasure = (Array.isArray(project && project.notes) ? project.notes : []).reduce((max, note) => {
      const measure = Number(note && note.measure);
      return Number.isFinite(measure) && measure > 0 && measure <= MAX_MEASURE ? Math.max(max, Math.floor(measure)) : max;
    }, 0);
    const restMaxMeasure = (Array.isArray(project && project.rests) ? project.rests : []).reduce((max, rest) => {
      const measure = Number(rest && rest.measure);
      return Number.isFinite(measure) && measure > 0 && measure <= MAX_MEASURE ? Math.max(max, Math.floor(measure)) : max;
    }, 0);
    const eventMaxMeasure = changes.reduce((max, change) => Math.max(max, change.measure), 1);
    const declared = Number(project && project.measureCount);
    const baseCount = Math.max(1, Math.min(MAX_MEASURE, Math.max(
      Number.isFinite(declared) && declared > 0 ? Math.floor(declared) : 0,
      noteMaxMeasure, restMaxMeasure, eventMaxMeasure
    )));
    const measureCount = Math.min(MAX_MEASURE, baseCount + 4);
    const starts = [];
    let cursor = 0;
    for (let measure = 1; measure <= measureCount; measure++) {
      starts.push(cursor);
      cursor += meterAtMeasure(measure).beatsPerBar;
    }
    function startOf(measure) {
      const m = Math.max(1, Math.floor(Number(measure) || 1));
      if (m <= starts.length) return starts[m - 1];
      let start = starts[starts.length - 1];
      let lastLength = meterAtMeasure(starts.length).beatsPerBar;
      for (let index = starts.length; index < m; index++) {
        start += lastLength;
        lastLength = meterAtMeasure(index + 1).beatsPerBar;
      }
      return start;
    }
    function beatFor(measure, beat) {
      return startOf(measure) + Math.max(0, Number(beat) || 0);
    }
    function positionForBeat(absBeat) {
      const target = Math.max(0, Number(absBeat) || 0);
      let measure = 1;
      let start = 0;
      let length = meterAtMeasure(1).beatsPerBar;
      let guard = 0;
      while (target >= start + length && guard < MAX_MEASURE * 2) {
        start += length;
        measure += 1;
        length = meterAtMeasure(measure).beatsPerBar;
        guard += 1;
      }
      return { measure, beat: Math.max(0, target - start), beatsPerBar: length };
    }
    return { beatFor, startOf, positionForBeat, beatsPerBar: measure => meterAtMeasure(measure).beatsPerBar, measureCount };
  }

  function buildTempoMap(project, measureMap, options) {
    const projectTempo = clampTempo(project && project.tempo, 96);
    const override = options && options.tempo != null && options.tempo !== "" && Number.isFinite(Number(options.tempo))
      ? clampTempo(options.tempo, projectTempo)
      : null;
    const speed = options && Number.isFinite(Number(options.speed)) && Number(options.speed) > 0
      ? clamp(Number(options.speed), 0.25, 2)
      : 1;
    const base = (override == null ? projectTempo : override);
    const scale = override == null ? 1 : override / projectTempo;
    const tempoEvents = [{ beat: 0, bpm: clampTempo(base * speed, 96) }];
    for (const event of Array.isArray(project && project.tempos) ? project.tempos : []) {
      if (!event || typeof event !== "object") continue;
      const measure = Number(event.measure);
      const beat = Number(event.beat);
      const tempo = Number(event.tempo);
      if (!Number.isFinite(measure) || measure < 1 || measure > MAX_MEASURE) continue;
      if (!Number.isFinite(beat) || beat < 0) continue;
      if (!Number.isFinite(tempo) || tempo <= 0) continue;
      tempoEvents.push({
        beat: Math.max(0, measureMap.beatFor(Math.floor(measure), beat)),
        bpm: clampTempo(clampTempo(tempo, projectTempo) * scale * speed, 96)
      });
    }
    tempoEvents.sort((a, b) => a.beat - b.beat);
    const events = [];
    for (const event of tempoEvents) {
      if (events.length && Math.abs(events[events.length - 1].beat - event.beat) < 1e-9) events[events.length - 1] = event;
      else events.push(event);
    }
    if (!events.length || events[0].beat > 0) events.unshift({ beat: 0, bpm: clampTempo(base * speed, 96) });
    const segments = [];
    let seconds = 0;
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      if (index > 0) {
        const previous = events[index - 1];
        seconds += (event.beat - previous.beat) * 60 / previous.bpm;
      }
      segments.push({ startBeat: event.beat, bpm: event.bpm, startSeconds: seconds });
    }
    function secondsAtBeat(beat) {
      const target = Math.max(0, Number(beat) || 0);
      let segment = segments[0];
      for (const item of segments) {
        if (item.startBeat <= target + 1e-9) segment = item;
        else break;
      }
      return segment.startSeconds + Math.max(0, target - segment.startBeat) * 60 / segment.bpm;
    }
    function beatAtSeconds(seconds) {
      const target = Math.max(0, Number(seconds) || 0);
      let segment = segments[0];
      for (const item of segments) {
        if (item.startSeconds <= target + 1e-9) segment = item;
        else break;
      }
      return segment.startBeat + Math.max(0, target - segment.startSeconds) * segment.bpm / 60;
    }
    return { segments, secondsAtBeat, beatAtSeconds, baseTempo: segments[0].bpm };
  }

  function collectEntries(project, options, measureMap) {
    const rawNotes = Array.isArray(options.notes)
      ? options.notes
      : (Array.isArray(project && project.notes) ? project.notes : []);
    const partFilter = options.partId && String(options.partId) !== "all" ? String(options.partId) : null;
    const handFilter = normalizeHand(options.hand);
    const staffFilter = normalizeStaff(options.staff);
    const transpose = clampTranspose(options.transpose);
    const velocityScale = clamp(Number.isFinite(Number(options.velocityScale)) ? Number(options.velocityScale) : 1, 0.05, 2);
    const startMeasure = Math.max(1, Math.floor(Number(options.startMeasure) || 1));
    const endMeasureRaw = Number(options.endMeasure);
    const endMeasure = Number.isFinite(endMeasureRaw) && endMeasureRaw >= startMeasure ? Math.floor(endMeasureRaw) : null;
    const entries = [];
    const pedalRaw = [];
    let skippedNotes = 0;
    let index = 0;
    for (const note of rawNotes) {
      index += 1;
      if (!note || typeof note !== "object") { skippedNotes += 1; continue; }
      const midi = parsePitch(note.pitch);
      if (midi == null) { skippedNotes += 1; continue; }
      const measure = Number(note.measure);
      const beat = Number(note.beat);
      const rawDuration = Number(note.duration);
      if (!Number.isFinite(measure) || measure < 1 || measure > MAX_MEASURE) { skippedNotes += 1; continue; }
      if (!Number.isFinite(beat) || beat < 0 || beat > MAX_DURATION_BEATS) { skippedNotes += 1; continue; }
      if (!Number.isFinite(rawDuration) || rawDuration <= 0) { skippedNotes += 1; continue; }
      const duration = Math.min(rawDuration, MAX_DURATION_BEATS);
      const shifted = midi + transpose;
      if (shifted < 0 || shifted > 127) { skippedNotes += 1; continue; }
      const part = String(note.part || "__default__").slice(0, 60);
      if (partFilter && part !== partFilter) continue;
      const handValue = note.hand === "L" || note.hand === "l"
        ? "L"
        : note.hand === "R" || note.hand === "r"
          ? "R"
          : (String(note.staffNumber ?? note.staff ?? "") === "2" ? "L" : "R");
      if (handFilter !== "both" && handValue !== handFilter) continue;
      const staffValue = note.staffNumber != null && note.staffNumber !== ""
        ? String(note.staffNumber)
        : (note.staff != null && note.staff !== "" ? String(note.staff) : (handValue === "L" ? "2" : "1"));
      if (staffFilter !== "all" && staffValue !== staffFilter) continue;
      if (!Number.isInteger(measure)) { skippedNotes += 1; continue; }
      if (measure < startMeasure || (endMeasure != null && measure > endMeasure)) continue;
      const voice = String(note.voice || "1").slice(0, 20);
      const ties = validTies(note);
      const hasStop = ties.includes("stop") || ties.includes("continue");
      const hasStart = ties.includes("start") || ties.includes("continue");
      const velocityValue = Number(note.velocity);
      const baseVelocity = Number.isFinite(velocityValue) && velocityValue >= 1 && velocityValue <= 127
        ? Math.round(velocityValue)
        : (DYNAMIC_VELOCITY[String(note.dynamic || "").toLowerCase()] || DYNAMIC_VELOCITY.mf);
      const velocity = clamp(Math.round(baseVelocity * velocityScale), 1, 127);
      const startBeat = measureMap.beatFor(measure, beat);
      const endBeat = startBeat + duration;
      const group = `${part}|${voice}`;
      const entry = {
        index, measure, beat, startBeat, endBeat, duration,
        midi: shifted, velocity, group, part, voice, handValue, staffValue,
        hasStart, hasStop, tieKey: `${group}|${shifted}`, pedal: null
      };
      entries.push(entry);
      const rawPedal = note.pedal != null && note.pedal !== "" ? String(note.pedal) : "";
      if (rawPedal) {
        const value = pedalValue(rawPedal);
        if (value != null) {
          const pedal = { beat: startBeat, value, group, index };
          entry.pedal = pedal;
          pedalRaw.push(pedal);
        }
      }
    }
    return { entries, pedalRaw, skippedNotes };
  }

  function mergeTies(entries) {
    const sorted = entries.slice().sort((a, b) => a.startBeat - b.startBeat || a.midi - b.midi || a.index - b.index);
    const merged = [];
    const openTies = new Map();
    for (const entry of sorted) {
      const open = openTies.get(entry.tieKey);
      const continuesOpen = entry.hasStop && open && entry.startBeat >= open.endBeat - 1e-6 && entry.startBeat <= open.endBeat + 0.1;
      if (continuesOpen) {
        open.endBeat = Math.max(open.endBeat, entry.endBeat);
        if (!entry.hasStart) openTies.delete(entry.tieKey);
        continue;
      }
      const item = Object.assign({}, entry);
      merged.push(item);
      if (entry.hasStart) openTies.set(entry.tieKey, item);
    }
    return merged;
  }

  function buildTimeline(project, options = {}) {
    const source = project && typeof project === "object" ? project : {};
    const safeOptions = options && typeof options === "object" ? options : {};
    const measureMap = buildMeasureMap(source);
    const tempoMap = buildTempoMap(source, measureMap, safeOptions);
    const collected = collectEntries(source, safeOptions, measureMap);
    const merged = mergeTies(collected.entries);

    const groups = [];
    for (const item of merged) if (!groups.includes(item.group)) groups.push(item.group);
    for (const pedal of collected.pedalRaw) if (!groups.includes(pedal.group)) groups.push(pedal.group);
    const perPart = safeOptions.channelMode === "per-part";
    const channelByGroup = new Map();
    groups.forEach((group, index) => {
      const channel = perPart ? MELODIC_CHANNELS[index % MELODIC_CHANNELS.length] : 1;
      channelByGroup.set(group, channel);
    });
    const channelFor = group => channelByGroup.get(group) || 1;

    const events = [];
    const notes = [];
    let endBeat = 0;
    let order = 0;
    for (const item of merged) {
      const channel = channelFor(item.group);
      const startSeconds = tempoMap.secondsAtBeat(item.startBeat);
      const endSeconds = Math.max(startSeconds + 0.001, tempoMap.secondsAtBeat(item.endBeat));
      const note = {
        id: item.index,
        midi: item.midi,
        channel,
        velocity: item.velocity,
        startBeat: item.startBeat,
        endBeat: item.endBeat,
        startSeconds: roundSeconds(startSeconds),
        endSeconds: roundSeconds(endSeconds),
        measure: item.measure,
        beat: item.beat,
        hand: item.handValue,
        staffNumber: item.staffValue,
        part: item.part,
        voice: item.voice
      };
      notes.push(note);
      events.push({
        timeSeconds: note.startSeconds, beat: item.startBeat, priority: 2, order: order++,
        type: "noteOn", channel, note: item.midi, velocity: item.velocity,
        bytes: [0x90 | (channel - 1), item.midi, item.velocity]
      });
      events.push({
        timeSeconds: note.endSeconds, beat: item.endBeat, priority: 0, order: order++,
        type: "noteOff", channel, note: item.midi, velocity: 0,
        bytes: [0x80 | (channel - 1), item.midi, 0]
      });
      endBeat = Math.max(endBeat, item.endBeat);
    }

    const hasPedal = collected.pedalRaw.length > 0;
    const pedalEvents = collected.pedalRaw.slice().sort((a, b) => a.beat - b.beat || a.index - b.index);
    const pedalState = new Map();
    for (const pedal of pedalEvents) {
      const channel = channelFor(pedal.group);
      const key = `${channel}`;
      const last = pedalState.get(key);
      if (last === pedal.value) continue;
      pedalState.set(key, pedal.value);
      const timeSeconds = roundSeconds(tempoMap.secondsAtBeat(pedal.beat));
      events.push({
        timeSeconds, beat: pedal.beat, priority: 1, order: order++,
        type: "pedal", channel, value: pedal.value,
        bytes: [0xB0 | (channel - 1), PEDAL_CC, pedal.value]
      });
      endBeat = Math.max(endBeat, pedal.beat);
    }
    for (const [channelKey, value] of pedalState) {
      if (value !== 127) continue;
      const channel = Number(channelKey) || 1;
      events.push({
        timeSeconds: roundSeconds(tempoMap.secondsAtBeat(endBeat)), beat: endBeat, priority: 1, order: order++,
        type: "pedal", channel, value: 0,
        bytes: [0xB0 | (channel - 1), PEDAL_CC, 0]
      });
    }

    events.sort((a, b) => a.timeSeconds - b.timeSeconds || a.priority - b.priority || a.order - b.order);
    const channelsUsed = Array.from(new Set(events.map(event => event.channel))).sort((a, b) => a - b);
    const durationSeconds = events.length ? roundSeconds(events[events.length - 1].timeSeconds) : 0;
    return {
      events,
      notes,
      durationSeconds,
      endBeat,
      channelsUsed,
      hasPedal,
      totalNotes: notes.length,
      skippedNotes: collected.skippedNotes,
      measureCount: measureMap.measureCount,
      tempoBpm: tempoMap.baseTempo,
      tempoSegments: tempoMap.segments,
      measureMap,
      secondsAtBeat: tempoMap.secondsAtBeat,
      beatAtSeconds: tempoMap.beatAtSeconds
    };
  }

  function beatAtSeconds(timeline, seconds) {
    if (!timeline) return 0;
    if (typeof timeline.beatAtSeconds === "function") return timeline.beatAtSeconds(seconds);
    return 0;
  }

  function positionAtSeconds(timeline, seconds) {
    const beat = beatAtSeconds(timeline, seconds);
    if (timeline && timeline.measureMap) {
      const position = timeline.measureMap.positionForBeat(beat);
      return { measure: position.measure, beat: position.beat, beatsPerBar: position.beatsPerBar, absBeat: beat };
    }
    return { measure: 1, beat: 0, beatsPerBar: 4, absBeat: 0 };
  }

  function formatTime(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const total = Math.floor(value + 1e-6);
    const minutes = Math.floor(total / 60);
    const remainder = total % 60;
    return `${minutes}:${String(remainder).padStart(2, "0")}`;
  }

  function compareTimelineEvents(a, b) {
    return a.timeSeconds - b.timeSeconds || a.priority - b.priority || (a.order || 0) - (b.order || 0);
  }

  function createMidiPlayer(transport, hooks = {}) {
    if (!transport || typeof transport.send !== "function") throw new Error("A MIDI transport is required.");
    const safeHooks = hooks && typeof hooks === "object" ? hooks : {};
    const timers = safeHooks.timers || {};
    const setIntervalFn = timers.setInterval || ((fn, ms) => globalThis.setInterval(fn, ms));
    const clearIntervalFn = timers.clearInterval || (id => globalThis.clearInterval(id));
    const nowFn = () => typeof transport.now === "function" ? Number(transport.now()) : Date.now();
    const lookaheadMs = clamp(Number(safeHooks.lookaheadMs) || 200, 20, 5000);
    const tickMs = clamp(Number(safeHooks.tickMs) || 25, 5, 1000);

    let timeline = null;
    let events = [];
    let index = 0;
    let status = "idle";
    let timer = null;
    let active = new Map();
    let anchorWall = 0;
    let anchorPlay = 0;
    let savedSeconds = 0;
    let failing = false;

    // Web MIDI output.clear() is not available in Chromium browsers (as of
    // 2026). When it is missing, never queue far-future messages: send each
    // event only when it is due, so pause/stop cannot leave a ghost note-on.
    function canQueueAhead() {
      try {
        if (typeof transport.canClear === "function") return Boolean(transport.canClear());
        if (typeof transport.canClear === "boolean") return transport.canClear;
      } catch (_) { /* Fall back to timestamped look-ahead scheduling. */ }
      return true;
    }

    const activeKey = (channel, note) => `${channel}:${note}`;
    const activeCount = () => {
      let count = 0;
      for (const value of active.values()) count += value;
      return count;
    };
    const usedChannels = () => (timeline && timeline.channelsUsed && timeline.channelsUsed.length ? timeline.channelsUsed.slice() : [1]);

    function stopTimer() {
      if (timer != null) {
        clearIntervalFn(timer);
        timer = null;
      }
    }

    function getState() {
      let playhead = savedSeconds;
      if (status === "playing") playhead = anchorPlay + Math.max(0, (nowFn() - anchorWall) / 1000);
      const duration = timeline ? timeline.durationSeconds : 0;
      if (timeline) playhead = clamp(playhead, 0, duration);
      if (status === "finished") playhead = duration;
      const position = timeline ? positionAtSeconds(timeline, playhead) : { measure: 1, beat: 0, beatsPerBar: 4 };
      const beat = timeline ? beatAtSeconds(timeline, playhead) : 0;
      const percent = duration > 0 ? clamp(playhead / duration * 100, 0, 100) : (status === "finished" ? 100 : 0);
      return {
        status,
        loaded: Boolean(timeline),
        playheadSeconds: roundSeconds(playhead),
        durationSeconds: duration,
        beat: Math.round(beat * 1000) / 1000,
        measure: position.measure,
        localBeat: Math.round(position.beat * 1000) / 1000,
        beatsPerBar: position.beatsPerBar,
        percent: Math.round(percent * 100) / 100,
        activeNotes: activeCount(),
        noteCount: timeline ? timeline.notes.length : 0,
        tempo: timeline ? timeline.tempoBpm : null
      };
    }

    function notifyTick() {
      const snapshot = getState();
      if (typeof safeHooks.onTick === "function") safeHooks.onTick(snapshot);
      return snapshot;
    }

    function notifyState() {
      const snapshot = getState();
      if (typeof safeHooks.onStateChange === "function") safeHooks.onStateChange(snapshot);
      return snapshot;
    }

    function handleSendError(error) {
      if (failing) return;
      failing = true;
      stopTimer();
      active.clear();
      events = [];
      index = 0;
      savedSeconds = 0;
      status = "idle";
      if (typeof safeHooks.onError === "function") safeHooks.onError(error);
      notifyState();
      failing = false;
    }

    function rawSend(bytes, timestamp) {
      try {
        if (typeof timestamp === "number" && Number.isFinite(timestamp)) transport.send(bytes.slice(), timestamp);
        else transport.send(bytes.slice());
        return true;
      } catch (error) {
        if (!failing) handleSendError(error);
        return false;
      }
    }

    function releaseActiveNotes() {
      for (const [key, count] of Array.from(active.entries())) {
        const [channel, note] = key.split(":").map(Number);
        for (let i = 0; i < count; i++) rawSend([0x80 | ((channel || 1) - 1), note & 0x7f, 0]);
      }
      active.clear();
    }

    function controller(channel, cc, value) {
      rawSend([0xB0 | ((channel || 1) - 1), cc & 0x7f, clamp(Number(value) || 0, 0, 127)]);
    }

    function clearQueued() {
      try {
        if (typeof transport.clear === "function") transport.clear();
      } catch (_) { /* Older Web MIDI implementations do not expose clear(). */ }
    }

    function sendAllNotesOff(includeAllSoundOff) {
      releaseActiveNotes();
      const channels = usedChannels();
      for (const channel of channels) {
        if (timeline && timeline.hasPedal) controller(channel, PEDAL_CC, 0);
        controller(channel, RESET_CONTROLLERS_CC, 0);
        controller(channel, ALL_NOTES_OFF_CC, 0);
        if (includeAllSoundOff) controller(channel, ALL_SOUND_OFF_CC, 0);
      }
    }

    function upcomingEvents(fromSeconds) {
      if (!timeline) return [];
      if (!(fromSeconds > 1e-6)) return timeline.events.slice();
      const future = timeline.events.filter(event => {
        if (event.timeSeconds > fromSeconds + 1e-6) return true;
        if (Math.abs(event.timeSeconds - fromSeconds) <= 1e-6) return event.type !== "noteOff";
        return false;
      });
      const synthetic = [];
      let order = -100000;
      for (const note of timeline.notes) {
        if (note.startSeconds < fromSeconds - 1e-6 && note.endSeconds > fromSeconds + 1e-6) {
          synthetic.push({
            timeSeconds: fromSeconds, beat: note.startBeat, priority: 2, order: order++,
            type: "noteOn", channel: note.channel, note: note.midi, velocity: note.velocity,
            bytes: [0x90 | (note.channel - 1), note.midi, note.velocity],
            synthetic: true
          });
        }
      }
      let pedalDown = null;
      const sorted = timeline.events;
      for (const event of sorted) {
        if (event.timeSeconds >= fromSeconds - 1e-6) break;
        if (event.type === "pedal") pedalDown = event;
      }
      if (pedalDown && pedalDown.value === 127 && !future.some(event => event.type === "pedal" && event.timeSeconds <= fromSeconds + 1e-6)) {
        synthetic.push({
          timeSeconds: fromSeconds, beat: pedalDown.beat, priority: 1, order: order++,
          type: "pedal", channel: pedalDown.channel, value: 127,
          bytes: [0xB0 | ((pedalDown.channel || 1) - 1), PEDAL_CC, 127],
          synthetic: true
        });
      }
      return future.concat(synthetic).sort(compareTimelineEvents);
    }

    function dispatchEvent(event, targetMs) {
      const nowMs = nowFn();
      const timestamp = Math.max(nowMs, targetMs);
      if (!rawSend(event.bytes, timestamp)) return false;
      if (event.type === "noteOn") {
        const key = activeKey(event.channel, event.note);
        active.set(key, (active.get(key) || 0) + 1);
      } else if (event.type === "noteOff") {
        const key = activeKey(event.channel, event.note);
        const count = active.get(key) || 0;
        if (count <= 1) active.delete(key);
        else active.set(key, count - 1);
      }
      return true;
    }

    function finish() {
      stopTimer();
      if (activeCount() > 0) releaseActiveNotes();
      status = "finished";
      savedSeconds = timeline ? timeline.durationSeconds : 0;
      const snapshot = getState();
      if (typeof safeHooks.onTick === "function") safeHooks.onTick(snapshot);
      if (typeof safeHooks.onStateChange === "function") safeHooks.onStateChange(snapshot);
    }

    function tick() {
      if (status !== "playing" || !timeline) return getState();
      const nowMs = nowFn();
      const ahead = canQueueAhead();
      const horizon = ahead ? lookaheadMs : 0;
      while (index < events.length) {
        const event = events[index];
        const targetMs = anchorWall + (event.timeSeconds - anchorPlay) * 1000;
        if (targetMs > nowMs + horizon + 0.5) break;
        index += 1;
        if (!dispatchEvent(event, ahead ? targetMs : nowMs)) return getState();
      }
      const elapsed = anchorPlay + Math.max(0, (nowMs - anchorWall) / 1000);
      if (index >= events.length && elapsed >= timeline.durationSeconds - 0.001) {
        finish();
        return getState();
      }
      return notifyTick();
    }

    function startFrom(seconds) {
      const duration = timeline.durationSeconds;
      anchorPlay = clamp(Number(seconds) || 0, 0, duration);
      anchorWall = nowFn();
      savedSeconds = anchorPlay;
      events = upcomingEvents(anchorPlay);
      index = 0;
      status = "playing";
      if (timer == null) timer = setIntervalFn(() => { tick(); }, tickMs);
      tick();
      if (status === "playing") notifyState();
      return true;
    }

    function load(nextTimeline) {
      if (status === "playing" || status === "paused" || activeCount() > 0) stop();
      timeline = nextTimeline && Array.isArray(nextTimeline.events) && Array.isArray(nextTimeline.notes) ? nextTimeline : null;
      events = timeline ? timeline.events.slice() : [];
      index = 0;
      savedSeconds = 0;
      status = "idle";
      active.clear();
      notifyState();
      return Boolean(timeline);
    }

    function play() {
      if (!timeline || !timeline.notes.length) return false;
      if (status === "playing" || status === "paused" || activeCount() > 0) stop();
      return startFrom(0);
    }

    function pause() {
      if (status !== "playing" || !timeline) return false;
      const nowMs = nowFn();
      savedSeconds = clamp(anchorPlay + Math.max(0, (nowMs - anchorWall) / 1000), 0, timeline.durationSeconds);
      stopTimer();
      clearQueued();
      releaseActiveNotes();
      if (timeline.hasPedal) for (const channel of usedChannels()) controller(channel, PEDAL_CC, 0);
      status = "paused";
      notifyState();
      return true;
    }

    function resume() {
      if (status !== "paused" || !timeline) return false;
      if (savedSeconds >= timeline.durationSeconds - 1e-6) {
        finish();
        return true;
      }
      return startFrom(savedSeconds);
    }

    function stop() {
      if (status === "idle" && activeCount() === 0) return false;
      stopTimer();
      clearQueued();
      sendAllNotesOff(false);
      events = [];
      index = 0;
      savedSeconds = 0;
      status = "idle";
      active.clear();
      notifyState();
      return true;
    }

    function panic() {
      stopTimer();
      clearQueued();
      sendAllNotesOff(true);
      events = [];
      index = 0;
      savedSeconds = 0;
      status = "idle";
      active.clear();
      notifyState();
      return true;
    }

    function dispose() {
      try { panic(); } catch (_) { /* Best-effort cleanup. */ }
      timeline = null;
      events = [];
    }

    return {
      load, play, pause, resume, stop,
      allNotesOff: panic,
      panic,
      dispose,
      tick,
      getState,
      getTimeline: () => timeline
    };
  }

  function classifyPort(name, manufacturer) {
    const text = `${name || ""} ${manufacturer || ""}`.toLowerCase();
    const audioOnly = /headset|speaker|a2dp|bluetooth audio/.test(text) && !/midi/.test(text);
    if (!audioOnly && /bluetooth|ble[\s_-]?midi|\bble\b|wireless/.test(text)) {
      return { kind: "bluetooth-midi", label: "Bluetooth MIDI" };
    }
    if (/usb/.test(text)) return { kind: "usb", label: "USB MIDI" };
    return { kind: "system", label: "MIDI output" };
  }

  function isBleMidiUuid(value) {
    return String(value || "").trim().toLowerCase() === BLE_MIDI_SERVICE_UUID;
  }

  function createWebMidiBridge(options = {}) {
    const settings = options && typeof options === "object" ? options : {};
    const hasInjectedRequest = Object.prototype.hasOwnProperty.call(settings, "requestAccess");
    const requestAccess = settings.requestAccess;
    const autoReconnect = settings.autoReconnect !== false;
    const scheduleTimeout = settings.setTimeout || ((fn, ms) => globalThis.setTimeout(fn, ms));
    const scheduleClear = settings.clearTimeout || (id => globalThis.clearTimeout(id));

    const state = {
      supported: false,
      status: "idle",
      devices: [],
      selectedId: "",
      connectedId: "",
      connectedName: "",
      message: "",
      error: null,
      lastErrorCode: null
    };
    let access = null;
    let accessPromise = null;
    let output = null;
    let listeners = [];
    let lostConnection = false;
    let reconnecting = false;
    let lastDisconnectedId = "";
    let lastDisconnectedName = "";
    const testTimers = new Set();

    state.supported = detectSupport();
    if (!state.supported) {
      state.status = "unsupported";
      state.message = "This browser does not support Web MIDI. Use Chrome, Edge, Opera, or Firefox on a laptop, or the Sonora desktop app. On a phone, Chrome for Android supports Web MIDI for MIDI outputs that Android exposes; Safari on iPhone and iPad has no Web MIDI.";
    }

    function detectSupport() {
      if (hasInjectedRequest) return typeof requestAccess === "function";
      return typeof globalThis.navigator !== "undefined" && typeof globalThis.navigator.requestMIDIAccess === "function";
    }

    function getState() {
      return Object.assign({}, state, { devices: state.devices.map(device => Object.assign({}, device)) });
    }

    function subscribe(listener) {
      if (typeof listener !== "function") return () => {};
      listeners.push(listener);
      return () => { listeners = listeners.filter(item => item !== listener); };
    }

    function emit() {
      const snapshot = getState();
      for (const listener of listeners.slice()) {
        try { listener(snapshot); } catch (_) { /* Listener errors must not break MIDI I/O. */ }
      }
    }

    function update(patch) {
      Object.assign(state, patch);
      emit();
    }

    function clearTestTimers() {
      for (const id of testTimers) {
        try { scheduleClear(id); } catch (_) { /* Ignore stale timer ids. */ }
      }
      testTimers.clear();
    }

    function listPorts() {
      const ports = [];
      if (!access || !access.outputs) return ports;
      const add = port => {
        if (!port || port.type === "input") return;
        if (ports.some(item => item === port)) return;
        ports.push(port);
      };
      if (typeof access.outputs.forEach === "function") access.outputs.forEach(port => add(port));
      else if (Array.isArray(access.outputs)) access.outputs.forEach(port => add(port));
      return ports;
    }

    function deviceFromPort(port, index) {
      const classification = classifyPort(port.name, port.manufacturer);
      return {
        id: String(port.id ?? port.name ?? `output-${index}`),
        name: String(port.name || "MIDI output"),
        manufacturer: String(port.manufacturer || ""),
        state: port.state === "connected" ? "connected" : "disconnected",
        kind: classification.kind,
        kindLabel: classification.label
      };
    }

    function refreshDevices() {
      const ports = listPorts();
      const devices = ports.map(deviceFromPort);
      if (state.selectedId && !devices.some(device => device.id === state.selectedId)) state.selectedId = "";
      if (!state.selectedId && devices.length) {
        const preferred = devices.find(device => device.id === lastDisconnectedId) || devices[0];
        state.selectedId = preferred.id;
      }
      state.devices = devices;
      return devices;
    }

    function findPort(deviceId) {
      const id = String(deviceId ?? "");
      return listPorts().find(port => String(port.id ?? port.name ?? "") === id) || null;
    }

    function unbindOutput(port) {
      if (!port) return;
      try { if (port.onstatechange === handleAccessChange) port.onstatechange = null; } catch (_) { port.onstatechange = null; }
    }

    function bindOutput(port) {
      try { port.onstatechange = handleAccessChange; } catch (_) { /* Some mocks are frozen; access-level events still work. */ }
    }

    function closePort(port) {
      if (!port || typeof port.close !== "function") return;
      try {
        const result = port.close();
        if (result && typeof result.catch === "function") result.catch(() => {});
      } catch (_) { /* Closing a lost port can throw. */ }
    }

    function markLost() {
      if (!output) return;
      const lostName = state.connectedName || (output && output.name) || "Piano";
      const lostId = state.connectedId || (output && String(output.id ?? ""));
      unbindOutput(output);
      closePort(output);
      output = null;
      clearTestTimers();
      lostConnection = true;
      lastDisconnectedId = lostId;
      lastDisconnectedName = lostName;
      update({
        status: "disconnected",
        connectedId: "",
        connectedName: "",
        error: null,
        lastErrorCode: null,
        message: `${lostName} disconnected. Playback stopped; reconnect when it is available again.`
      });
    }

    function handleAccessChange() {
      if (!access) return;
      refreshDevices();
      if (output) {
        const stillThere = listPorts().some(port => port === output || String(port.id ?? "") === String(output.id ?? ""));
        if (output.state !== "connected" || !stillThere) {
          markLost();
          return;
        }
        emit();
        return;
      }
      if (autoReconnect && lostConnection && (lastDisconnectedId || lastDisconnectedName)) {
        const candidate = listPorts().find(port => {
          const idMatches = lastDisconnectedId && String(port.id ?? port.name ?? "") === lastDisconnectedId;
          const nameMatches = !lastDisconnectedId && lastDisconnectedName && String(port.name || "") === lastDisconnectedName;
          return (idMatches || nameMatches) && port.state === "connected";
        });
        if (candidate && !reconnecting) {
          reconnecting = true;
          const candidateId = String(candidate.id ?? candidate.name ?? "");
          Promise.resolve(connect(candidateId)).then(ok => {
            reconnecting = false;
            if (ok) {
              lostConnection = false;
              state.message = `Reconnected to ${state.connectedName}.`;
              emit();
            }
          }, () => { reconnecting = false; });
          return;
        }
      }
      emit();
    }

    function ensureAccess() {
      if (access) return Promise.resolve(access);
      if (!state.supported) {
        const error = new Error(state.message || "Web MIDI is not supported in this browser.");
        error.code = "unsupported";
        update({ status: "unsupported", error: error.message, lastErrorCode: "unsupported", message: error.message });
        return Promise.reject(error);
      }
      if (accessPromise) return accessPromise;
      update({ status: "requesting", message: "Waiting for MIDI permission in your browser…", error: null, lastErrorCode: null });
      let request;
      try {
        request = hasInjectedRequest
          ? Promise.resolve().then(() => requestAccess({ sysex: false }))
          : Promise.resolve(globalThis.navigator.requestMIDIAccess({ sysex: false }));
      } catch (error) {
        request = Promise.reject(error);
      }
      accessPromise = request.then(nextAccess => {
        accessPromise = null;
        access = nextAccess;
        try { access.onstatechange = handleAccessChange; } catch (_) { /* Optional in minimal mocks. */ }
        const devices = refreshDevices();
        if (state.connectedId && output && output.state === "connected") {
          update({ status: "connected" });
        } else {
          update({
            status: devices.length ? "idle" : "no-device",
            message: devices.length
              ? "MIDI access granted. Choose a device and press Connect piano."
              : "No MIDI output device found. Connect the piano by USB, or pair Bluetooth MIDI in your system settings, then press Scan devices."
          });
        }
        return access;
      }, error => {
        accessPromise = null;
        access = null;
        const denied = error && (error.name === "NotAllowedError" || error.name === "SecurityError" || error.code === "permission-denied");
        const unsupported = error && error.code === "unsupported";
        const code = denied ? "permission-denied" : unsupported ? "unsupported" : "error";
        const message = denied
          ? "MIDI permission was denied. Allow MIDI access for this site in browser settings and try again."
          : unsupported
            ? "This browser does not support Web MIDI."
            : `Could not open MIDI access: ${error && error.message ? error.message : "unknown error"}.`;
        const wrapped = new Error(message);
        wrapped.code = code;
        update({ status: code, error: message, lastErrorCode: code, message, connectedId: "", connectedName: "" });
        throw wrapped;
      });
      return accessPromise;
    }

    function scan() {
      if (!state.supported) return Promise.resolve(getState());
      return ensureAccess().then(() => {
        const devices = refreshDevices();
        if (output && output.state === "connected" && state.status === "connected") {
          emit();
          return getState();
        }
        const message = devices.length
          ? `Found ${devices.length} MIDI output${devices.length === 1 ? "" : "s"}. Choose the KAWAI KDP120 (or other piano) and press Connect piano.`
          : "No MIDI output device found. Connect the piano by USB, or pair Bluetooth MIDI in your system settings, then press Scan devices.";
        update({ status: devices.length ? "idle" : "no-device", message, error: null, lastErrorCode: null });
        return getState();
      }, () => getState());
    }

    function connect(deviceId) {
      if (!state.supported) {
        update({ status: "unsupported", connectedId: "", connectedName: "" });
        return Promise.resolve(false);
      }
      return ensureAccess().then(() => {
        refreshDevices();
        let targetId = deviceId != null && String(deviceId) !== "" ? String(deviceId) : state.selectedId;
        if (!targetId && state.devices.length) targetId = (state.devices.find(device => device.id === lastDisconnectedId) || state.devices[0]).id;
        const port = targetId ? findPort(targetId) : null;
        if (!port) {
          update({
            status: state.devices.length ? "idle" : "no-device",
            connectedId: "",
            connectedName: "",
            error: state.devices.length ? "Choose a MIDI output device." : "No MIDI output device found.",
            message: state.devices.length
              ? "Choose a MIDI output device, then press Connect piano."
              : "No MIDI output device found. Connect the piano by USB, or pair Bluetooth MIDI in your system settings, then press Scan devices."
          });
          return false;
        }
        if (output && output !== port) {
          unbindOutput(output);
          closePort(output);
          output = null;
        }
        state.selectedId = targetId;
        return Promise.resolve().then(() => {
          update({ status: "connecting", connectedId: "", connectedName: "", message: `Opening ${port.name || "MIDI output"}…`, error: null, lastErrorCode: null });
          if (typeof port.open === "function") return port.open();
          return undefined;
        }).then(() => {
          if (port.state !== "connected") {
            const error = new Error(`${port.name || "MIDI output"} did not open.`);
            error.code = "not-open";
            throw error;
          }
          output = port;
          bindOutput(port);
          lostConnection = false;
          lastDisconnectedId = "";
          lastDisconnectedName = "";
          const classification = classifyPort(port.name, port.manufacturer);
          update({
            status: "connected",
            connectedId: targetId,
            connectedName: String(port.name || "MIDI output"),
            error: null,
            lastErrorCode: null,
            message: `Connected to ${port.name || "MIDI output"} (${classification.label}). Ready to play.`
          });
          return true;
        }).catch(error => {
          if (output === port) {
            unbindOutput(port);
            closePort(port);
            output = null;
          }
          const message = `Could not open ${port.name || "MIDI output"}: ${error && error.message ? error.message : "connection failed"}.`;
          update({
            status: "error",
            connectedId: "",
            connectedName: "",
            error: message,
            lastErrorCode: error && error.code ? error.code : "open-failed",
            message
          });
          return false;
        });
      }, () => false);
    }

    function disconnect() {
      clearTestTimers();
      lostConnection = false;
      reconnecting = false;
      if (output) {
        unbindOutput(output);
        closePort(output);
        output = null;
      }
      update({
        status: "disconnected",
        connectedId: "",
        connectedName: "",
        message: "Disconnected from piano.",
        error: null,
        lastErrorCode: null
      });
      return true;
    }

    function send(bytes, timestamp) {
      if (!output || state.status !== "connected") {
        const error = new Error("No MIDI piano is connected.");
        error.code = "not-connected";
        throw error;
      }
      if (!Array.isArray(bytes) && !(bytes instanceof Uint8Array)) throw new TypeError("MIDI data must be a byte array.");
      const data = Array.from(bytes);
      if (!data.length || data.some(value => !Number.isInteger(value) || value < 0 || value > 255)) {
        throw new TypeError("MIDI data contains invalid bytes.");
      }
      try {
        if (typeof timestamp === "number" && Number.isFinite(timestamp)) output.send(data, Math.max(0, timestamp));
        else output.send(data);
        return true;
      } catch (error) {
        if (output && output.state !== "connected") markLost();
        throw error;
      }
    }

    function clear() {
      try {
        if (output && typeof output.clear === "function") output.clear();
      } catch (_) { /* clear() is optional and not in Chromium. */ }
    }

    function canClear() {
      return Boolean(output && typeof output.clear === "function");
    }

    function testNote(note = 60, velocity = 80, durationMs = 350) {
      if (!output || state.status !== "connected") {
        const error = new Error("Connect a piano before sending a test note.");
        error.code = "not-connected";
        throw error;
      }
      const midiNote = clamp(Math.round(Number(note) || 60), 0, 127);
      const midiVelocity = clamp(Math.round(Number(velocity) || 80), 1, 127);
      const length = clamp(Number(durationMs) || 350, 50, 3000);
      send([0x90, midiNote, midiVelocity]);
      let fired = false;
      let timerId;
      const finish = () => {
        fired = true;
        testTimers.delete(timerId);
        try {
          if (output && state.status === "connected") send([0x80, midiNote, 0]);
        } catch (_) { /* Device disappeared before the test note ended. */ }
      };
      timerId = scheduleTimeout(finish, length);
      if (!fired) testTimers.add(timerId);
      return true;
    }

    return {
      supported: () => state.supported,
      getState,
      subscribe,
      scan,
      connect,
      disconnect,
      send,
      clear,
      canClear,
      testNote,
      refresh: handleAccessChange
    };
  }

  return {
    BLE_MIDI_SERVICE_UUID,
    PEDAL_CC,
    ALL_NOTES_OFF_CC,
    ALL_SOUND_OFF_CC,
    RESET_CONTROLLERS_CC,
    clampTempo,
    clampTranspose,
    clampVelocityPercent,
    normalizeHand,
    normalizeStaff,
    parseMeter,
    parsePitch,
    buildTimeline,
    beatAtSeconds,
    positionAtSeconds,
    formatTime,
    createMidiPlayer,
    classifyPort,
    isBleMidiUuid,
    createWebMidiBridge,
    _internal: { buildMeasureMap, buildTempoMap, pedalValue, mergeTies }
  };
});
