/**
 * Screen text. One table, two columns: [Hindi, English].
 *
 * In Hindi every label shows English underneath (label()); in English only
 * English is shown. t() returns plain text for speech, attributes and
 * messages.
 */

import { escapeHtml } from "./format.js";

const TABLE = {
  "app.brand": ["बोल खाता", "Bol Khata"],
  "app.tagline": ["बोलकर चलने वाला खाता", "Your voice ledger"],
  "nav.khata": ["खाता", "Ledger"],
  "nav.type": ["लिखें", "Type"],
  "nav.settings": ["सेटिंग्स", "Settings"],
  "nav.mic": ["दबाकर बोलिए", "Hold to speak"],
  "nav.back": ["वापस", "Back"],
  "app.total": ["कुल बाकी उधार", "Total to collect"],
  "home.count": ["{n} ग्राहक", "{n} customers"],
  "home.owing": ["{n} से लेना है", "{n} owe you"],
  "home.countOne": ["{n} ग्राहक", "{n} customer"],
  "home.owingOne": ["{n} से लेना है", "{n} owes you"],
  "home.udhaarToday": ["आज उधार", "Credit today"],
  "home.jamaToday": ["आज जमा", "Received today"],
  "app.customers": ["ग्राहक", "Customers"],
  "home.order": ["बाकी पहले", "Dues first"],
  "app.search": ["नाम या पहचान", "Name or note"],
  "app.emptyTitle": ["अभी कोई ग्राहक नहीं।", "No customers yet."],
  "app.emptyBody": ["माइक दबाकर बोलिए: “रमेश को दो किलो चीनी उधार, 180 रुपये”", "Hold the mic and say: “add 180 rupees credit to Ramesh”"],
  "app.noMatch": ["इस खोज से कोई ग्राहक नहीं मिला।", "No customer matches that search."],
  "app.hold": ["दबाए रखिए और बोलिए", "Hold and speak"],
  "bal.due": ["बाकी", "due"],
  "bal.advance": ["एडवांस", "advance"],
  "bal.settled": ["बराबर", "settled"],
  "bal.sentenceDue": ["{amount} लेना बाकी", "{amount} still to collect"],
  "bal.sentenceAdvance": ["{amount} एडवांस, आपके पास जमा", "{amount} paid in advance"],
  "bal.sentenceZero": ["हिसाब बराबर", "Account settled"],
  "time.today": ["आज", "Today"],
  "time.yesterday": ["कल", "Yesterday"],
  "time.days": ["{n} दिन पहले", "{n} days ago"],
  "app.credit": ["उधार", "Credit"],
  "app.payment": ["जमा", "Received"],
  "app.micStarting": ["माइक चालू हो रहा है…", "Starting the mic…"],
  "app.speakNow": ["अब बोलिए…", "Speak now…"],
  "app.processing": ["समझ रहा हूँ…", "Understanding…"],
  "voice.releaseHint": ["बोलना खत्म हो तो बटन छोड़ दीजिए", "Let go when you have finished"],
  "voice.tapHint": ["बोलिए, रुकते ही समझ लेंगे", "Speak; it stops when you pause"],
  "app.engine": ["आवाज़: {engine}", "Voice: {engine}"],
  "app.aiEngine": ["AI: {provider}", "AI: {provider}"],
  "app.aiOffLabel": ["AI: बंद", "AI: off"],
  "app.aiThinking": ["AI से समझ रहा हूँ…", "Asking AI…"],
  "app.aiTag": ["AI", "AI"],
  "app.aiOn": ["AI समझ चालू: {provider}", "AI understanding is on: {provider}"],
  "app.aiFailed": ["{provider} से जवाब नहीं मिला — साधारण समझ इस्तेमाल हुई।", "No answer from {provider} — used the built-in rules."],
  "sheet.saved": ["{kind} सेव हुआ", "{kind} saved"],
  "sheet.now": ["अब हिसाब", "Balance now"],
  "sheet.after": ["सेव के बाद", "After saving"],
  "sheet.before": ["अभी", "Now"],
  "app.heard": ["सुना", "Heard"],
  "app.items": ["सामान", "Items"],
  "app.undo": ["वापस", "Undo"],
  "app.undoDone": ["वापस हो गया", "Undone"],
  "app.hear": ["सुनिए", "Listen"],
  "app.confirm": ["हाँ, सेव करें", "Yes, save"],
  "app.cancel": ["रद्द करें", "Cancel"],
  "app.dismiss": ["बंद करें", "Close"],
  "held.large": ["बड़ा उधार — एक बार देख लीजिए", "Large credit — please check"],
  "held.ai": ["AI ने समझा — जाँचकर सेव करें", "Understood by AI — check, then save"],
  "held.answer": ["जाँचकर सेव करें", "Check, then save"],
  "held.check": ["एक बार देख लीजिए", "Please check"],
  "held.nothingDue": ["{name} पर कुछ बाकी नहीं है", "{name} does not owe anything"],
  "held.moreThanDue": ["{name} पर सिर्फ़ {amount} बाकी है", "{name} only owes {amount}"],
  "ask.title": ["बस इतना बताइए", "Just one thing"],
  "ask.who": ["किसके खाते में?", "Whose account?"],
  "ask.amount": ["कितने रुपये?", "How many rupees?"],
  "ask.which": ["कौन-सी रकम सही है?", "Which amount is right?"],
  "ask.direction": ["उधार दिया, या पैसे मिले?", "Credit given, or money received?"],
  "ask.credit": ["उधार दिया", "Credit given"],
  "ask.creditSub": ["बाकी बढ़ेगा", "balance goes up"],
  "ask.payment": ["पैसे मिले", "Money received"],
  "ask.paymentSub": ["बाकी घटेगा", "balance goes down"],
  "ask.newName": ["नया: {name}", "New: {name}"],
  "ask.ok": ["ठीक", "OK"],
  "ask.sayIt": ["माइक दबाकर बोलकर भी बता सकते हैं", "You can also hold the mic and say it"],
  "ask.orExisting": ["या पुराने ग्राहक में डालें", "Or add to an existing customer"],
  "app.newCustomer": ["नया ग्राहक — सेव करें?", "New customer — save?"],
  "app.unknownCustomer": ["किस ग्राहक का?", "Which customer?"],
  "app.createCustomer": ["नया बनाएँ", "Create"],
  "app.balance": ["बाकी", "Balance"],
  "app.openAccount": ["हिसाब देखें", "Open account"],
  "app.summary": ["आज का हिसाब", "Today's summary"],
  "app.summaryUdhaar": ["उधार", "Credit"],
  "app.summaryJama": ["जमा", "Received"],
  "app.summaryNet": ["नेट", "Net"],
  "app.reminder": ["याद दिलाएँ", "Reminder"],
  "app.whatsapp": ["WhatsApp पर भेजें", "Send on WhatsApp"],
  "app.copy": ["मैसेज कॉपी करें", "Copy message"],
  "app.copied": ["मैसेज कॉपी हो गया।", "Message copied."],
  "app.noReminderNeeded": ["कुछ बाकी नहीं, याद दिलाने की ज़रूरत नहीं।", "Nothing is due, so no reminder is needed."],
  "app.notSaved": ["सेव नहीं हुआ", "Not saved"],
  "app.closedUnsaved": ["सवाल बंद हुआ। कुछ सेव नहीं हुआ।", "The question was closed. Nothing was saved."],
  "app.retry": ["फिर बोलिए", "Try again"],
  "app.typeInstead": ["लिखकर दें", "Type instead"],
  "app.holdLongerTitle": ["थोड़ा रुककर बोलिए", "Wait a moment before speaking"],
  "app.holdLonger": ["बटन दबाए रखिए। “अब बोलिए” दिखने के बाद बोलिए, और खत्म करके छोड़िए।", "Keep holding. Speak after “Speak now” appears, then let go."],
  "type.title": ["लिखकर बताइए", "Type your entry"],
  "app.typePlaceholder": ["रमेश को 500 उधार", "Sunil paid 500"],
  "app.send": ["भेजें", "Send"],
  "type.ex1": ["रमेश को 500 उधार", "add 500 credit to Ramesh"],
  "type.ex2": ["रमेश ने 200 जमा", "Ramesh paid 200"],
  "type.ex3": ["आज का हिसाब", "today's summary"],
  "cust.history": ["हिसाब", "History"],
  "cust.entries": ["{n} एंट्री", "{n} entries"],
  "cust.entry": ["{n} एंट्री", "{n} entry"],
  "cust.last": ["आखिरी: {when}", "Last: {when}"],
  "app.noTxn": ["अभी कोई एंट्री नहीं।", "No entries yet."],
  "set.title": ["सेटिंग्स", "Settings"],
  "set.app": ["ऐप", "App"],
  "set.data": ["आपका डेटा", "Your data"],
  "set.voiceRow": ["आवाज़ और AI", "Voice and AI"],
  "set.appearance": ["रंग-रूप", "Appearance"],
  "set.language": ["भाषा", "Language"],
  "set.backup": ["बैकअप", "Backup"],
  "set.backupSub": ["बनाएँ या वापस लाएँ", "Export or restore"],
  "set.privacyRow": ["निजता", "Privacy"],
  "set.privacySub": ["खाता सिर्फ़ इस फ़ोन में", "The ledger stays on this device"],
  "set.smartTitle": ["स्मार्ट मोड चालू कीजिए", "Turn on Smart mode"],
  "set.smartSub": ["कैसे भी बोलिए, बेहतर समझेगा", "Understands free speech better"],
  "set.modeFree": ["मुफ़्त", "Free"],
  "set.modeFreeSub": ["ब्राउज़र की आवाज़। कोई कुंजी नहीं।", "Browser voice. No key needed."],
  "set.modeSmart": ["स्मार्ट", "Smart"],
  "set.modeSmartSub": ["शोर में बेहतर सुनता है, कैसे भी बोलिए।", "Hears better in noise; speak any way."],
  "set.modeCustom": ["अपने हिसाब से", "Custom"],
  "set.modeCustomSub": ["सुनने और समझने की सेवा अलग चुनिए।", "Choose listening and understanding separately."],
  "set.best": ["बेहतर", "BEST"],
  "set.smartPrivacy": ["स्मार्ट मोड में आवाज़ और ग्राहकों के नाम {provider} को जाते हैं। कुंजी सिर्फ़ इस फ़ोन में रहती है।", "In Smart mode your audio and customer names go to {provider}. The key stays on this device."],
  "set.voice": ["आवाज़ पहचान", "Speech-to-text"],
  "set.ai": ["AI समझ", "AI understanding"],
  "set.aiHelp": ["AI हर वाक्य पढ़ता है और ऐप के नियम उसकी जाँच करते हैं। दोनों सहमत हों तो सेव, वरना आपसे पूछा जाता है।", "AI reads every sentence and the app's rules check it. If they agree it is saved; otherwise you are asked."],
  "set.off": ["बंद", "Off"],
  "set.keys": ["API कुंजियाँ", "API keys"],
  "set.keyPlaceholder": ["API कुंजी यहाँ चिपकाएँ", "Paste API key"],
  "set.show": ["दिखाएँ", "Show"],
  "set.test": ["कुंजी जाँचें", "Test key"],
  "set.testing": ["जाँच रहा है…", "Checking…"],
  "set.clear": ["हटाएँ", "Remove"],
  "set.getKey": ["कुंजी कहाँ मिलेगी?", "Get a key"],
  "set.keyOk": ["कुंजी ठीक है।", "Key works."],
  "set.keySet": ["कुंजी सेव है", "Key saved"],
  "set.keyNotSet": ["कुंजी नहीं डाली", "Key not set"],
  "set.needsKey": ["कुंजी चाहिए", "needs key"],
  "set.keyPrefix": ["यह {provider} की कुंजी नहीं लगती (आमतौर पर {prefix} से शुरू होती है)।", "This does not look like a {provider} key (usually starts with {prefix})."],
  "set.models": ["मॉडल (एडवांस)", "Models (advanced)"],
  "set.sttModel": ["आवाज़ मॉडल", "Speech model"],
  "set.intentModel": ["AI मॉडल", "AI model"],
  "set.modelSwitched": ["मॉडल {model} इस कुंजी पर नहीं है — {next} चुना गया।", "Model {model} is not available on this key — switched to {next}."],
  "set.modelMissing": ["मॉडल {model} इस कुंजी पर उपलब्ध नहीं है।", "Model {model} is not available on this key."],
  "set.backupHelp": ["आपका खाता सिर्फ़ इसी डिवाइस पर है। समय-समय पर बैकअप फ़ाइल बनाएँ।", "Your ledger lives only on this device. Export a backup regularly."],
  "set.export": ["बैकअप डाउनलोड करें", "Export backup"],
  "set.import": ["बैकअप लोड करें", "Restore backup"],
  "set.exportWarn": ["बैकअप फ़ाइल में ग्राहकों के नाम और रकम साफ़ पढ़ी जा सकती है। इसे निजी रखें। आगे बढ़ें?", "The backup file contains names and amounts in readable form. Keep it private. Continue?"],
  "set.importConfirm": ["क्या इस खाते को बैकअप से बदलें? इसमें {customers} ग्राहक और {txns} एंट्री हैं। मौजूदा डेटा बदला जाएगा।", "Replace this ledger with the backup? It has {customers} customers and {txns} entries. Current data will be replaced."],
  "set.importDone": ["बैकअप लोड हो गया।", "Backup restored."],
  "set.importBad": ["यह बोल खाता की बैकअप फ़ाइल नहीं है।", "This is not a Bol Khata backup."],
  "set.privacy": ["ब्राउज़र आवाज़ में Chrome की सेवा आवाज़ सुनती है। स्मार्ट मोड में आवाज़ और नाम सिर्फ़ आपकी चुनी सेवा को जाते हैं। बोल खाता का कोई सर्वर नहीं है।", "With browser voice, Chrome's speech service hears the audio. In Smart mode, audio and names go only to the service you choose. Bol Khata has no server."],
  "look.mode": ["रोशनी", "Brightness"],
  "look.auto": ["ऑटो", "Auto"],
  "look.light": ["हल्का", "Light"],
  "look.dark": ["गहरा", "Dark"],
  "look.colour": ["रंग", "Colour"],
  "look.autoHelp": ["ऑटो में फ़ोन की सेटिंग के हिसाब से हल्का या गहरा।", "Auto follows your device's light or dark setting."],
  "look.indigo": ["रॉयल इंडिगो", "Royal Indigo"],
  "look.indigoSub": ["साफ़ और शानदार", "Clean and premium"],
  "look.emerald": ["पन्ना हरा", "Emerald"],
  "look.emeraldSub": ["शांत हरा", "Calm money green"],
  "look.gold": ["सुनहरा", "Gold"],
  "look.goldSub": ["शाही अंदाज़", "Rich and bold"],
  "lang.soon": ["जल्द आ रहा है", "Coming soon"],
  "lang.help": ["हिन्दी में हर लाइन के नीचे अंग्रेज़ी भी दिखती है। भाषा से बोलने की भाषा और जवाब भी बदलते हैं।", "Hindi shows English under every line. The choice also sets the speech language and spoken replies."],
  "app.openSettings": ["सेटिंग्स खोलें", "Open settings"],
  "app.notSupported": ["इस ब्राउज़र में आवाज़ उपलब्ध नहीं है।", "Voice input is not available in this browser."],
  "app.notSupportedBody": ["लिखकर दें, नतीजा वही है। आवाज़ के लिए Chrome में खोलें।", "Typing works exactly the same. For voice, open this page in Chrome."],
  "app.insecure": ["आवाज़ के लिए सुरक्षित पेज चाहिए।", "Voice needs a secure page."],
  "app.insecureBody": ["ऐप को HTTPS या http://localhost पर खोलें। साधारण LAN पते पर माइक नहीं चलेगा।", "Open the app over HTTPS or on http://localhost. A plain LAN address cannot use the microphone."],
  "app.denied": ["माइक की अनुमति बंद है।", "Microphone permission is blocked."],
  "app.deniedBody": ["ब्राउज़र सेटिंग में माइक चालू करें, फिर बटन दबाएँ। आप लिख भी सकते हैं।", "Allow the microphone in browser settings, then try again. You can also type."],
  "app.noMic": ["कोई माइक नहीं मिला।", "No microphone found."],
  "app.noMicBody": ["माइक जोड़ें या चालू करें, या लिखकर दें।", "Connect or enable a microphone, or type instead."],
  "app.noSpeech": ["कुछ सुनाई नहीं दिया", "Nothing was heard"],
  "app.network": ["आवाज़ के लिए इंटरनेट चाहिए।", "Voice needs an internet connection."],
  "app.networkBody": ["खाता ऑफ़लाइन भी चलता है — एंट्री लिख दें।", "The ledger works offline — type the entry."],
  "app.storage": ["एंट्री सेव नहीं हुई।", "The entry was not saved."],
  "app.storageBody": ["ब्राउज़र ने डेटा नहीं रखा (जगह कम या बंद)। जगह खाली करके फिर कोशिश करें।", "The browser refused to store data (full or blocked). Free some space and try again."],
  "app.micReadyTitle": ["माइक तैयार है", "Microphone ready"],
  "app.micReady": ["अब बटन दबाकर रखिए और बोलिए।", "Now hold the button and speak."],
  "prov.no_key": ["{provider} की कुंजी नहीं डाली — ब्राउज़र आवाज़ चल रही है।", "{provider} key not set — using browser voice."],
  "prov.bad_key": ["{provider} ने कुंजी नहीं मानी। सेटिंग्स में जाँचें।", "{provider} rejected the key. Check it in Settings."],
  "prov.quota": ["{provider} की सीमा पूरी हो गई। बाद में कोशिश करें।", "{provider} limit reached. Try again later."],
  "prov.model": ["{provider} का मॉडल नहीं मिला। सेटिंग्स में जाँचें।", "{provider} model not found. Check it in Settings."],
  "prov.bad_request": ["{provider} यह आवाज़ नहीं समझ पाया। फिर बोलिए।", "{provider} could not process this audio. Try again."],
  "prov.network": ["{provider} तक नहीं पहुँच पाए। इंटरनेट जाँचें।", "Could not reach {provider}. Check the connection."],
  "prov.timeout": ["{provider} ने बहुत देर लगाई। फिर बोलिए।", "{provider} took too long. Try again."],
  "prov.server": ["{provider} में दिक्कत है। फिर कोशिश करें।", "{provider} is having trouble. Try again."],
  "prov.bad_response": ["{provider} का जवाब समझ नहीं आया। फिर बोलिए।", "{provider} sent an unexpected reply. Try again."],
  "prov.unsupported": ["यह ब्राउज़र {provider} के लिए आवाज़ रिकॉर्ड नहीं कर सकता।", "This browser cannot record audio for {provider}."],
  "nav.reports": ["रिपोर्ट", "Reports"],
  "engine.browser": ["ब्राउज़र आवाज़", "Browser voice"],
  "app.holdTap": ["एक बार दबाइए और बोलिए", "Tap once and speak"],
  "voice.answerHint": ["जवाब बोलिए: हाँ, नहीं, उधार या जमा", "Say your answer: yes, no, credit or received"],
  "app.telegram": ["Telegram पर भेजें", "Send on Telegram"],
  "share.help": ["ऐप में संदेश लिखा मिलेगा, “भेजें” आप दबाएँगे।", "The message opens already typed. You press Send."],
  "rep.heading": ["बोल खाता रिपोर्ट", "Bol Khata report"],
  "rep.today": ["आज", "Today"],
  "rep.week": ["7 दिन", "7 days"],
  "rep.month": ["यह महीना", "This month"],
  "rep.all": ["सब", "All"],
  "rep.net": ["नेट उधार", "Net credit"],
  "rep.entries": ["एंट्री", "Entries"],
  "rep.none": ["इस अवधि में कोई एंट्री नहीं।", "No entries in this period."],
  "rep.new": ["नई पहले", "Newest"],
  "rep.old": ["पुरानी पहले", "Oldest"],
  "rep.big": ["बड़ी रकम", "Largest"],
  "rep.send": ["रिपोर्ट भेजें", "Send report"],
  "rep.dues": ["बाकी की सूची", "Dues list"],
  "rep.statement": ["हिसाब भेजें", "Send statement"],
  "rep.more": ["…और {n} एंट्री", "…and {n} more"],
  "sort.due": ["बाकी", "Dues"],
  "sort.recent": ["हाल के", "Recent"],
  "sort.name": ["नाम", "Name"],
  "sort.most": ["ज़्यादा एंट्री", "Most used"],
  "auto.title": ["सेव करने का तरीका", "How entries save"],
  "auto.manual": ["मैनुअल", "Manual"],
  "auto.manualSub": ["हर एंट्री के लिए आप “हाँ” कहेंगे या दबाएँगे।", "You say or tap Yes for every entry."],
  "auto.semi": ["सेमी-ऑटोमैटिक", "Semi-automatic"],
  "auto.semiSub": ["साफ़ एंट्री खुद सेव होगी, शक होने पर पूछेगा।", "Clear entries save by themselves; doubtful ones ask."],
  "auto.auto": ["ऑटोमैटिक", "Automatic"],
  "auto.autoSub": ["माइक एक बार दबाइए। खुद सेव करेगा, सवाल का जवाब बोलकर दीजिए।", "Tap the mic once. It saves by itself; answer questions by voice."],
  "auto.note": ["ऑटोमैटिक में भी नाम, रकम या उधार-जमा साफ़ न हो, ग्राहक नया हो, या जमा बाकी से ज़्यादा हो, तो पूछेगा।", "Even in Automatic it asks when the name, amount or direction is unclear, for a new customer, or when a payment is more than the balance."],
  "set.reports": ["रिपोर्ट भेजना", "Report sharing"],
  "set.reportsSub": ["अपना WhatsApp नंबर जोड़ें", "Add your WhatsApp number"],
  "set.reportPhone": ["आपका WhatsApp नंबर", "Your WhatsApp number"],
  "set.reportPhoneHelp": ["रिपोर्ट इसी नंबर की चैट में खुलेगी। खाली छोड़ें तो WhatsApp में चैट चुनिए।", "Reports open in a chat with this number. Leave it empty to choose the chat in WhatsApp."],
  "set.phoneBad": ["10 अंकों का मोबाइल नंबर लिखिए।", "Enter a 10-digit mobile number."],
  "set.phoneOk": ["नंबर सेव हुआ।", "Number saved."],
};

export const LANG_CODES = Object.freeze(["hi", "en"]);

export const STRINGS = Object.fromEntries(
  LANG_CODES.map((lang, column) => [
    lang,
    Object.fromEntries(Object.entries(TABLE).map(([key, row]) => [key, row[column]])),
  ])
);

let current = "hi";

export function setLang(lang) {
  current = lang === "en" ? "en" : "hi";
  return current;
}

export function getLang() {
  return current;
}

export function t(key, lang = current) {
  const dict = STRINGS[lang] || STRINGS.hi;
  return dict[key] ?? STRINGS.en[key] ?? key;
}

/** t() with {name} placeholders. A function value is resolved per language. */
export function tf(key, vars = {}, lang = current) {
  return t(key, lang).replace(/\{(\w+)\}/g, (match, name) => {
    if (!(name in vars)) return match;
    const value = vars[name];
    return String(typeof value === "function" ? value(lang === "en" ? "en" : "hi") : value);
  });
}

/** Hindi with English underneath, as escaped HTML. */
export function bilingual(hindi, english, lang = current) {
  if (lang === "en") return escapeHtml(english);
  if (!english || hindi === english) return escapeHtml(hindi);
  return `<span class="bi">${escapeHtml(hindi)}<small lang="en">${escapeHtml(english)}</small></span>`;
}

/** A screen label as HTML. Placeholders are filled in both languages. */
export function label(key, vars = {}, lang = current) {
  return bilingual(tf(key, vars, "hi"), tf(key, vars, "en"), lang);
}

export function allKeys() {
  return Object.keys(TABLE);
}
