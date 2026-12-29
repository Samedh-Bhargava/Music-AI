/*
 * Pure helpers for the saved Analyze job record.
 * Used by app.js and tested in static/test-job-store.js. No DOM access here.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SonoraJobStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const KEY = "sonora.analysis-job.v1";
  const KINDS = ["score", "audio", "video"];
  const TERMINAL_STAGES = ["completed", "failed", "cancelled", "not_found"];
  const MAX_AGE_MS = 24 * 60 * 60 * 1000;
  const MISSING_TEXT = "That job was not found. It may have expired.";
  const CLOSE_PAGE_NOTE = "You can close this page. Sonora resumes the job when you come back, unless the server restarts.";

  function cleanRecord(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const id = typeof value.id === "string" ? value.id.trim() : "";
    if (!id) return null;
    const startedAt = Number(value.startedAt);
    return {
      id,
      kind: KINDS.includes(value.kind) ? value.kind : "audio",
      startedAt: Number.isFinite(startedAt) && startedAt > 0 ? Math.round(startedAt) : 0
    };
  }

  function encode(record) {
    const clean = cleanRecord(record);
    return clean ? JSON.stringify(clean) : "";
  }

  function decode(raw) {
    if (!raw || typeof raw !== "string") return null;
    try {
      return cleanRecord(JSON.parse(raw));
    } catch (_) {
      return null;
    }
  }

  function isStale(record, now = Date.now(), maxAgeMs = MAX_AGE_MS) {
    const clean = cleanRecord(record);
    if (!clean) return true;
    if (!clean.startedAt) return false;
    return now - clean.startedAt > maxAgeMs;
  }

  function isTerminal(stage) {
    return TERMINAL_STAGES.includes(String(stage || ""));
  }

  function isSameRecord(a, b) {
    const left = cleanRecord(a);
    const right = cleanRecord(b);
    return Boolean(left && right && left.id === right.id);
  }

  // Progress line under the progress bar. Only an active job promises a resume.
  function progressLabel(job, options = {}) {
    const stage = String(job?.stage || "queued");
    let label = String(job?.message || "Working…");
    if (stage === "queued" && job?.queuePosition) label = `Waiting in line, position ${job.queuePosition}. ${label}`;
    if (job?.etaSeconds != null) label += ` About ${Math.max(1, Math.round(job.etaSeconds))} seconds to go.`;
    if (stage === "queued" || stage === "running") label += ` ${CLOSE_PAGE_NOTE}`;
    if (options.resuming && !isTerminal(stage)) label = `Resuming your last analysis job. ${label}`;
    return label;
  }

  function countText(count, singular, plural = `${singular}s`) {
    const value = Number(count) || 0;
    return `${value} ${value === 1 ? singular : plural}`;
  }

  return { KEY, KINDS, TERMINAL_STAGES, MAX_AGE_MS, MISSING_TEXT, CLOSE_PAGE_NOTE, cleanRecord, encode, decode, isStale, isTerminal, isSameRecord, progressLabel, countText };
});
