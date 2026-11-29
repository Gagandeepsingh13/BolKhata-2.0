# Bol Khata — बोल खाता

A voice-first *udhaar* (credit) ledger for kirana shopkeepers. Say one sentence in Hindi, Hinglish or English — **“Ramesh ko do kilo chini, 180 rupaye udhaar”** — confirm it, and the khata is written and the new balance is read back aloud.

It is an installable web app (PWA). It needs **no account, no backend and no API key**, and keeps the ledger on the device.

---

## Run it

```bash
docker compose up
```

Open **http://localhost:3000**. No `.env`, no keys, no build step.

- Different port: `PORT=8080 docker compose up` (Windows PowerShell: `$env:PORT=8080; docker compose up`)
- Stop: `Ctrl+C`, or `docker compose down` if started with `-d`
- Works on Linux, macOS and Windows with Docker. The image is `nginx:alpine` plus static files.

> **The microphone needs a secure page.** `http://localhost:3000` counts as secure. Opening the app from another device by network IP (`http://192.168.x.x:3000`) disables voice; use HTTPS or `localhost`. Typing always works.

### Without Docker

With Node 18 or newer (nothing to install):

```bash
npm start            # http://localhost:3000
```

or any static file server, for example `python3 -m http.server 3000`.

---

## What it does

| You say (or type) | What happens |
|---|---|
| `Ramesh ko 500 udhaar` / `रमेश को 500 उधार` | Adds ₹500 credit to Ramesh and reads back the balance |
| `Ramesh ko do kilo chini aur tel, 180 rupaye` | Credit of ₹180 with items *chini, tel* |
| `Ramesh ne 300 jama kiye` | Records a ₹300 payment |
| `Ramesh ka kitna baaki` | Shows and speaks Ramesh's balance |
| `Ramesh ko reminder bhej do` | Prepares a reminder for WhatsApp or Telegram |
| `इस महीने का हिसाब` / `कुल कितना बाकी है` | Shop totals and dues |
| `add 80 credit to Sunil` / `Sunil paid 100` | The same actions in English |

### Safety built in

- **Manual by default:** nothing is saved without your Yes until you choose another mode.
- **Direction is never guessed.** `ko` means credit, `ne` means payment, and `udhaar` or `jama` decide. `Ramesh 500 diye` is questioned, not guessed.
- **Same name, different people.** With two customers called Ramesh the app asks which one. A note (*mistri*, *chhota*) tells them apart.
- **New customer?** The app asks before creating one.
- **More money than is owed** is checked first, so an advance is never created by accident.
- **Undo** the latest entry in one tap. The same turn can never be saved twice.
- **Indian numbers:** `dedh sau` 150, `dhai sau` 250, `ek hazaar paanch sau` 1500, `१८०`, `180 nahi 280` → 280.

## How entries save

**Settings → How entries save:**

| Mode | Behaviour |
|---|---|
| **Manual** (default) | Every entry waits for **Yes** — tap it, or say “हाँ” / “नहीं”. |
| **Semi-automatic** | Clear entries save; credits of ₹1,000 or more and AI-only readings wait. |
| **Automatic** | Tap the mic once; it stops when you pause and saves what is clear. When it asks something, it listens for the answer after it has finished speaking. |

In every mode it asks when the name, amount or direction is unclear, for a new customer, and when a payment is larger than the balance.

## Reports and sorting

- **Reports:** Today, 7 days, This month or All; entries by day, newest, oldest or largest.
- **Send** a period report, the dues list, a customer statement or a reminder on **WhatsApp** or **Telegram**. The message opens already typed and **you press Send**; nothing is sent automatically.
- **Settings → Report sharing:** save your own WhatsApp number to open reports in your own chat.
- Customers sort by dues, recent activity, name or most entries. Search, a page per customer with history, and backup export and import are included.

## Screens, themes and languages

- **Phone:** bottom bar with a raised microphone; results and questions rise as sheets.
- **Laptop:** side menu, microphone and typing on the left, customers on the right.
- **Appearance:** Royal Indigo, Emerald or Gold, each light or dark; **Auto** follows the device.
- **Language:** **हिन्दी** with English under every line (default), or plain **English**. Hinglish speech is understood in both.

---

## How it understands you

Two readers check each other:

1. **Built-in rules** — always on, no key. They know Hindi and Hinglish kirana phrasing (*udhaar, jama, चढ़ा दो, घटा दो, ले गया, मिले*, number words, corrections).
2. **AI understanding** — optional, with your own key. It reads freer phrasing.

| Situation | What the app does |
|---|---|
| Both agree | Saves according to your saving mode |
| Only the AI understood | Shows the entry |
| They disagree on direction or amount | **Asks** which is right |
| Something is missing (who, how much, which way) | **Asks only that** — tap, type or say it |
| Refusal, condition or question (“मत लिखना”, “अगर…”, “क्या…”) | Saves nothing |

Every card shows what the app heard.

## Voice engines and your own API key (optional)

Open **Settings → Voice and AI**:

- **Free** — browser voice and built-in rules. No key.
- **Smart** — pick Groq, Gemini or OpenAI, paste one key and press **Test key**; listening and understanding both switch on.
- **Custom** — choose the speech engine and the AI separately.

| Engine | Key | Notes |
|---|---|---|
| **Browser voice** (default) | none | Chrome or Edge speech recognition. Needs internet. |
| **Groq Whisper** (`whisper-large-v3`) | Groq key | Recommended for noisy shops. |
| **Gemini (audio)** | Google AI Studio key | |
| **OpenAI (transcribe)** | OpenAI key | |

If the chosen AI provider is busy or over its limit, your other saved key is tried; if none answers, the built-in rules are used.

**Where keys live:** only in this browser's local storage on this device. The app calls the provider directly from the browser. There is no Bol Khata server, and no key is stored in this repository or the Docker image.

To add a provider, add it in [lib/providers/index.js](lib/providers/index.js) and allow its address in [nginx/security-headers.conf](nginx/security-headers.conf) and [vercel.json](vercel.json).

---

## Browser support

| Browser | Browser voice | Voice with own key | Ledger |
|---|---|---|---|
| Chrome / Edge (Android, desktop) | ✅ main target | ✅ | ✅ |
| Safari (iOS, macOS) | best effort | ✅ | ✅ |
| Firefox | ❌ type, or use own key | ✅ | ✅ |

Spoken replies need a Hindi (or English) voice installed on the device. To install on Android: Chrome menu → **Add to Home screen**.

## Privacy and data

- The ledger is stored **only on this device** (IndexedDB, with a localStorage fallback). Clearing browser data deletes it, so use **Settings → Export backup** regularly.
- Browser voice: the browser's speech service processes the audio. Cloud engine: audio goes only to the provider you chose. Bol Khata stores no audio.
- The backup file is readable JSON with names and amounts; the app warns before saving it.

---

## Develop and test

```bash
npm install          # test tools only
npm test             # unit tests
npm run test:e2e     # browser tests in Chrome (mocked providers)
npm run check        # required files, secret scan, line count
npm run eval         # live understanding test; needs keys in .env (see .env.example)
```

Browser tests find Chrome automatically; otherwise set `CHROME_PATH`.

| Folder | Contents |
|---|---|
| `app/` | Screens, voice control, settings |
| `lib/` | Understanding, speech, providers, storage, reports, text |
| `styles/` | Theme colours and layout |
| `nginx/` | Web server configuration |
| `scripts/`, `tests/` | Development server, checks and tests |

## Known limits (prototype)

- Data lives on one device; there is no sync or multi-user use. Export and import is the way to restore.
- Browser voice needs a network, and accuracy varies. Check the card before saying Yes.
- Only the latest entry can be undone.
- Not built yet: editing a customer's name or note, sample data, and protection when the app is open in two tabs.
