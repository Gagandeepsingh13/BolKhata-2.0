/**
 * Reply templates. The resolver emits templates with tokens; the ledger fills
 * them at render time, so one command renders correctly in speech and screen.
 */

export const TEMPLATES = {
  add_credit: {
    spoken: "{customer} के खाते में {amount} उधार लिख दिए। अब बाकी {balance}।",
    display: "{customer} ke khate mein {amount} udhaar likh diye. Ab baaki {balance}.",
  },
  record_payment: {
    spoken: "{customer} से {amount} जमा मिले। अब बाकी {balance}।",
    display: "{customer} se {amount} jama mile. Ab baaki {balance}.",
  },
  check_balance: {
    spoken: "{customer} का बाकी {balance}।",
    display: "{customer} ka baaki {balance}.",
  },
  send_reminder: {
    spoken: "{customer} को {balance} का रिमाइंडर भेजें?",
    display: "{customer} ko {balance} ka reminder bhejein?",
  },
  daily_summary: {
    spoken: "आज का उधार {udhaar}, जमा {jama}, नेट {net}।",
    display: "Aaj ka udhaar {udhaar}, jama {jama}, net {net}.",
  },
  clarify: {
    spoken: "किस {customer} की बात है? एक चुनिए।",
    display: "Kis {customer} ki baat hai? Ek chuniye.",
  },
  error: {
    spoken: "समझ नहीं आया। फिर से बोलिए।",
    display: "Samajh nahi aaya. Phir se boliye.",
  },
};

/** English replies. The command contract stays Hindi + Hinglish; English is
 *  chosen at render time from this table. */
export const TEMPLATES_EN = {
  add_credit: "{amount} credit added to {customer}. Balance {balance}.",
  record_payment: "{amount} received from {customer}. Balance {balance}.",
  check_balance: "{customer} owes {balance}.",
  send_reminder: "Send {customer} a reminder for {balance}?",
  daily_summary: "Today: credit {udhaar}, received {jama}, net {net}.",
  clarify: "Which {customer} do you mean? Pick one.",
  error: "Sorry, I did not understand. Please say it again.",
};

/**
 * Build exactly the six-field command. No extra keys, ever.
 * @param {import("../types.js").Intent} intent
 */
export function makeCommand(intent, data = {}) {
  const tpl = TEMPLATES[intent];
  if (!tpl) throw new Error(`No template for intent: ${intent}`);

  return {
    intent,
    customer_name: typeof data.customer_name === "string" ? data.customer_name : "",
    items: Array.isArray(data.items) ? data.items.map(String) : [],
    amount: data.amount == null ? null : Number(data.amount),
    spoken_reply: tpl.spoken,
    display_reply: tpl.display,
  };
}
