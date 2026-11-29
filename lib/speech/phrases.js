/**
 * Short spoken lines that are not part of a command reply. Hindi (Devanagari)
 * serves both Hindi and Hinglish, because a hi-IN voice reads it correctly.
 * Tokens like {amount} are filled by renderReply.
 */

export const PHRASES = {
  hi: {
    noSpeech: "कुछ सुनाई नहीं दिया। फिर से बोलिए।",
    notUnderstood: "समझ नहीं आया। फिर से बोलिए।",
    engineFailed: "आवाज़ समझ नहीं पाए। फिर से बोलिए।",
    heldLost: "पिछली एंट्री सेव नहीं हुई।",
    newCustomer: "यह नया ग्राहक है। नाम जोड़कर सेव करें?",
    askWho: "किसके खाते में?",
    askAmount: "{customer}, कितने रुपये?",
    askDirection: "{customer}, {amount}। उधार दिया, या पैसे मिले?",
    confirmCredit: "{customer} के खाते में {amount} उधार। पक्का करें?",
    confirmPayment: "{customer} से {amount} जमा। पक्का करें?",
    checkFirst: "{customer} पर इतना बाकी नहीं है। {amount} जमा करें?",
    undone: "वापस हो गया।",
    noReminder: "रिमाइंडर की ज़रूरत नहीं।",
  },
  en: {
    noSpeech: "I did not hear anything. Please say it again.",
    notUnderstood: "Sorry, I did not understand. Please say it again.",
    engineFailed: "I could not process the audio. Please try again.",
    heldLost: "The previous entry was not saved.",
    newCustomer: "This is a new customer. Add the name and save?",
    askWho: "Whose account?",
    askAmount: "{customer}, how many rupees?",
    askDirection: "{customer}, {amount}. Credit given, or money received?",
    confirmCredit: "{amount} credit for {customer}. Confirm?",
    confirmPayment: "{amount} received from {customer}. Confirm?",
    checkFirst: "{customer} does not owe that much. Record {amount} as received?",
    undone: "Undone.",
    noReminder: "No reminder needed.",
  },
};

export function phrase(key, lang = "hinglish") {
  const table = lang === "en" ? PHRASES.en : PHRASES.hi;
  return table[key] ?? PHRASES.hi[key] ?? "";
}
