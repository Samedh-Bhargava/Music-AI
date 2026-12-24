(function (root, factory) {
  const isNode = typeof module !== "undefined" && module.exports;
  const practice = isNode ? require("./practice") : root.SonoraPractice;
  const instruments = isNode ? require("./instruments") : root.SonoraInstruments;
  const guidance = isNode ? require("./guidance") : root.SonoraGuidance;
  const mic = factory(practice, instruments, guidance);
  if (isNode) module.exports = mic;
  root.SonoraMic = mic;
})(globalThis, function (practice, instruments, guidance) {
  "use strict";

  const MIN_FREQ = 55;
  const MAX_FREQ = 1800;

  function frequencyToMidiFloat(freq) {
    const value = Number(freq);
    if (!Number.isFinite(value) || value < MIN_FREQ || value > MAX_FREQ) return null;
    return 69 + 12 * Math.log2(value / 440);
  }

  function frequencyToNote(freq) {
    const value = frequencyToMidiFloat(freq);
    if (value == null) return null;
    const midi = Math.max(0, Math.min(127, Math.round(value)));
    return { midi, cents: Math.round((value - midi) * 100), pitch: instruments.pitchFromMidi(midi) };
  }

  function frequencyToMidi(freq) {
    const note = frequencyToNote(freq);
    return note ? note.midi : null;
  }

  function pitchMatches(freq, targetMidi, toleranceCents = 40) {
    const value = frequencyToMidiFloat(freq);
    if (value == null) return false;
    return Math.abs(value - Number(targetMidi)) * 100 <= toleranceCents;
  }

  /* Autocorrelation pitch estimate for one mono frame. Returns 0 for silence
     or when no clear periodic signal is found. */
  function estimateFrequency(samples, sampleRate) {
    const size = samples ? samples.length : 0;
    const rate = Number(sampleRate);
    if (!size || !Number.isFinite(rate) || rate <= 0) return 0;
    let mean = 0;
    for (let i = 0; i < size; i++) mean += samples[i];
    mean /= size;
    let energy = 0;
    for (let i = 0; i < size; i++) {
      const value = samples[i] - mean;
      energy += value * value;
    }
    const rms = Math.sqrt(energy / size);
    if (rms < 0.008) return 0;
    const minLag = Math.max(2, Math.floor(rate / 1500));
    const maxLag = Math.min(size - 2, Math.floor(rate / 50));
    if (maxLag <= minLag + 1) return 0;
    const corr = new Float32Array(maxLag + 2);
    let maxCorr = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < size - lag; i++) sum += (samples[i] - mean) * (samples[i + lag] - mean);
      corr[lag] = sum / (size - lag);
      if (corr[lag] > maxCorr) maxCorr = corr[lag];
    }
    if (maxCorr <= 0) return 0;
    const threshold = maxCorr * 0.82;
    let bestLag = -1;
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (corr[lag] >= threshold && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
        bestLag = lag;
        break;
      }
    }
    if (bestLag < 0) return 0;
    const before = corr[bestLag - 1];
    const current = corr[bestLag];
    const after = corr[bestLag + 1];
    const denom = before - 2 * current + after;
    const shift = denom !== 0 ? 0.5 * (before - after) / denom : 0;
    const lag = bestLag + Math.max(-0.5, Math.min(0.5, shift));
    const freq = rate / lag;
    return freq >= MIN_FREQ && freq <= MAX_FREQ ? Math.round(freq * 100) / 100 : 0;
  }

  /* Turns a stream of pitch frames into clean note attacks and releases so
     the microphone grades notes like MIDI key presses. */
  function createMicTracker(options = {}) {
    const minStableMs = Math.max(10, Number(options.minStableMs) || 70);
    const releaseMs = Math.max(20, Number(options.releaseMs) || 140);
    const centsTolerance = Math.max(5, Number(options.centsTolerance) || 45);
    let candidate = null;
    let active = null;
    let quietSince = null;

    function reset() {
      candidate = null;
      active = null;
      quietSince = null;
    }

    function feed(freq, timeMs) {
      const now = Number(timeMs);
      const events = [];
      if (!Number.isFinite(now)) return events;
      const note = frequencyToNote(freq);
      if (!note) {
        candidate = null;
        if (active) {
          if (quietSince == null) quietSince = now;
          if (now - quietSince >= releaseMs) {
            events.push({ type: "release", midi: active.midi, heldMs: Math.max(0, Math.round(quietSince - active.startedAt)), at: quietSince });
            active = null;
            quietSince = null;
          }
        }
        return events;
      }
      if (active && active.midi !== note.midi) {
        events.push({ type: "release", midi: active.midi, heldMs: Math.max(0, Math.round(now - active.startedAt)), at: now });
        active = null;
        quietSince = null;
      }
      if (quietSince != null) quietSince = null;
      if (!candidate || candidate.midi !== note.midi || Math.abs(candidate.cents - note.cents) > centsTolerance * 2) {
        candidate = { midi: note.midi, cents: note.cents, since: now };
      }
      if ((!active || active.midi !== note.midi) && now - candidate.since >= minStableMs) {
        active = { midi: note.midi, startedAt: candidate.since, cents: note.cents };
        quietSince = null;
        events.push({ type: "attack", midi: note.midi, cents: note.cents, at: candidate.since });
      }
      return events;
    }

    return {
      feed,
      reset,
      get active() { return active ? { ...active } : null; },
      get candidate() { return candidate ? { ...candidate } : null; }
    };
  }

  function expectedHoldMs(instrument, step, tempo, options = {}) {
    let beats = 1;
    if (guidance && guidance.describeStep) {
      const info = guidance.describeStep(instrument, step, options);
      if (info.items.length) beats = Math.max(...info.items.map(item => Number(item.beats) || 1));
    } else if (Array.isArray(step?.notes) && step.notes.length) {
      beats = Math.max(...step.notes.map(note => Number(note.duration) || 1));
    }
    const bpm = Number(tempo) > 0 ? Number(tempo) : 96;
    return Math.max(120, Math.round(beats * 60000 / bpm));
  }

  function noteTimingScore(heldMs, expectedMs) {
    const held = Math.max(0, Number(heldMs) || 0);
    const expected = Math.max(120, Number(expectedMs) || 0);
    return Math.max(0, Math.min(100, Math.round(held / expected * 100)));
  }

  function timingSummary(hits) {
    const list = (Array.isArray(hits) ? hits : []).filter(item => item && Number.isFinite(Number(item.score)));
    if (!list.length) {
      return { count: 0, accuracy: null, grade: "No mic timing yet", averageHeldMs: 0, averageExpectedMs: 0 };
    }
    const count = list.length;
    const accuracy = Math.round(list.reduce((sum, item) => sum + Number(item.score), 0) / count);
    return {
      count,
      accuracy,
      grade: practice.gradeFor(accuracy, count),
      averageHeldMs: Math.round(list.reduce((sum, item) => sum + (Number(item.heldMs) || 0), 0) / count),
      averageExpectedMs: Math.round(list.reduce((sum, item) => sum + (Number(item.expectedMs) || 0), 0) / count)
    };
  }

  return Object.freeze({
    MIN_FREQ,
    MAX_FREQ,
    frequencyToMidiFloat,
    frequencyToNote,
    frequencyToMidi,
    pitchMatches,
    estimateFrequency,
    createMicTracker,
    expectedHoldMs,
    noteTimingScore,
    timingSummary
  });
});
