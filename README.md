# Bol Khata — बोल खाता

**A voice-first credit ledger (*udhaar khata*) for kirana shopkeepers.** Say one sentence in Hindi, Hinglish or English, check what the app understood, say **Yes** — and the account is updated.

### ▶ Live app: **https://bolkhata-ten.vercel.app**

No account. No API key. The ledger stays on your device.

| Home | Check before saving | Reports | Dark mode |
|---|---|---|---|
| <img src="screenshots/home.png" width="200" alt="Home screen with the total to collect and customers"> | <img src="screenshots/confirm.png" width="200" alt="A payment shown with the balance before and after, waiting for Yes"> | <img src="screenshots/reports.png" width="200" alt="Today's report with send buttons"> | <img src="screenshots/dark.png" width="200" alt="Home screen in dark mode"> |

## The problem

Neighbourhood shops sell on credit and note it in a paper notebook. Writing while customers wait is slow, entries get missed, totals are added by hand, and asking for money back is awkward. Typing into a form on a phone is no faster.

## The solution

Speak the way you already speak at the counter:

> “Ramesh ko do kilo chini, 180 rupaye udhaar”

Bol Khata finds the name, amount, items and direction, shows them to you, and saves only what you approve. It reads the new balance aloud, keeps every customer's history, and prepares reminders and reports for WhatsApp or Telegram.

---

## Try it in one minute

1. Open the [live app](https://bolkhata-ten.vercel.app) in Chrome on an Android phone or a computer.
2. **Hold** the microphone button, wait for “बोलिए / Speak now”, and say *“Ramesh ko 500 udhaar”*. Let go.
3. Approve the new customer.
4. Say *“Ramesh ne 200 jama kiye”* and then say or tap **Yes**.
5. Ask *“Ramesh ka kitna baaki”*.

No microphone? Tap **लिखें / Type** and type the same sentences.

**Add it to your phone:** in Chrome on Android, open the menu → **Add to Home screen**. In Safari on iPhone, tap **Share** → **Add to Home Screen**.

---

## Run it yourself

```bash
docker compose up
```

Open **http://localhost:3000**. No `.env`, no keys, no build step.

- Different port: `PORT=8080 docker compose up` (Windows PowerShell: `$env:PORT=8080; docker compose up`)
- Stop: `Ctrl+C`, or `docker compose down` if started with `-d`
- Works on Linux, macOS and Windows with Docker. The image is `nginx:alpine` plus static files.

> **The microphone needs a secure page.** `http://localhost:3000` counts as secure. Opening the app from another device by network IP (`http://192.168.x.x:3000`) disables voice; use HTTPS or the live link. Typing always works.

Without Docker, with Node 18 or newer (nothing to install):

```bash
npm start            # http://localhost:3000
```

---

## What it understands

| You say (or type) | What happens |
|---|---|
| `Ramesh ko 500 udhaar` / `रमेश को 500 उधार` | Credit of ₹500 to Ramesh |
| `Ramesh ko do kilo chini aur tel, 180 rupaye` | Credit of ₹180 with items *chini, tel* |
| `Ramesh ne 300 jama kiye` | Payment of ₹300 |
| `Ramesh ka kitna baaki` | Shows and speaks Ramesh's balance |
| `Ramesh ko reminder bhej do` | Prepares a reminder for WhatsApp or Telegram |
| `इस महीने का हिसाब` / `कुल कितना बाकी है` | Shop totals and dues |
| `add 80 credit to Sunil` / `Sunil paid 100` | The same actions in English |

Indian numbers work too: `dedh sau` 150, `dhai sau` 250, `ek hazaar paanch sau` 1500, `१८०`, and corrections such as `180 nahi 280`.

## Safe by design

- **Manual by default:** nothing is saved without your Yes until you choose another mode.
- **Direction is never guessed.** `ko` means credit, `ne` means payment, and `udhaar` or `jama` decide. `Ramesh 500 diye` is questioned.
- **Same name, different people.** With two customers called Ramesh the app asks which one. A note (*mistri*, *chhota*) tells them apart.
- **New customer?** The app asks before creating one.
- **More money than is owed** is checked first, so an advance is never created by accident.
- **Leaving a question** (changing screen) closes it without saving.
- **Undo** the latest entry in one tap. The same entry can never be saved twice.

## How entries save

**Settings → How entries save:**

| Mode | Behaviour |
|---|---|
| **Manual** (default) | Every entry waits for **Yes** — tap it, or say “हाँ” / “नहीं”. |
| **Semi-automatic** | Clear entries save; credits of ₹1,000 or more and AI-only readings wait. |
| **Automatic** | Tap the mic once; it stops when you pause and saves what is clear. When it asks something, it listens for the answer after it has finished speaking. |

In every mode it asks when the name, amount or direction is unclear, for a new customer, and when a payment is larger than the balance.

## Reports, themes and languages

- **Reports:** Today, 7 days, This month or All; entries by day, newest, oldest or largest.
- **Send** a report, the dues list, a customer statement or a reminder on **WhatsApp** or **Telegram**. The message opens already typed and **you press Send**.
- Customers sort by dues, recent activity, name or most entries. Search, customer history, and backup export and import are included.
- **Themes:** Royal Indigo, Emerald or Gold, light or dark; **Auto** follows the device.
- **Languages:** **हिन्दी** with English under every line (default), or plain **English**. Hinglish speech is understood in both.
- **Layouts** for phones and for laptops.

---

## How it works

Two readers check each other:

1. **Built-in rules** — always on, no key. They know Hindi and Hinglish shop phrasing (*udhaar, jama, चढ़ा दो, घटा दो, ले गया, मिले*, number words, corrections).
2. **AI understanding** — optional, with your own key. It reads freer phrasing.

| Situation | What the app does |
|---|---|
| Both agree | Saves according to your saving mode |
| Only the AI understood | Shows the entry |
| They disagree on direction or amount | **Asks** which is right |
| Something is missing (who, how much, which way) | **Asks only that** — tap, type or say it |
| Refusal, condition or question (“मत लिखना”, “अगर…”, “क्या…”) | Saves nothing |

The confirmation screen always shows the words the app heard.

## Better listening with your own API key (optional)

Open **Settings → Voice and AI**:

- **Free** — browser voice and built-in rules. No key.
- **Smart** — pick Groq, Gemini or OpenAI, paste one key and press **Test key**.
- **Custom** — choose the speech engine and the AI separately.

| Speech engine | Key | Notes |
|---|---|---|
| **Browser voice** (default) | none | Chrome or Edge speech recognition. Needs internet. |
| **Groq Whisper** (`whisper-large-v3`) | Groq key | Recommended for noisy shops. |
| **Gemini (audio)** | Google AI Studio key | |
| **OpenAI (transcribe)** | OpenAI key | |

If the chosen AI provider is busy or over its limit, your other saved key is tried; if none answers, the built-in rules are used.

**Where keys live:** only in this browser's local storage on this device. The app calls the provider directly from the browser. There is no Bol Khata server, and no key is stored in this repository or the Docker image.

To add a provider, add it in [lib/providers/index.js](lib/providers/index.js) and allow its address in [nginx/security-headers.conf](nginx/security-headers.conf) and [vercel.json](vercel.json).

---

## Privacy and data

- The ledger is stored **only on this device** (IndexedDB, with a localStorage fallback). Clearing browser data deletes it, so use **Settings → Export backup** regularly.
- Browser voice: the browser's speech service processes the audio. Cloud engine: audio and customer names go only to the provider you chose. Bol Khata stores no audio.
- The backup file is readable JSON with names and amounts; the app warns before saving it.

## Browser support

| Browser | Browser voice | Voice with own key | Ledger |
|---|---|---|---|
| Chrome / Edge (Android, desktop) | ✅ main target | ✅ | ✅ |
| Safari (iOS, macOS) | best effort | ✅ | ✅ |
| Firefox | ❌ type, or use own key | ✅ | ✅ |

Spoken replies need a Hindi (or English) voice installed on the device.

---

## Develop and test

Plain HTML, CSS and JavaScript modules. No framework and no build step.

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
| `nginx/` | Web server configuration for Docker |
| `scripts/`, `tests/` | Development server, checks and tests |
| `screenshots/` | Images used on this page |

Hosting: Docker uses nginx; [vercel.json](vercel.json) gives a Vercel deployment the same security headers.

## Known limits (prototype)

- Data lives on one device; there is no sync or multi-user use. Export and import is the way to restore.
- Browser voice needs a network, and accuracy varies. Read the confirmation screen before saying Yes.
- Only the latest entry can be undone.
- Not built yet: editing a customer's name or note, sample data, and protection when the app is open in two tabs.
