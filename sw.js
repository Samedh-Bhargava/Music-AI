const CACHE_NAME = "sonora-shell-v38";
const APP_SHELL = [
  "/",
  "/studio",
  "/manifest.webmanifest",
  "/static/app.css",
  "/static/app.js",
  "/static/notation.js",
  "/static/instruments.js",
  "/static/samples.js",
  "/static/parts.js",
  "/static/samples/piano-48.wav",
  "/static/samples/piano-60.wav",
  "/static/samples/piano-72.wav",
  "/static/samples/piano-84.wav",
  "/static/samples/guitar-40.wav",
  "/static/samples/guitar-52.wav",
  "/static/samples/guitar-64.wav",
  "/static/samples/guitar-76.wav",
  "/static/samples/violin-55.wav",
  "/static/samples/violin-67.wav",
  "/static/samples/violin-79.wav",
  "/static/samples/violin-91.wav",
  "/static/samples/flute-60.wav",
  "/static/samples/flute-72.wav",
  "/static/samples/flute-84.wav",
  "/static/samples/flute-96.wav",
  "/static/practice.js",
  "/static/plan.js",
  "/static/guidance.js",
  "/static/mic.js",
  "/static/midi.js",
  "/static/midi-panel.js",
  "/static/auth-state.js",
  "/static/job-store.js",
  "/static/review.js",
  "/static/site.js",
  "/static/icon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("sonora-shell-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
      return response;
    }).catch(async () => (await caches.match(request)) || (await caches.match("/"))));
    return;
  }

  if (url.pathname.startsWith("/static/")) {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
      return response;
    }).catch(async () => (await caches.match(request)) || Response.error()));
  }
});
