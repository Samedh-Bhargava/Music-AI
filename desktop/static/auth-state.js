/*
 * Pure helpers for the Sonora server sign-in state.
 * Used by app.js and tested in static/test-auth.js. No DOM access here.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.SonoraAuthState = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function authRequired(health) {
    return Boolean(health && health.authentication && health.authentication.required === true);
  }

  function signedIn(cloud) {
    return Boolean(cloud && cloud.user);
  }

  function needsSignIn(health, cloud) {
    return authRequired(health) && !signedIn(cloud);
  }

  function backendStatus(health, cloud) {
    if (!health) return { text: "AI server offline", state: "offline", needsSignIn: false };
    if (needsSignIn(health, cloud)) return { text: "Sign in to analyze", state: "signin", needsSignIn: true };
    const models = health.models || {};
    const score = Boolean(models.score_ocr && models.score_ocr.available);
    const audio = Boolean(models.audio_transcription && models.audio_transcription.available);
    if (score && audio) return { text: "AI server ready", state: "ready", needsSignIn: false };
    if (score || audio) return { text: `${score ? "Score OCR" : "Audio model"} ready`, state: "ready", needsSignIn: false };
    return { text: "Models unavailable", state: "offline", needsSignIn: false };
  }

  function signInNotice(health, cloud) {
    if (!needsSignIn(health, cloud)) return "";
    return "This Sonora server needs an account before it can analyze files. Sign in or create an account to continue.";
  }

  return { authRequired, signedIn, needsSignIn, backendStatus, signInNotice };
});
