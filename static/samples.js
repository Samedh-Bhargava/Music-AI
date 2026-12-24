(function (root, factory) {
  const samples = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = samples;
  root.SonoraSamples = samples;
})(globalThis, function () {
  "use strict";

  // Root notes of the bundled sample bank. Other pitches are played by
  // resampling the nearest root with a playback rate.
  const SAMPLE_ROOTS = {
    Piano: [48, 60, 72, 84],
    Guitar: [40, 52, 64, 76],
    Violin: [55, 67, 79, 91],
    Flute: [60, 72, 84, 96]
  };
  const SAMPLE_SECONDS = { Piano: 2.2, Guitar: 2.0, Violin: 1.4, Flute: 1.4 };
  const SUSTAINED = { Piano: false, Guitar: false, Violin: true, Flute: true };
  const SOUNDS = Object.keys(SAMPLE_ROOTS);

  function sampleUrl(sound, root) {
    return `/static/samples/${String(sound).toLowerCase()}-${root}.wav`;
  }

  function hasSamples(sound) {
    return Boolean(SAMPLE_ROOTS[sound]);
  }

  function nearestRoot(sound, midi) {
    const roots = SAMPLE_ROOTS[sound];
    if (!roots || !roots.length) return null;
    const value = Math.round(Number(midi));
    if (!Number.isFinite(value)) return null;
    let best = roots[0];
    let bestGap = Math.abs(value - best);
    for (const root of roots.slice(1)) {
      const gap = Math.abs(value - root);
      if (gap < bestGap) { best = root; bestGap = gap; }
    }
    return best;
  }

  function sampleFor(sound, midi) {
    if (!hasSamples(sound)) return null;
    const value = Math.round(Number(midi));
    if (!Number.isFinite(value)) return null;
    const root = nearestRoot(sound, value);
    if (root == null) return null;
    const rawRate = Math.pow(2, (value - root) / 12);
    return {
      sound,
      midi: value,
      root,
      url: sampleUrl(sound, root),
      playbackRate: Math.round(Math.max(0.5, Math.min(2, rawRate)) * 10000) / 10000,
      naturalSeconds: SAMPLE_SECONDS[sound] || 1.5,
      sustained: Boolean(SUSTAINED[sound])
    };
  }

  function sampleUrlsFor(sound) {
    const roots = SAMPLE_ROOTS[sound];
    return roots ? roots.map(root => sampleUrl(sound, root)) : [];
  }

  function allSampleUrls() {
    return SOUNDS.flatMap(sound => sampleUrlsFor(sound));
  }

  /* How long the recorded sample should sound for one written note. Held
     sounds stop with the note; struck and plucked sounds ring a little. */
  function ringSeconds(sample, duration) {
    if (!sample) return Math.max(0.1, Number(duration) || 0.5);
    const natural = Math.max(0.1, Number(sample.naturalSeconds) || 1.5);
    const written = Math.max(0.08, Number(duration) || 0.5);
    if (sample.sustained) return Math.min(natural, written + 0.05);
    return Math.min(natural, Math.max(0.6, written + 0.35));
  }

  return Object.freeze({
    SAMPLE_ROOTS,
    SAMPLE_SECONDS,
    SUSTAINED,
    SOUNDS,
    sampleUrl,
    hasSamples,
    nearestRoot,
    sampleFor,
    sampleUrlsFor,
    allSampleUrls,
    ringSeconds
  });
});
