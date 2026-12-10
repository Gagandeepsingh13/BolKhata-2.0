
/**
 * BolKhata 2.0
 * Local application service worker.
 * Keeps application assets available offline.
 */
const VERSION = "bol-khata-v2.0-auth-01";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
"./vendor/gsap.min.js",
"./app/animations.js",
"./styles/liquid-glass.css",
"./app/auth.js",
"./lib/auth/password.js",
"./lib/auth/repository.js",
"./lib/auth/session.js",
"./lib/auth/permissions.js",
"./app/auth.js",
"./lib/auth/password.js",
"./lib/auth/repository.js",
"./lib/auth/session.js",
"./lib/auth/permissions.js",
"./app/liquid-glass.js",

  "./styles/tokens.css",
  "./styles/app.css",
"./styles/app.css",
"./styles/interactive.css",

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

  "./lib/db/repository.js",

  "./lib/intent/answers.js",
  "./lib/intent/grammar.js",
  "./lib/intent/normalize.js",
  "./lib/intent/replies.js",
  "./lib/intent/resolve.js",
  "./lib/intent/understand.js",
  "./lib/intent/sanitize.js",
  "./lib/intent/validate.js",

  "./lib/speech/numerals.js",
  "./lib/speech/phrases.js",
  "./lib/speech/recognize.js",
  "./lib/speech/recorder.js",
  "./lib/speech/speak.js",

  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

/* Install application cache */

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

/* Remove previous BolKhata caches */

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) =>
              key.startsWith("bol-khata-") &&
              key !== VERSION
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* Serve application assets with offline fallback */

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(async (response) => {
        if (response.ok) {
          const copy = response.clone();

          try {
            const cache = await caches.open(VERSION);
            await cache.put(request, copy);
          } catch {
            // Continue if cache storage is unavailable.
          }
        }

        return response;
      })
      .catch(async () => {
        const cache = await caches.open(VERSION);

        const hit = await cache.match(request);

        if (hit) return hit;

        if (request.mode === "navigate") {
          const fallback = await cache.match("./index.html");

          if (fallback) return fallback;
        }

        return new Response("Resource unavailable offline", {
          status: 503,
          headers: {
            "Content-Type": "text/plain"
          }
        });
      })
  );
});
