/**
 * Shared typedefs. This file is documentation only — it has no runtime exports.
 * Editors and `// @ts-check` consumers pick these up without a build step.
 */

/**
 * @typedef {"add_credit"|"record_payment"|"check_balance"
 *           |"send_reminder"|"daily_summary"|"clarify"|"error"} Intent
 */

/**
 * The strict six-field turn contract. No extra keys are allowed.
 *
 * @typedef {Object} Command
 * @property {Intent} intent
 * @property {string} customer_name
 * @property {string[]} items
 * @property {number|null} amount
 * @property {string} spoken_reply   Devanagari template
 * @property {string} display_reply  Latin Hinglish template
 */

/**
 * @typedef {Object} Customer
 * @property {string} id
 * @property {string} name
 * @property {string} [note]
 * @property {string} [phone]
 * @property {number} balance
 * @property {number} createdAt
 * @property {boolean} [example]
 */

/**
 * @typedef {Object} Txn
 * @property {string} id
 * @property {string|null} turnId
 * @property {string} customerId
 * @property {"credit"|"payment"} kind
 * @property {number} amount
 * @property {string[]} items
 * @property {number} at
 * @property {string} [note]
 */

/**
 * @typedef {Object} UndoRecord
 * @property {string} turnId
 * @property {string} customerId
 * @property {string} txnId
 * @property {boolean} removedCustomer
 * @property {number} previousTotalPending
 */

/**
 * @typedef {Object} Candidate
 * @property {string} id
 * @property {string} name
 * @property {string} [note]
 * @property {number} balance
 * @property {number|null} lastActivityAt
 */

/**
 * @typedef {Object} TurnResult
 * @property {string} transcript
 * @property {Command} command
 * @property {Candidate[]} candidates
 * @property {string|null} customerId  the resolved customer's id; identity is
 *   the id, never the display name (two customers may share a name)
 * @property {string} [action]  for `clarify`: the intent to apply once a
 *   candidate is chosen
 * @property {string|null} [hint]  machine code for the retry message
 */

export const COMMAND_FIELDS = Object.freeze([
  "intent",
  "customer_name",
  "items",
  "amount",
  "spoken_reply",
  "display_reply",
]);

export const INTENTS = Object.freeze([
  "add_credit",
  "record_payment",
  "check_balance",
  "send_reminder",
  "daily_summary",
  "clarify",
  "error",
]);
