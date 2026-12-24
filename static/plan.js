(function (root, factory) {
  const plan = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = plan;
  root.SonoraPlan = plan;
})(globalThis, function () {
  "use strict";

  const WEAK_THRESHOLD = 80;
  const MAX_RUNS = 40;

  function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function clampPercent(value, fallback = 0) {
    return Math.max(0, Math.min(100, Math.round(finite(value, fallback))));
  }

  // Keep only the fields a progress run needs. Runs arrive from local storage
  // and from the cloud library, so both shapes are cleaned the same way.
  function sanitizeRun(run) {
    if (!run || typeof run !== "object" || !Number.isFinite(Number(run.accuracy))) return null;
    const measures = Array.isArray(run.measures) ? run.measures.filter(row => row && Number.isFinite(Number(row.measure))).map(row => {
      const total = Math.max(0, finite(row.total));
      const clean = Math.min(total, Math.max(0, finite(row.clean)));
      return {
        measure: Math.max(1, Math.round(Number(row.measure))),
        total,
        clean,
        skipped: Math.max(0, finite(row.skipped)),
        wrong: Math.max(0, finite(row.wrong)),
        accuracy: clampPercent(row.accuracy, total ? clean / total * 100 : 0)
      };
    }) : [];
    const clean = { ...run, measures };
    clean.id = String(run.id || "");
    clean.date = String(run.date || "");
    clean.projectId = run.projectId == null ? "" : String(run.projectId);
    clean.projectTitle = String(run.projectTitle || "");
    clean.kind = String(run.kind || "coach");
    clean.accuracy = clampPercent(run.accuracy);
    return clean;
  }

  // Merge runs stored in the score (synced with the cloud library) and runs
  // saved on this device. Duplicate runs (same id) count once.
  function progressRecords(project, history) {
    const byId = new Map();
    const remoteRuns = Array.isArray(project?.practiceProgress?.runs) ? project.practiceProgress.runs : [];
    const candidates = [...remoteRuns];
    for (const run of Array.isArray(history) ? history : []) {
      if (!project || !project.id || run?.projectId === project.id) candidates.push(run);
    }
    for (const run of candidates) {
      const clean = sanitizeRun(run);
      if (!clean) continue;
      const key = clean.id || `${clean.date}|${clean.kind}|${clean.accuracy}`;
      if (!byId.has(key)) byId.set(key, clean);
    }
    return [...byId.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, MAX_RUNS);
  }

  function aggregateMeasures(records) {
    const map = new Map();
    for (const record of Array.isArray(records) ? records : []) {
      for (const row of Array.isArray(record?.measures) ? record.measures : []) {
        const measure = Math.max(1, Math.round(finite(row.measure, 1)));
        if (!map.has(measure)) map.set(measure, { measure, attempts: 0, total: 0, clean: 0, skipped: 0, wrong: 0, lastAccuracy: null, lastPracticed: "", sources: {} });
        const item = map.get(measure);
        const total = Math.max(0, finite(row.total));
        const clean = Math.min(total, Math.max(0, finite(row.clean)));
        const accuracy = Number.isFinite(Number(row.accuracy)) ? clampPercent(row.accuracy) : (total ? clampPercent(clean / total * 100) : 0);
        item.attempts += 1;
        item.total += total;
        item.clean += clean;
        item.skipped += Math.max(0, finite(row.skipped));
        item.wrong += Math.max(0, finite(row.wrong));
        const date = String(record.date || "");
        if (item.lastAccuracy == null || date >= item.lastPracticed) {
          item.lastPracticed = date;
          item.lastAccuracy = accuracy;
        }
        item.sources[record.kind || "coach"] = (item.sources[record.kind || "coach"] || 0) + 1;
      }
    }
    return [...map.values()]
      .map(item => ({ ...item, accuracy: item.total ? clampPercent(item.clean / item.total * 100) : 0 }))
      .sort((a, b) => a.measure - b.measure);
  }

  function describeReason(item, threshold) {
    const parts = [];
    if (item.accuracy < threshold) parts.push(`First-try accuracy ${item.accuracy}% over ${item.attempts} run${item.attempts === 1 ? "" : "s"}`);
    else parts.push(`Last run ${item.lastAccuracy}% · overall ${item.accuracy}%`);
    if (item.skipped > 0) parts.push(`${item.skipped} skipped note${item.skipped === 1 ? "" : "s"}`);
    if (item.wrong > 0) parts.push(`${item.wrong} wrong press${item.wrong === 1 ? "" : "es"}`);
    return parts.join(" · ");
  }

  function weakMeasures(measures, threshold = WEAK_THRESHOLD) {
    return (Array.isArray(measures) ? measures : [])
      .filter(item => {
        if (!item || !item.attempts) return false;
        if (item.accuracy < threshold) return true;
        if (finite(item.skipped) > 0 || finite(item.wrong) > 0) return true;
        return item.lastAccuracy != null && item.lastAccuracy < threshold;
      })
      .map(item => ({
        ...item,
        reason: describeReason(item, threshold),
        priority: (100 - item.accuracy) + item.skipped * 4 + item.wrong * 2
      }))
      .sort((a, b) => b.priority - a.priority || a.measure - b.measure || b.attempts - a.attempts);
  }

  function noteCountInRange(project, startMeasure, endMeasure) {
    const notes = Array.isArray(project?.notes) ? project.notes : [];
    return notes.filter(note => {
      const measure = Number(note?.measure) || 1;
      return measure >= startMeasure && measure <= endMeasure;
    }).length;
  }

  function makeItem(project, startMeasure, endMeasure, extra = {}) {
    const measures = [];
    for (let measure = startMeasure; measure <= endMeasure; measure++) measures.push(measure);
    return {
      startMeasure,
      endMeasure,
      measures,
      label: startMeasure === endMeasure ? `Measure ${startMeasure}` : `Measures ${startMeasure}–${endMeasure}`,
      notes: noteCountInRange(project, startMeasure, endMeasure),
      accuracy: null,
      attempts: 0,
      reason: "",
      ...extra
    };
  }

  function buildPracticePlan(project, history, options = {}) {
    const threshold = Number.isFinite(Number(options.threshold)) ? Number(options.threshold) : WEAK_THRESHOLD;
    const records = progressRecords(project, history);
    const graded = records.filter(record => Array.isArray(record.measures) && record.measures.length);
    const maxMeasure = Math.max(1, Number(project?.measureCount) || 1, ...(Array.isArray(project?.notes) ? project.notes.map(note => Number(note.measure) || 1) : []));
    const measures = aggregateMeasures(graded).filter(item => item.measure <= maxMeasure);
    const weak = weakMeasures(measures, threshold);
    const items = [];
    if (weak.length) {
      // Merge adjacent weak measures so one coach run can cover them together.
      const ordered = [...weak].sort((a, b) => a.measure - b.measure);
      let group = null;
      const flush = () => {
        if (!group) return;
        const weight = group.reduce((sum, item) => sum + Math.max(1, item.total), 0) || 1;
        const accuracy = Math.round(group.reduce((sum, item) => sum + item.accuracy * Math.max(1, item.total), 0) / weight);
        const attempts = Math.max(...group.map(item => item.attempts));
        const reasons = group.map(item => `Measure ${item.measure}: ${item.reason}`);
        items.push(makeItem(project, group[0].measure, group[group.length - 1].measure, { accuracy, attempts, reason: reasons.join(" · ") }));
        group = null;
      };
      for (const item of ordered) {
        if (group && item.measure <= group[group.length - 1].measure + 1) group.push(item);
        else { flush(); group = [item]; }
      }
      flush();
      items.sort((a, b) => a.accuracy - b.accuracy || a.startMeasure - b.startMeasure);
    } else if (measures.length) {
      const weakest = [...measures].sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)[0];
      items.push(makeItem(project, weakest.measure, weakest.measure, {
        accuracy: weakest.accuracy,
        attempts: weakest.attempts,
        reason: `No weak measures right now. Polish measure ${weakest.measure}, your lowest score at ${weakest.accuracy}%.`
      }));
    } else {
      items.push(makeItem(project, 1, maxMeasure, {
        accuracy: null,
        attempts: 0,
        reason: "No coach results yet. Run the Guided Coach to find weak measures, or start with the full score."
      }));
    }
    const hasHistory = graded.length > 0;
    let summary;
    if (weak.length) {
      const first = items[0];
      summary = first && first.startMeasure !== first.endMeasure
        ? `${weak.length} weak measure${weak.length === 1 ? "" : "s"} found: ${weak.map(item => item.measure).join(", ")}. Weakest is measure ${weak[0].measure} (${weak[0].accuracy}%); practice measures ${first.startMeasure}–${first.endMeasure} first.`
        : `${weak.length} weak measure${weak.length === 1 ? "" : "s"} found: ${weak.map(item => item.measure).join(", ")}. Start with measure ${weak[0].measure} (${weak[0].accuracy}%).`;
    }
    else if (hasHistory) summary = "No weak measures left from your practice results. Keep the recommended measure polished.";
    else summary = `No practice results yet. The plan starts with measures 1–${maxMeasure}.`;
    return { items, weakMeasures: weak.map(item => item.measure), measures, hasHistory, threshold, summary };
  }

  return { WEAK_THRESHOLD, sanitizeRun, progressRecords, aggregateMeasures, weakMeasures, buildPracticePlan };
});
