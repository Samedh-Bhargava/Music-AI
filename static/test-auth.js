"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Auth = require("./auth-state.js");

const authHealth = {
  authentication: { required: true },
  models: { score_ocr: { available: true }, audio_transcription: { available: true } }
};
const publicHealth = {
  authentication: { required: false },
  models: { score_ocr: { available: true }, audio_transcription: { available: true } }
};

test("public server is ready without a signed-in account", () => {
  const status = Auth.backendStatus(publicHealth, { user: null });
  assert.equal(status.state, "ready");
  assert.equal(status.text, "AI server ready");
  assert.equal(status.needsSignIn, false);
  assert.equal(Auth.signInNotice(publicHealth, { user: null }), "");
});

test("auth-required server shows a sign-in state when signed out", () => {
  const status = Auth.backendStatus(authHealth, { user: null });
  assert.equal(status.state, "signin");
  assert.equal(status.text, "Sign in to analyze");
  assert.equal(status.needsSignIn, true);
  assert.equal(Auth.needsSignIn(authHealth, {}), true);
  assert.match(Auth.signInNotice(authHealth, { user: null }), /sign in or create an account/i);
});

test("auth-required server is ready after sign-in", () => {
  const status = Auth.backendStatus(authHealth, { user: { email: "user@example.com" } });
  assert.equal(status.state, "ready");
  assert.equal(status.needsSignIn, false);
  assert.equal(Auth.signInNotice(authHealth, { user: { email: "user@example.com" } }), "");
});

test("missing health or models reports offline, not a fake success", () => {
  assert.equal(Auth.backendStatus(null, { user: { email: "a@b.c" } }).state, "offline");
  const noModels = Auth.backendStatus({ authentication: { required: false }, models: {} }, {});
  assert.equal(noModels.state, "offline");
  assert.equal(noModels.text, "Models unavailable");
});

test("auth required flag is read strictly from the health response", () => {
  assert.equal(Auth.authRequired(authHealth), true);
  assert.equal(Auth.authRequired(publicHealth), false);
  assert.equal(Auth.authRequired({}), false);
  assert.equal(Auth.authRequired(null), false);
  assert.equal(Auth.authRequired({ authentication: { required: "yes" } }), false);
});

test("index.html loads the auth helper before app.js and has the sign-in notice", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const helper = html.indexOf('<script src="/static/auth-state.js" defer></script>');
  const app = html.indexOf('<script src="/static/app.js" defer></script>');
  assert.ok(helper > 0);
  assert.ok(app > helper);
  assert.match(html, /id="analysis-auth-notice"/);
  assert.match(html, /data-action="open-cloud"[^>]*>Sign in</);
});

test("app.js keeps health public, sends the session token, and marks 401 as sign-in required", () => {
  const source = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(source, /apiRequest\("\/api\/health", \{ auth: false \}\)/);
  assert.match(source, /if \(response\.status === 401\) markSignInRequired\(\);/);
  assert.match(source, /if \(xhr\.status === 401\) markSignInRequired\(\);/);
  assert.match(source, /headers\.set\("Authorization", `Bearer \$\{state\.cloud\.session\.access_token\}`\)/);
  assert.match(source, /function updateAuthUi\(\)/);
  assert.match(source, /function openSignIn\(\)/);
  assert.match(source, /authHelpers\(\)\.signInNotice\(state\.apiHealth, state\.cloud\)/);
});

test("service worker cache includes the helpers and a bumped version", () => {
  const sw = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  const version = /sonora-shell-v(\d+)/.exec(sw);
  assert.ok(version, "sw.js must name the shell cache version");
  assert.ok(Number(version[1]) >= 26, "bump the shell cache version when static files change");
  assert.match(sw, /"\/static\/auth-state\.js"/);
  assert.match(sw, /"\/static\/job-store\.js"/);
});

test("phone layout keeps the AI status badge visible and readable", () => {
  const css = fs.readFileSync(path.join(__dirname, "app.css"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(html, /id="ai-status"/, "index.html must keep the status badge");
  // The badge used to be hidden under 640px, which removed the only sign-in and
  // offline clue on a phone. Guard against that rule coming back.
  assert.doesNotMatch(css, /\.ai-status\s*\{[^}]*display:\s*none/, ".ai-status must never be hidden by CSS");
  const phone = /@media \(max-width: 640px\) \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(phone, "the 640px media query is missing");
  assert.match(phone[1], /\.ai-status \{ display: inline-flex;/, "the status badge must stay laid out at 640px and below");
  assert.match(phone[1], /\.topbar \{[^}]*flex-wrap: wrap/, "the phone top bar must wrap instead of clipping");
  assert.match(phone[1], /\.top-actions \{ display: contents;/, "top actions must join the wrapped top bar on phones");
  assert.match(phone[1], /\.topbar-break \{ display: block; order: 2; flex-basis: 100%; height: 0; \}/, "a line break must split status from the action buttons");
  assert.match(html, /class="topbar-break" aria-hidden="true"/, "index.html must include the phone top bar break");
  assert.match(phone[1], /#cloud-account-button \{ order: 3; margin-left: auto; \}/, "the account button must wrap to its own row");
});
