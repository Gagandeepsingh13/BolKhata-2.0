/**
 * End-to-end tests in a real Chrome.
 *
 *   npm run test:e2e
 *   CHROME_PATH=/path/to/chrome npm run test:e2e
 *
 * Provider APIs (Groq, Gemini) are mocked with request interception, so the
 * tests need no real keys and make no external calls. Chrome's fake
 * microphone supplies audio for the cloud-voice test.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PORT = Number(process.env.E2E_PORT) || 3917;
const BASE = `http://127.0.0.1:${PORT}/`;

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

const chromePath = findChrome();
let server;
let browser;

async function waitForServer() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("dev server did not start");
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

/**
 * Fresh page (phone-sized by default) with empty storage and provider mocks.
 * `automation: null` leaves settings untouched (the real first-run state).
 */
async function openApp(mocks = {}, viewport = { width: 390, height: 780 }, automation = "semi") {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport(viewport);
  if (automation) {
    await page.evaluateOnNewDocument((mode) => {
      if (!localStorage.getItem("bol-khata:settings")) {
        localStorage.setItem(
          "bol-khata:settings",
          JSON.stringify({ version: 1, stt: "browser", intent: "off", automation: mode, keys: {}, models: {} })
        );
      }
    }, automation);
  }
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith(BASE)) return req.continue();
    if (req.method() === "OPTIONS") return req.respond({ status: 204, headers: CORS });
    for (const [pattern, handler] of Object.entries(mocks)) {
      if (url.includes(pattern)) {
        const { status = 200, body } = handler(req);
        return req.respond({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(body) });
      }
    }
    return req.abort(); // no real external calls from tests
  });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  return { page, context, errors };
}

const text = (page, sel) => page.$eval(sel, (el) => el.textContent.trim());
const settled = (page) => page.waitForFunction(() => !document.querySelector("#mic").classList.contains("is-processing"));
const totalIs = (page, value) =>
  page.waitForFunction((v) => document.querySelector("#total").textContent.trim() === v, { timeout: 8000 }, value);

/** Scroll the element into the middle of its container, then click it like a user. */
async function tap(page, selector) {
  await page.waitForSelector(selector, { visible: true });
  await page.$eval(selector, (el) => el.scrollIntoView({ block: "center" }));
  await page.click(selector);
}

async function say(page, sentence) {
  const typingHidden = await page.$eval("#text", (el) => el.offsetParent === null);
  if (typingHidden) await tap(page, '[data-nav="type"]');
  await page.$eval("#text", (el) => (el.value = ""));
  await page.type("#text", sentence);
  await page.click("#send");
  await settled(page);
}

async function clickAction(page, action) {
  await tap(page, `#status [data-action="${action}"]`);
  await settled(page);
}

async function openSettings(page, subPage) {
  await tap(page, "#settingsBtn");
  await page.waitForSelector("#screen-settings:not([hidden])");
  if (subPage) await tap(page, `[data-page="${subPage}"]`);
}

async function holdMic(page, ms, during) {
  const box = await (await page.$("#mic")).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  if (during) await during();
  else await new Promise((r) => setTimeout(r, ms));
  await page.mouse.up();
}

/** Save settings directly, then reload so the app picks them up. */
async function useSettings(page, settings) {
  await page.evaluate((value) => localStorage.setItem("bol-khata:settings", JSON.stringify(value)), {
    version: 1,
    stt: "browser",
    intent: "off",
    automation: "semi",
    keys: {},
    models: {},
    ...settings,
  });
  await page.reload({ waitUntil: "networkidle0" });
}

/** Groq chat mock that answers with the given understanding. */
const groqSays = (answer) => () => ({ body: { choices: [{ message: { content: JSON.stringify(answer) } }] } });
const geminiSays = (answer) => ({ body: { candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] } });

test.before(async () => {
  if (!chromePath) return;
  server = spawn(process.execPath, ["scripts/serve.mjs"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" },
    stdio: "ignore",
  });
  await waitForServer();
  browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
});

test.after(async () => {
  await browser?.close();
  server?.kill();
});

const e2e = (name, fn) => test(name, { skip: chromePath ? false : "Chrome not found (set CHROME_PATH)" }, fn);

e2e("main screen loads without keys, errors or a default server page", async () => {
  const { page, context, errors } = await openApp();
  assert.match(await page.title(), /Bol Khata/);
  assert.equal(await text(page, "#total"), "₹0");
  assert.ok(await page.$("#mic"));
  assert.ok(await page.$("#settingsBtn"));
  assert.equal(await page.$eval("#listen", (el) => el.hidden), true);
  assert.equal(await page.$eval("#status", (el) => el.hidden), true);
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("typed credit for a new customer, payment, undo, Devanagari, totals", async () => {
  const { page, context, errors } = await openApp();

  await say(page, "Mohan ko 200 udhaar");
  await page.waitForSelector(".card--clarify");
  await clickAction(page, "create");
  await page.waitForSelector(".card--confirm");
  assert.equal(await text(page, ".card-amount"), "₹200");
  assert.equal(await text(page, "#total"), "₹200");

  await say(page, "Mohan ne 50 jama");
  await totalIs(page, "₹150");
  await clickAction(page, "undo");
  await totalIs(page, "₹200");

  await say(page, "मोहन को १०० उधार");
  await page.waitForSelector(".card--confirm");
  await totalIs(page, "₹300");

  await say(page, "Mohan ka kitna baaki");
  await page.waitForSelector(".card--confirm");
  assert.match(await text(page, ".card--confirm .card-amount"), /₹300/);
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("a large credit is held until Confirm; direction is asked, not guessed", async () => {
  const { page, context } = await openApp();
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");

  await say(page, "Mohan ko 1500 udhaar");
  await page.waitForSelector('[data-action="confirm-held"]');
  assert.equal(await text(page, "#total"), "₹10", "nothing saved while held");
  await clickAction(page, "confirm-held");
  await totalIs(page, "₹1,510");

  await say(page, "Mohan 500 diye");
  await page.waitForSelector('[data-action="ask-direction"]');
  assert.equal(await text(page, "#total"), "₹1,510");
  await context.close();
});

e2e("money beyond what is owed is checked before it is saved", async () => {
  const { page, context, errors } = await openApp();
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");

  await say(page, "Mohan ne 50 jama");
  await page.waitForSelector('[data-action="confirm-held"]');
  assert.match(await text(page, "#status"), /Mohan only owes ₹10/);
  assert.equal(await text(page, "#total"), "₹10", "nothing saved yet");
  await clickAction(page, "confirm-held");
  await totalIs(page, "₹0");
  assert.match(await text(page, "#status"), /₹40 paid in advance/);
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("data survives a reload", async () => {
  const { page, context } = await openApp();
  await say(page, "Sita ko 75 udhaar");
  await clickAction(page, "create");
  await page.reload({ waitUntil: "networkidle0" });
  assert.equal(await text(page, "#total"), "₹75");
  assert.match(await text(page, "#customers"), /Sita/);
  await context.close();
});

e2e("language: Hindi shows English underneath; English is plain; both understand entries", async () => {
  const { page, context, errors } = await openApp();
  const label = () => page.$eval("#totalLabel", (el) => el.innerText.split("\n").map((l) => l.trim()).filter(Boolean));
  assert.deepEqual((await label()).map((l) => l.toLowerCase()), ["कुल बाकी उधार", "total to collect"]);
  assert.equal(await page.$eval("html", (el) => el.lang), "hi");

  await openSettings(page, "language");
  assert.ok(await page.$(".lang--soon[disabled]"), "unbuilt languages are marked, not selectable");
  assert.equal(await page.$('[data-lang="hinglish"]'), null);
  await tap(page, '[data-lang="en"]');
  await tap(page, '[data-nav="home"]');
  assert.equal(await text(page, "#totalLabel"), "Total to collect");
  assert.equal(await page.$(".bi"), null, "English screen has no second line");

  await say(page, "add 50 credit to Ravi");
  await clickAction(page, "create");
  await totalIs(page, "₹50");
  await say(page, "Ravi paid twenty");
  await totalIs(page, "₹30");
  await say(page, "how much does Ravi owe");
  await page.waitForFunction(() => /still to collect/.test(document.querySelector("#status").textContent));

  await page.reload({ waitUntil: "networkidle0" });
  assert.equal(await text(page, "#totalLabel"), "Total to collect", "language is remembered");
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("appearance: theme and dark mode apply at once and persist", async () => {
  const { page, context, errors } = await openApp();
  await openSettings(page, "appearance");
  const look = () => page.$eval("html", (el) => `${el.dataset.t} ${el.dataset.m}`);
  await tap(page, '[data-look-theme="emerald"]');
  await tap(page, '[data-look-mode="dark"]');
  assert.equal(await look(), "emerald dark");
  const background = await page.$eval("body", (el) => getComputedStyle(el).backgroundColor);
  assert.equal(background, "rgb(8, 20, 18)");

  await page.reload({ waitUntil: "networkidle0" });
  assert.equal(await look(), "emerald dark");

  // Auto follows the device setting, including later changes.
  await tap(page, '[data-look-mode="auto"]');
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await page.waitForFunction(() => document.documentElement.dataset.m === "dark");
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.waitForFunction(() => document.documentElement.dataset.m === "light");
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("customer page and reports: history, reminder, undo, share and back", async () => {
  const { page, context, errors } = await openApp();
  await say(page, "Sita ko 100 udhaar");
  await clickAction(page, "create");
  await say(page, "Sita ko 50 udhaar");
  await clickAction(page, "dismiss");

  await tap(page, ".customer button");
  await page.waitForSelector("#screen-customer:not([hidden])");
  assert.equal(await text(page, "#pageTitle"), "Sita");
  assert.equal(await text(page, "#customerBalance"), "₹150");
  assert.equal((await page.$$("#screen-customer .entry")).length, 2);

  const shared = async () => {
    await page.waitForSelector('#status a[data-share="whatsapp"]');
    const [wa, tg] = await page.$$eval("#status a[data-share]", (links) => links.map((a) => a.href));
    return { wa, tg, message: decodeURIComponent(wa.split("?text=")[1]) };
  };
  await tap(page, '#screen-customer [data-action="remind"]');
  const reminder = await shared();
  assert.match(reminder.wa, /^https:\/\/wa\.me\//);
  assert.match(reminder.tg, /^https:\/\/t\.me\/share\/url\?/);
  assert.match(reminder.message, /₹150 उधार बाकी/);
  await clickAction(page, "dismiss");

  await tap(page, '#screen-customer [data-action="send-statement"]');
  assert.match((await shared()).message, /₹150 लेना बाकी/);
  await clickAction(page, "dismiss");

  await tap(page, '#screen-customer [data-action="undo"]');
  await page.waitForFunction(() => document.querySelector("#customerBalance")?.textContent.trim() === "₹100");
  await clickAction(page, "dismiss");

  await tap(page, '[data-nav="reports"]');
  await page.waitForSelector("#screen-reports:not([hidden])");
  assert.equal(await text(page, "#reportNet"), "₹100");
  await tap(page, '[data-period="month"]');
  assert.equal(await page.$eval('[data-period="month"]', (el) => el.getAttribute("aria-pressed")), "true");
  await tap(page, '[data-order="big"]');
  assert.equal((await page.$$("#screen-reports .entry")).length, 1);

  await tap(page, '[data-action="send-report"]');
  assert.match((await shared()).message, /बोल खाता रिपोर्ट[\s\S]*Sita: उधार ₹100/);
  await clickAction(page, "dismiss");
  await tap(page, '[data-action="send-dues"]');
  assert.match((await shared()).message, /1\. Sita — ₹100/);
  await clickAction(page, "dismiss");

  // A saved number sends reports to the shopkeeper's own chat.
  await openSettings(page, "reports");
  await page.type("[data-report-phone]", "98765 43210");
  await page.waitForSelector(".set-status--ok");
  await tap(page, '[data-nav="reports"]');
  await tap(page, '[data-action="send-report"]');
  assert.match((await shared()).wa, /^https:\/\/wa\.me\/919876543210\?text=/);
  await clickAction(page, "dismiss");

  await tap(page, '[data-nav="settings"]');
  await tap(page, '[data-page="privacy"]');
  await tap(page, "#back");
  await page.waitForSelector('[data-page="privacy"]');
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("customers can be sorted by dues, recency, name and use; the choice is kept", async () => {
  const { page, context } = await openApp();
  for (const sentence of ["Zoya ko 900 udhaar", "Amit ko 100 udhaar", "Meena ko 500 udhaar"]) {
    await say(page, sentence);
    await clickAction(page, "create");
    await clickAction(page, "dismiss");
  }
  const names = () => page.$$eval(".customer-name", (list) => list.map((el) => el.textContent));
  assert.deepEqual(await names(), ["Zoya", "Meena", "Amit"]);
  await tap(page, '[data-sort="name"]');
  assert.deepEqual(await names(), ["Amit", "Meena", "Zoya"]);
  await tap(page, '[data-sort="recent"]');
  assert.deepEqual(await names(), ["Meena", "Amit", "Zoya"]);
  await page.reload({ waitUntil: "networkidle0" });
  assert.deepEqual(await names(), ["Meena", "Amit", "Zoya"]);
  await context.close();
});

e2e("spoken questions about the whole shop open the summary, the report and sharing", async () => {
  const { page, context, errors } = await openApp();
  await say(page, "महेश को 500 उधार");
  await clickAction(page, "create");
  await clickAction(page, "dismiss");

  await say(page, "आज का टोटल कितना बैलेंस हुआ");
  await page.waitForSelector("#status .summary-grid");
  await clickAction(page, "dismiss");

  await say(page, "इस महीने का हिसाब");
  await page.waitForSelector("#screen-reports:not([hidden])");
  assert.equal(await page.$eval('[data-period="month"]', (el) => el.getAttribute("aria-pressed")), "true");

  await say(page, "रिपोर्ट व्हाट्सएप पर भेजो");
  await page.waitForSelector('#status a[data-share="whatsapp"]');
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("first run is Manual: every entry waits for Yes, which can be said", async () => {
  const { page, context, errors } = await openApp({}, undefined, null);
  assert.equal(await page.evaluate(() => localStorage.getItem("bol-khata:settings")), null);
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");
  await clickAction(page, "dismiss");

  await say(page, "Mohan ko 20 udhaar");
  await page.waitForSelector('[data-action="confirm-held"]');
  assert.equal(await text(page, "#total"), "₹10", "nothing saved before Yes");
  await say(page, "हाँ");
  await totalIs(page, "₹30");
  await clickAction(page, "dismiss");

  await say(page, "Mohan ko 5 udhaar");
  await page.waitForSelector('[data-action="confirm-held"]');
  await say(page, "nahi");
  await page.waitForFunction(() => document.querySelector("#status").hidden);
  assert.equal(await text(page, "#total"), "₹30", "No discards the entry");

  await openSettings(page, "automation");
  await tap(page, '[data-automation="semi"]');
  await tap(page, '[data-nav="home"]');
  await say(page, "Mohan ko 5 udhaar");
  await totalIs(page, "₹35");
  assert.deepEqual(errors, []);
  await context.close();
});

/** Scripted recogniser and voice, so a test controls what is heard and when speech ends. */
async function scriptVoice(page) {
  await page.evaluateOnNewDocument(() => {
    window.__starts = 0;
    window.__spoken = [];
    class ScriptedRecognition {
      constructor() {
        window.__rec = this;
      }
      start() {
        window.__starts += 1;
        setTimeout(() => this.onaudiostart?.(), 20);
      }
      say(sentence) {
        const results = [Object.assign([{ transcript: sentence }], { isFinal: true })];
        this.onresult?.({ resultIndex: 0, results });
      }
      stop() {
        setTimeout(() => this.onend?.(), 20);
      }
      abort() {
        this.stop();
      }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = ScriptedRecognition;
    window.SpeechSynthesisUtterance = class {
      constructor(words) {
        this.text = words;
      }
    };
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [{ lang: "hi-IN", name: "Hindi" }],
        speak: (utterance) => window.__spoken.push(utterance),
        cancel: () => {},
        addEventListener: () => {},
      },
    });
    navigator.permissions.query = async () => ({ state: "granted" });
  });
  await page.reload({ waitUntil: "networkidle0" });
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

e2e("Automatic: one tap, saves by itself, and listens for the answer only after speaking", async () => {
  const { page, context, errors } = await openApp({}, undefined, "auto");
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create"); // a new customer is still asked
  await clickAction(page, "dismiss");
  await scriptVoice(page);

  // One tap (no holding) starts listening; a large credit saves without a tap.
  await tap(page, "#mic");
  await pause(200);
  assert.equal(await page.evaluate(() => window.__starts), 1);
  assert.equal(await page.$eval("#listen", (el) => el.hidden), false, "still listening after the tap");
  await page.evaluate(() => window.__rec.say("Mohan ko 1500 udhaar"));
  await totalIs(page, "₹1,510");
  await clickAction(page, "dismiss");

  // An unclear sentence asks, speaks, and waits for the voice to finish.
  await tap(page, "#mic");
  await pause(100);
  await page.evaluate(() => window.__rec.say("Mohan ka 100 wala"));
  await page.waitForSelector('[data-action="ask-direction"]');
  const startsWhileSpeaking = await page.evaluate(() => window.__starts);
  await pause(900);
  assert.equal(await page.evaluate(() => window.__starts), startsWhileSpeaking, "not listening while the app talks");
  await page.evaluate(() => window.__spoken.at(-1).onend());
  await page.waitForFunction((n) => window.__starts === n + 1, {}, startsWhileSpeaking);
  assert.equal(await page.$eval("#listen", (el) => el.classList.contains("compact")), true, "the question stays visible");

  await page.evaluate(() => window.__rec.say("जमा"));
  await totalIs(page, "₹1,410");
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("Automatic saves what only the AI understood", async () => {
  const { page, context } = await openApp({
    ":generateContent": () => geminiSays({ intent: "add_credit", customer_name: "Mohan", amount: 70, items: [] }),
  });
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");
  await useSettings(page, { automation: "auto", intent: "gemini", keys: { gemini: "AIzaTEST" } });
  await say(page, "Mohan ka 70 wala saman bhijwaya tha");
  await totalIs(page, "₹80");
  await context.close();
});

e2e("settings: cloud engine without a key falls back and says 'key not set'", async () => {
  const { page, context } = await openApp();
  await openSettings(page, "voice");
  await tap(page, '[data-voice-mode="custom"]');
  await tap(page, 'input[name="stt"][value="groq"]');
  await tap(page, '[data-nav="home"]');
  await page.waitForSelector("#notice:not([hidden])");
  assert.match(await text(page, "#notice"), /key not set/i);
  assert.match(await text(page, "#engine"), /Browser voice/);
  await context.close();
});

e2e("settings: Smart mode tests one key and turns on listening and understanding", async () => {
  const { page, context, errors } = await openApp({
    "api.groq.com/openai/v1/models": () => ({
      body: { data: [{ id: "whisper-large-v3" }, { id: "openai/gpt-oss-120b" }] },
    }),
  });
  await openSettings(page, "voice");
  await tap(page, '[data-voice-mode="smart"]');
  await page.type('[data-key="groq"]', "gsk_test_key_123456");
  await tap(page, '[data-act="test"][data-id="groq"]');
  await page.waitForSelector('[data-provider="groq"] .set-status--ok');
  assert.match(await text(page, '[data-provider="groq"] .set-status--ok'), /कुंजी ठीक है/);
  await tap(page, '[data-nav="home"]');
  assert.match(await text(page, "#engine"), /Groq Whisper[\s\S]*AI: Groq/);
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("settings: a rejected key is explained", async () => {
  const { page, context } = await openApp({
    "generativelanguage.googleapis.com/v1beta/models": () => ({ status: 403, body: { error: { message: "API key not valid" } } }),
  });
  await openSettings(page, "voice");
  await tap(page, '[data-voice-mode="smart"]');
  await tap(page, '[data-smart="gemini"]');
  await page.type('[data-key="gemini"]', "AIzaBADKEY");
  await tap(page, '[data-act="test"][data-id="gemini"]');
  await page.waitForSelector('[data-provider="gemini"] .set-status--error');
  assert.match(await text(page, '[data-provider="gemini"] .set-status--error'), /कुंजी नहीं मानी/);
  await context.close();
});

e2e("cloud voice: hold to speak records, Groq transcribes, the turn is applied", async () => {
  let uploaded = false;
  const { page, context, errors } = await openApp({
    "api.groq.com/openai/v1/audio/transcriptions": (req) => {
      uploaded = req.method() === "POST";
      return { body: { text: "Ravi ko 120 udhaar" } };
    },
  });
  await useSettings(page, { stt: "groq", keys: { groq: "gsk_test" } });
  assert.match(await text(page, "#engine"), /Groq Whisper/);

  await holdMic(page, 1500);

  await page.waitForSelector(".card--clarify", { timeout: 15000 });
  assert.equal(uploaded, true);
  assert.match(await text(page, ".card--clarify"), /Ravi/);
  await clickAction(page, "create");
  await totalIs(page, "₹120");
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("browser voice: listening screen stays through a pause; release submits all of it", async () => {
  const { page, context, errors } = await openApp();
  await page.evaluateOnNewDocument(() => {
    class ScriptedRecognition {
      constructor() {
        window.__rec = this;
        this.segments = [];
      }
      start() {
        setTimeout(() => this.onaudiostart?.(), 20);
      }
      say(sentence) {
        this.segments.push(Object.assign([{ transcript: sentence }], { isFinal: true }));
        this.onresult?.({ resultIndex: this.segments.length - 1, results: this.segments });
      }
      stop() {
        setTimeout(() => this.onend?.(), 20);
      }
      abort() {
        this.stop();
      }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = ScriptedRecognition;
    // The permission step is covered by the real browser; skip it here.
    navigator.permissions.query = async () => ({ state: "granted" });
  });
  await page.reload({ waitUntil: "networkidle0" });
  await say(page, "Ravi ko 10 udhaar");
  await clickAction(page, "create");
  await clickAction(page, "dismiss");

  await holdMic(page, 0, async () => {
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(await page.$eval("#listen", (el) => el.hidden), false, "listening screen is shown");
    await page.evaluate(() => window.__rec.say("रवि को"));
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await page.$eval("#mic", (el) => el.classList.contains("is-listening")), true, "still listening after a pause");
    assert.match(await text(page, "#interim"), /रवि को/);
    await page.evaluate(() => window.__rec.say("500 दो"));
  });

  await totalIs(page, "₹510");
  assert.equal(await text(page, ".card-amount"), "₹500", "500, not 502");
  assert.match(await text(page, ".card-heard"), /रवि को 500 दो/);
  assert.equal(await page.$eval("#listen", (el) => el.hidden), true);
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("no key: a missing direction is asked and one tap saves it", async () => {
  const { page, context, errors } = await openApp();
  await say(page, "महेश को 500 उधार");
  await clickAction(page, "create");
  await say(page, "महेश का ₹50 वाला मामला");
  await page.waitForSelector('[data-action="ask-direction"][data-value="payment"]');
  assert.equal(await text(page, "#total"), "₹500");
  await tap(page, '[data-action="ask-direction"][data-value="payment"]');
  await totalIs(page, "₹450");
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("no key: who and how much are asked; a typed answer waits for one Confirm", async () => {
  const { page, context } = await openApp();
  await say(page, "Sita ko 100 udhaar");
  await clickAction(page, "create");

  await say(page, "500 rupaye udhaar");
  await clickAction(page, "ask-customer");
  await totalIs(page, "₹600");

  await say(page, "Sita ko udhaar");
  await page.waitForSelector('[data-form="ask-amount"]');
  await say(page, "dedh sau");
  await page.waitForSelector('[data-action="confirm-held"]');
  assert.equal(await text(page, "#total"), "₹600", "an answer given in words is not saved without a tap");
  await clickAction(page, "confirm-held");
  await totalIs(page, "₹750");
  await context.close();
});

e2e("a sentence naming nobody asks who; a wrong new name can be redirected", async () => {
  const { page, context, errors } = await openApp();
  await say(page, "महेश को 500 उधार");
  await clickAction(page, "create");

  await say(page, "अभी ₹50 मैं इसमें से घटा दो");
  await page.waitForSelector('#status [data-action="ask-customer"]');
  assert.equal(await page.$('[data-action="create"]'), null, "no invented customer is offered");
  await clickAction(page, "ask-customer");
  await totalIs(page, "₹450");

  await say(page, "Gopal ko 25 udhaar");
  await page.waitForSelector('#status [data-action="create"]');
  await clickAction(page, "choose");
  await totalIs(page, "₹475");
  assert.equal((await page.$$(".customer")).length, 1);
  assert.match(await text(page, "#engine"), /AI: off/);

  await say(page, "काम करने को बोला था");
  await page.waitForSelector(".card--error");
  assert.match(await text(page, ".card--error"), /did not sound like a khata entry/);
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("AI proposal waits for Confirm", async () => {
  const { page, context } = await openApp({
    ":generateContent": () => geminiSays({ intent: "add_credit", customer_name: "Mohan", amount: 70, items: ["saman"] }),
  });
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");
  await useSettings(page, { intent: "gemini", keys: { gemini: "AIzaTEST" } });

  await say(page, "Mohan ka 70 wala saman bhijwaya tha");
  await page.waitForSelector('[data-action="confirm-held"]');
  assert.match(await text(page, ".card--clarify"), /AI/);
  assert.equal(await text(page, "#total"), "₹10", "AI results are never saved without a tap");
  await clickAction(page, "confirm-held");
  await totalIs(page, "₹80");
  await context.close();
});

e2e("AI and rules agree: saved straight away; they disagree: asked, not saved", async () => {
  let answer = { intent: "add_credit", customer_name: "Mohan", amount: 40, items: [] };
  const { page, context } = await openApp({ "api.groq.com/openai/v1/chat": (req) => groqSays(answer)(req) });
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");
  await useSettings(page, { intent: "groq", keys: { groq: "gsk_test" } });

  await say(page, "Mohan ko 40 udhaar");
  await totalIs(page, "₹50");

  answer = { intent: "record_payment", customer_name: "Mohan", amount: 20, items: [] };
  await say(page, "Mohan ko 20 udhaar");
  await page.waitForSelector('[data-action="ask-direction"]');
  assert.equal(await text(page, "#total"), "₹50", "nothing saved while the readers disagree");
  await context.close();
});

e2e("a busy AI provider hands over to the next saved key", async () => {
  let geminiCalled = false;
  const { page, context } = await openApp({
    "api.groq.com/openai/v1/chat": () => ({ status: 429, body: { error: { message: "rate limit" } } }),
    ":generateContent": () => {
      geminiCalled = true;
      return geminiSays({ intent: "add_credit", customer_name: "Mohan", amount: 30, items: [] });
    },
  });
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");
  await useSettings(page, { intent: "groq", keys: { groq: "gsk_test", gemini: "AQ.test" } });
  await say(page, "Mohan ko 30 udhaar");
  await totalIs(page, "₹40");
  assert.equal(geminiCalled, true);
  await context.close();
});

e2e("wide screen: mic and typing sit on the page; markup has no inline styles", async () => {
  const { page, context, errors } = await openApp({}, { width: 1366, height: 700 });
  assert.equal(await page.$eval("#deskTalk #mic", () => true).catch(() => false), true);
  assert.equal(await page.$eval("#text", (el) => el.offsetParent !== null), true);
  await say(page, "Mohan ko 200 udhaar");
  await clickAction(page, "create");
  await totalIs(page, "₹200");
  // The sheet sits beside the mic, which stays reachable.
  const free = await page.evaluate(() => {
    const mic = document.querySelector("#mic").getBoundingClientRect();
    const top = document.elementFromPoint(mic.x + mic.width / 2, mic.y + mic.height / 2);
    return Boolean(top?.closest("#mic"));
  });
  assert.equal(free, true);
  // The production CSP forbids style="" in markup (script-set properties are fine).
  const styled = await page.$$eval("[style]", (list) => list.map((el) => el.id || el.className).filter((id) => id !== "listen"));
  assert.deepEqual(styled, []);

  await page.setViewport({ width: 390, height: 780 });
  await page.waitForSelector("#micSlot #mic");
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("no API key or audio ends up in the app's storage keys by default", async () => {
  const { page, context } = await openApp({}, undefined, null);
  await say(page, "Mohan ko 10 udhaar");
  await clickAction(page, "create");
  const keys = await page.evaluate(() => Object.keys(localStorage));
  assert.ok(keys.every((k) => k.startsWith("bol-khata:")), keys.join(","));
  const settings = await page.evaluate(() => localStorage.getItem("bol-khata:settings"));
  assert.equal(settings, null, "nothing written until the user changes a setting");
  await context.close();
});

e2e("phone: changing screen closes an open question and saves nothing", async () => {
  const { page, context, errors } = await openApp({}, { width: 360, height: 740 }, "manual");
  await say(page, "Suresh 200");
  await page.waitForSelector('#status [data-action="ask-direction"]');
  await tap(page, '[data-nav="reports"]');
  await page.waitForFunction(() => document.querySelector("#status").hidden);
  assert.match(await text(page, "#notice"), /Nothing was saved/);
  await tap(page, '[data-nav="home"]');
  assert.equal(await page.$eval("#status", (el) => el.hidden), true);
  assert.equal(await text(page, "#total"), "₹0");
  assert.deepEqual(errors, []);
  await context.close();
});

e2e("phone: a customer's history stays readable and fits the screen", async () => {
  const { page, context, errors } = await openApp({}, { width: 360, height: 740 });
  await say(page, "Ramesh ko do kilo chini, 180 rupaye udhaar");
  await clickAction(page, "create");
  await totalIs(page, "₹180");
  await clickAction(page, "dismiss");
  await tap(page, '#screen-home [data-action="open-customer"], .row--button[data-action="open-customer"]');
  await page.waitForSelector(".entry .row-main");
  const { textWidth, overflow } = await page.evaluate(() => ({
    textWidth: document.querySelector(".entry .row-main").getBoundingClientRect().width,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  assert.ok(textWidth >= 140, `history text is only ${textWidth}px wide`);
  assert.ok(overflow <= 0);
  assert.deepEqual(errors, []);
  await context.close();
});
