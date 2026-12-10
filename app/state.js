
/**
 * BolKhata 2.0 - Application state management.
 * Ledger projection, role-based permissions,
 * customer management and transaction attribution.
 */

import * as repo from "../lib/db/repository.js";

import { dayKey } from "../lib/format.js";

import {
  sortCustomers,
  CUSTOMER_SORTS
} from "../lib/report.js";

import {
  requirePermission
} from "../lib/auth/permissions.js";

export const state = {
  customers: [],
  txns: [],
  appliedTurns: new Set(),
  undo: null,
  pending: null,
  held: null,
  draft: null,
  lang: "hi",
  filter: "",
  sort: "due",
  report: {
    period: "today",
    order: "new"
  },
  expanded: new Set(),
  busy: false,
  interim: "",
  notice: null,
  storage: "none",
  lastResult: null
};

const LANG_KEY = "bol-khata:lang";
const SORT_KEY = "bol-khata:sort";

export const LANGS = ["hi", "en"];

// UNIQUE IDENTIFIER

export function uuid() {
  try {
    if (globalThis.crypto?.randomUUID) {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }

  return "id-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 10);
}

function normalizeName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function customerRecord(customer) {
  const record = {
    id: customer.id,
    name: customer.name,
    createdAt: customer.createdAt
  };

  if (customer.note) {
    record.note = customer.note;
  }

  if (customer.phone) {
    record.phone = customer.phone;
  }

  if (customer.example) {
    record.example = true;
  }

  return record;
}

function verifyActor(actor, permission) {
  const current = requirePermission(permission);

  if (current.id !== actor.id) {
    throw new Error(
      "Your session has changed. Please sign in again."
    );
  }

  return current;
}

// INITIALIZE APPLICATION STATE

export async function initState() {
  requirePermission("ledger.read");

  state.storage = await repo.init();

  try {
    const saved = localStorage.getItem(LANG_KEY);

    if (LANGS.includes(saved)) {
      state.lang = saved;
    }

    const sort = localStorage.getItem(SORT_KEY);

    if (CUSTOMER_SORTS.includes(sort)) {
      state.sort = sort;
    }

  } catch {
    /* storage may be blocked */
  }

  await reload();

  return state.storage;
}

// RELOAD LEDGER

export async function reload() {
  const actor = requirePermission("ledger.read");

  const {
    customers,
    txns,
    meta
  } = await repo.loadLedger();

  verifyActor(actor, "ledger.read");

  const balances = new Map();
  const lastAt = new Map();

  for (const txn of txns) {
    const delta = txn.kind === "credit"
      ? txn.amount
      : -txn.amount;

    balances.set(
      txn.customerId,
      (balances.get(txn.customerId) || 0) + delta
    );

    if (
      !lastAt.has(txn.customerId) ||
      txn.at > lastAt.get(txn.customerId)
    ) {
      lastAt.set(txn.customerId, txn.at);
    }
  }

  state.txns = txns
    .slice()
    .sort((a, b) => b.at - a.at);

  state.customers = customers.map(customer => ({
    ...customer,

    balance: Math.round(
      balances.get(customer.id) || 0
    ),

    lastActivityAt:
      lastAt.get(customer.id) ?? null
  }));

  state.appliedTurns = new Set(
    Array.isArray(meta.appliedTurns)
      ? meta.appliedTurns
      : []
  );

  state.undo = meta.undo || null;

  state.customers = sortCustomers(
    state.customers,
    state.txns,
    state.sort
  );
}

// CUSTOMER LOOKUP

export function roster() {
  return state.customers.map(customer => ({
    id: customer.id,
    name: customer.name,
    note: customer.note || "",
    balance: customer.balance,
    lastActivityAt: customer.lastActivityAt
  }));
}

export function findCustomer(name) {
  const target = normalizeName(name);

  return state.customers.find(
    customer =>
      normalizeName(customer.name) === target
  ) || null;
}

export function findCustomerById(id) {
  return state.customers.find(
    customer => customer.id === id
  ) || null;
}

export function txnsFor(customerId) {
  return state.txns.filter(
    txn => txn.customerId === customerId
  );
}

// FINANCIAL SUMMARY

export function totalPending() {
  return state.customers.reduce(
    (sum, customer) =>
      sum + Math.max(0, customer.balance),
    0
  );
}

export function summaryToday(now = Date.now()) {
  const today = dayKey(now);

  let udhaar = 0;
  let jama = 0;

  for (const txn of state.txns) {
    if (dayKey(txn.at) !== today) {
      continue;
    }

    if (txn.kind === "credit") {
      udhaar += txn.amount;
    } else {
      jama += txn.amount;
    }
  }

  return {
    udhaar,
    jama,
    net: udhaar - jama
  };
}

// CREATE CUSTOMER

export async function createCustomer(
  name,
  { forceNew = false } = {}
) {
  requirePermission("customers.manage");

  const clean = String(name || "").trim();

  if (!clean) {
    throw new Error("Customer name is required");
  }

  const existing = forceNew
    ? null
    : findCustomer(clean);

  if (existing) {
    return existing;
  }

  const customer = {
    id: uuid(),
    name: clean,
    createdAt: Date.now()
  };

  await repo.putCustomer(customer);

  await reload();

  return findCustomerById(customer.id);
}

// APPLY FINANCIAL TRANSACTION

export async function applyCommand(
  command,
  turnId,
  { customerId } = {}
) {
  const actor = requirePermission("ledger.write");

  if (!turnId) {
    throw new Error("turnId is required");
  }

  if (state.appliedTurns.has(turnId)) {
    return {
      duplicate: true
    };
  }

  if (
    !command ||
    !["add_credit", "record_payment"]
      .includes(command.intent)
  ) {
    throw new Error("Invalid transaction type");
  }

  if (
    !Number.isFinite(command.amount) ||
    !Number.isInteger(command.amount) ||
    command.amount <= 0 ||
    command.amount > 1000000
  ) {
    throw new Error("Invalid transaction amount");
  }

  let customer = customerId
    ? findCustomerById(customerId)
    : findCustomer(command.customer_name);

  let created = false;

  if (customerId && !customer) {
    throw new Error("Customer not found");
  }

  if (!customer) {
    requirePermission("customers.manage");

    const name = String(
      command.customer_name || ""
    ).trim();

    if (!name) {
      throw new Error("Customer name is required");
    }

    customer = {
      id: uuid(),
      name,
      createdAt: Date.now()
    };

    await repo.putCustomer(customer);

    created = true;
  }

  verifyActor(actor, "ledger.write");

  const txn = {
    id: uuid(),
    turnId,
    customerId: customer.id,

    kind: command.intent === "add_credit"
      ? "credit"
      : "payment",

    amount: Math.round(command.amount),

    items: Array.isArray(command.items)
      ? command.items
      : [],

    at: Date.now(),

    createdBy: actor.userId,
    createdByUsername: actor.username,
    createdByRole: actor.role,
    authSessionId: actor.id
  };

  await repo.putTxn(txn);

  const applied = [
    ...state.appliedTurns,
    turnId
  ];

  await repo.putMeta(
    "appliedTurns",
    applied
  );

  await repo.putMeta("undo", {
    turnId,
    customerId: customer.id,
    txnId: txn.id,
    removedCustomer: created,
    previousTotalPending: totalPending()
  });

  await reload();

  return {
    customer: findCustomerById(customer.id),
    txn,
    created
  };
}

// OWNER-ONLY UNDO

export async function undoLast() {
  requirePermission("ledger.undo");

  const record = state.undo;

  if (!record) {
    return null;
  }

  await repo.deleteTxn(record.txnId);

  if (record.removedCustomer) {
    const remaining = state.txns.filter(
      txn =>
        txn.customerId === record.customerId &&
        txn.id !== record.txnId
    );

    if (!remaining.length) {
      await repo.deleteCustomer(
        record.customerId
      );
    }
  }

  await repo.putMeta("undo", null);

  await reload();

  return record;
}

// RENAME CUSTOMER

export async function renameCustomer(id, name) {
  requirePermission("customers.manage");

  const clean = String(name || "").trim();

  if (!clean) {
    throw new Error("Name cannot be empty");
  }

  const customer = findCustomerById(id);

  if (!customer) {
    throw new Error("Customer not found");
  }

  await repo.putCustomer({
    ...customerRecord(customer),
    name: clean
  });

  await reload();
}

// CUSTOMER NOTES

export async function setNote(id, note) {
  requirePermission("customers.manage");

  const customer = findCustomerById(id);

  if (!customer) {
    throw new Error("Customer not found");
  }

  const clean = String(note || "").trim();

  const record = customerRecord(customer);

  if (clean) {
    record.note = clean;
  } else {
    delete record.note;
  }

  await repo.putCustomer(record);

  await reload();
}

// CUSTOMER PHONE

export async function setPhone(id, phone) {
  requirePermission("customers.manage");

  const customer = findCustomerById(id);

  if (!customer) {
    throw new Error("Customer not found");
  }

  const record = customerRecord(customer);

  if (phone) {
    record.phone = phone;
  } else {
    delete record.phone;
  }

  await repo.putCustomer(record);

  await reload();
}

// DELETE CUSTOMER

export async function deleteCustomer(id) {
  requirePermission("customers.manage");

  const txns = txnsFor(id);

  if (txns.length) {
    throw new Error(
      "Customer has entries and cannot be deleted"
    );
  }

  await repo.deleteCustomer(id);

  await reload();
}

// CUSTOMER SORTING

export function setSortPersisted(sort) {
  if (!CUSTOMER_SORTS.includes(sort)) {
    return;
  }

  state.sort = sort;

  state.customers = sortCustomers(
    state.customers,
    state.txns,
    sort
  );

  try {
    localStorage.setItem(SORT_KEY, sort);
  } catch {
    /* ignore */
  }
}

// PAYMENT REMINDERS

export function reminderMessage(
  customer,
  lang = "hi"
) {
  const balance = customer.balance;

  const amount =
    "₹" +
    Math.abs(balance).toLocaleString("en-IN");

  if (lang === "en") {
    if (balance > 0) {
      return `Hello ${customer.name}, ${amount} is pending in your account. Please pay when you can. — Bol Khata`;
    }

    if (balance < 0) {
      return `Hello ${customer.name}, you have ${amount} paid in advance. — Bol Khata`;
    }

    return `Hello ${customer.name}, your account is settled. Thank you. — Bol Khata`;
  }

  if (balance > 0) {
    return `नमस्ते ${customer.name} जी, आपका ${amount} उधार बाकी है। कृपया जमा कर दें। — बोल खाता`;
  }

  if (balance < 0) {
    return `नमस्ते ${customer.name} जी, आपका ${amount} एडवांस जमा है। — बोल खाता`;
  }

  return `नमस्ते ${customer.name} जी, आपका हिसाब बराबर है। धन्यवाद। — बोल खाता`;
}

// LANGUAGE PREFERENCE

export function setLangPersisted(lang) {
  state.lang = LANGS.includes(lang)
    ? lang
    : "hi";

  try {
    localStorage.setItem(
      LANG_KEY,
      state.lang
    );
  } catch {
    /* ignore */
  }
}
