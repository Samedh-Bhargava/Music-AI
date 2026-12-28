(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SonoraReview = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Fallback for projects saved before the server sent reviewThreshold.
  const DEFAULT_REVIEW_THRESHOLD = 0.45;
  const RANGE_LABELS = {
    Piano: "A0 to C8",
    Guitar: "E2 to E6",
    Violin: "G3 to G7",
    Flute: "C4 to C7",
    Other: "full MIDI range"
  };
  const LOW_ACTIVATION_REASON = "Low activation";
  const CONFIDENCE_HELP = "Average note activation. High, Medium, or Check this is a plain guide to how strongly the model heard the notes. It is not a calibrated probability that a note is correct.";

  function reviewThreshold(analysis) {
    const value = Number(analysis && analysis.reviewThreshold);
    return Number.isFinite(value) && value > 0 && value < 1 ? value : DEFAULT_REVIEW_THRESHOLD;
  }

  function activationWord(score) {
    if (score == null || score === "") return "";
    const value = Number(score);
    if (!Number.isFinite(value)) return "";
    if (value >= 0.75) return "High";
    if (value >= 0.5) return "Medium";
    return "Check this";
  }

  function rangeLabel(instrument) {
    return RANGE_LABELS[instrument] || RANGE_LABELS.Other;
  }

  function beatsPerBar(meter) {
    const match = /^(\d+)\s*\/\s*(\d+)$/.exec(String(meter || ""));
    if (!match) return 4;
    const numerator = Number(match[1]);
    const denominator = Number(match[2]);
    if (!numerator || !denominator) return 4;
    return numerator * 4 / denominator;
  }

  function duplicateNoteIds(notes) {
    const groups = new Map();
    for (const note of notes || []) {
      const key = [
        String(note.part || "P1"),
        String(note.voice || "1"),
        String(note.pitch || ""),
        Number(note.measure) || 0,
        Number(note.beat) || 0
      ].join("|");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(note.id);
    }
    const duplicates = new Set();
    for (const ids of groups.values()) {
      if (ids.length > 1) ids.forEach(id => { if (id != null) duplicates.add(id); });
    }
    return duplicates;
  }

  function noteReasons(note, context) {
    const options = context || {};
    const reasons = [];
    const seen = new Set();
    const add = reason => {
      const text = String(reason || "").trim();
      if (!text || seen.has(text)) return;
      seen.add(text);
      reasons.push(text);
    };
    if (note && Array.isArray(note.reviewReasons)) note.reviewReasons.forEach(add);
    if (!note) return reasons;
    const threshold = reviewThreshold(options.analysis);
    if (note.confidence != null && Number.isFinite(Number(note.confidence)) && Number(note.confidence) < threshold) {
      add(LOW_ACTIVATION_REASON);
    }
    const instrument = typeof options.instrumentOf === "function"
      ? (options.instrumentOf(note) || options.instrument || "Piano")
      : (options.instrument || "Piano");
    const range = typeof options.rangeOf === "function"
      ? options.rangeOf(note)
      : (Array.isArray(options.range) ? options.range : null);
    const midi = options.midiOf ? Number(options.midiOf(note.pitch)) : Number(options.midi);
    if (Array.isArray(range) && Number.isFinite(midi) && (midi < range[0] || midi > range[1])) {
      const label = typeof options.rangeLabelOf === "function"
        ? (options.rangeLabelOf(note, instrument, range) || rangeLabel(instrument))
        : rangeLabel(instrument);
      add(`Outside the ${String(instrument).toLowerCase()} range (${label})`);
    }
    const bar = Number.isFinite(Number(options.barBeats)) ? Number(options.barBeats) : beatsPerBar(options.meter);
    if (
      Number.isFinite(Number(note.beat)) &&
      Number.isFinite(Number(note.duration)) &&
      Number(note.beat) + Number(note.duration) > bar + 0.001
    ) {
      add("Extends past the bar line");
    }
    if (options.duplicateIds && options.duplicateIds.has(note.id)) add("Exact duplicate");
    return reasons;
  }

  function flaggedNotes(project, context) {
    const notes = Array.isArray(project && project.notes) ? project.notes : [];
    const options = Object.assign({}, context || {}, {
      analysis: project && project.analysis,
      instrument: (project && project.instrument) || (context && context.instrument) || "Piano",
      meter: (project && project.meter) || (context && context.meter),
      duplicateIds: (context && context.duplicateIds) || duplicateNoteIds(notes)
    });
    const ordered = typeof options.sort === "function" ? options.sort(notes) : notes;
    return ordered
      .map(note => ({ note, reasons: noteReasons(note, options) }))
      .filter(item => item.reasons.length > 0);
  }

  return {
    DEFAULT_REVIEW_THRESHOLD,
    CONFIDENCE_HELP,
    LOW_ACTIVATION_REASON,
    activationWord,
    beatsPerBar,
    duplicateNoteIds,
    flaggedNotes,
    noteReasons,
    rangeLabel,
    reviewThreshold
  };
});
