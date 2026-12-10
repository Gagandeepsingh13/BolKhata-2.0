/**
 * Service worker: keeps the app shell available offline.
 *
 * - Same-origin app files: network-first, falling back to the cache, so a
 *   new release shows up on the next load and the app still opens offline.
 * - Anything cross-origin (Groq, Gemini, OpenAI, WhatsApp) is never cached
 *   and never intercepted.
 *
 * Bump VERSION on every release; old caches are deleted on activate.
 */const VERSION = "bol-khata-v2.0-local-dev-01";

const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/tokens.css",
  "./styles/app.css",
  "./app/main.js",
  "./app/state.js",
  "./app/ui.js",
  "./app/voice.js",
  "./app/settings-ui.js",
  "./app/icons.js",
  "./app/appearance.js",
  "./app/theme-boot.js",
  "./lib/types.js",
  "./lib/format.js",
  "./lib/phone.js",
  "./lib/i18n.js",
  "./lib/settings.js",
  "./lib/report.js",
  "./lib/intent/answers.js",
  "./lib/db/repository.js",
  "./lib/intent/grammar.js",
  "./lib/intent/normalize.js",
  "./lib/intent/replies.js",
  "./lib/intent/resolve.js",
  "./lib/intent/understand.js",
"./lib/intent/understand.js",
"./lib/intent/sanitize.js",
  "./lib/intent/validate.js",
  "./lib/speech/numerals.js",
  "./lib/speech/phrases.js",
  "./lib/speech/recognize.js",
  "./lib/speech/recorder.js",
  "./lib/speech/speak.js",
  "./lib/providers/index.js",
  "./lib/providers/http.js",
  "./lib/providers/prompts.js",
  "./lib/providers/openai-compatible.js",
  "./lib/providers/gemini.js",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never touch provider APIs

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((hit) => hit || (request.mode === "navigate" ? caches.match("./index.html") : undefined))
      )
  );
});
