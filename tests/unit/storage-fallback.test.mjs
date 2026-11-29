import test from "node:test";
import assert from "node:assert/strict";

// No IndexedDB, but a working localStorage: the repository must pick the
// localStorage snapshot backend. (node:test runs each file in its own
// process, so these globals do not leak into other test files.)
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const repo = await import("../../lib/db/repository.js");

test("falls back to localStorage when IndexedDB is unavailable, and persists", async () => {
  assert.equal(await repo.init(), "local");
  await repo.putCustomer({ id: "c1", name: "Sunil", createdAt: 1 });
  await repo.putTxn({ id: "t1", turnId: "u1", customerId: "c1", kind: "credit", amount: 300, items: [], at: 2 });

  const raw = JSON.parse(store.get("bol-khata:ledger"));
  assert.equal(raw.customers[0].name, "Sunil");
  assert.equal(raw.txns[0].amount, 300);

  const ledger = await repo.loadLedger();
  assert.equal(ledger.txns.length, 1);
});

test("a storage write that throws surfaces as an error (never a silent drop)", async () => {
  const original = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => {
    throw new DOMException("quota", "QuotaExceededError");
  };
  await assert.rejects(() => repo.putTxn({ id: "t2", customerId: "c1", kind: "credit", amount: 5, items: [], at: 3 }));
  globalThis.localStorage.setItem = original;
});
