
/**
 * BolKhata 2.0
 * Offline application service worker.
 */

const VERSION = "bol-khata-v2.0-library-fix-02";

const SHELL = [
"./vendor/jspdf.umd.min.js",
"./vendor/pptxgen.bundle.js",
"./vendor/html2canvas.min.js",
"./app/report-sharing.js",
"./styles/report-sharing.css",
"./app/premium-ui.js",
"./styles/premium-ui.css",
"./app/business-charts.js",
"./styles/business-charts.css",
"./app/business-analytics.js",
"./app/business-ui.js",
"./styles/business.css",
  "./styles/enrollment.css",
  "./app/enrollment-ui.js",
  "./lib/biometrics/capture.js",
  "./lib/biometrics/audio-quality.js",
  "./",
  "./index.html",
  "./manifest.webmanifest",

  "./vendor/gsap.min.js",

  "./styles/tokens.css",
  "./styles/app.css",
  "./styles/interactive.css",
  "./styles/auth.css",
  "./styles/users.css",

  "./app/main.js",
  "./app/state.js",
  "./app/ui.js",
  "./app/voice.js",
  "./app/settings-ui.js",
  "./app/icons.js",
  "./app/appearance.js",
  "./app/theme-boot.js",
  "./app/animations.js",

  "./app/auth.js",
  "./app/auth-ui.js",
  "./app/users.js",
  "./app/users-ui.js",

  "./lib/auth/password.js",
  "./lib/auth/repository.js",
  "./lib/auth/session.js",
  "./lib/auth/permissions.js",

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

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(VERSION)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key =>
              key.startsWith("bol-khata-") &&
              key !== VERSION
            )
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then(async response => {
        if (response.ok) {
          const copy = response.clone();

          try {
            const cache = await caches.open(VERSION);

            await cache.put(request, copy);

          } catch {
            // Continue if caching is unavailable.
          }
        }

        return response;
      })

      .catch(async () => {
        const cache = await caches.open(VERSION);

        const hit = await cache.match(request);

        if (hit) return hit;

        if (request.mode === "navigate") {
          const fallback = await cache.match(
            "./index.html"
          );

          if (fallback) return fallback;
        }

        return new Response(
          "Resource unavailable offline",
          {
            status: 503,
            headers: {
              "Content-Type": "text/plain"
            }
          }
        );
      })
  );
});
