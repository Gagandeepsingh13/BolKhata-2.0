import test from "node:test";
import assert from "node:assert/strict";

// In Node there is no IndexedDB or localStorage, so the repository selects
// its in-memory backend: the same code path a locked-down browser would use.
import * as repo from "../../lib/db/repository.js";
import {
  state,
  initState,
  applyCommand,
  undoLast,
  totalPending,
  summaryToday,
  createCustomer,
  setNote,
  renameCustomer,
  deleteCustomer,
  reminderMessage,
} from "../../app/state.js";
import { makeCommand } from "../../lib/intent/replies.js";

const credit = (name, amount, items = []) => makeCommand("add_credit", { customer_name: name, amount, items });
const payment = (name, amount) => makeCommand("record_payment", { customer_name: name, amount });

let turn = 0;
const nextTurn = () => `turn-${++turn}`;

test.beforeEach(async () => {
  await initState();
  await repo.clearAll();
  await initState();
});

test("storage falls back to memory when IndexedDB and localStorage are absent", () => {
  assert.equal(state.storage, "memory");
});

test("credit, part payment, settlement and overpayment derive the balance", async () => {
  const first = await applyCommand(credit("Sunil", 800), nextTurn());
  assert.equal(first.created, true);
  const id = first.customer.id;
  await applyCommand(payment("Sunil", 500), nextTurn(), { customerId: id });
  assert.equal(state.customers[0].balance, 300);
  await applyCommand(payment("Sunil", 300), nextTurn(), { customerId: id });
  assert.equal(state.customers[0].balance, 0);
  await applyCommand(payment("Sunil", 200), nextTurn(), { customerId: id });
  assert.equal(state.customers[0].balance, -200, "overpayment becomes an advance");
});

test("line items are stored on the transaction", async () => {
  const r = await applyCommand(credit("Sunil", 180, ["chini"]), nextTurn());
  assert.deepEqual(r.txn.items, ["chini"]);
});

test("the same turn applied twice writes one transaction", async () => {
  const id = nextTurn();
  await applyCommand(credit("Sunil", 100), id);
  const again = await applyCommand(credit("Sunil", 100), id);
  assert.equal(again.duplicate, true);
  assert.equal(state.txns.length, 1);
});

test("customerId wins over the display name (two people called Ramesh)", async () => {
  const a = await createCustomer("Ramesh");
  const b = { ...(await repo.loadLedger()) };
  assert.ok(b);
  // createCustomer dedupes by name, so add the second Ramesh directly.
  await repo.putCustomer({ id: "ramesh-2", name: "Ramesh", createdAt: Date.now() });
  await initState();
  await applyCommand(credit("Ramesh", 250), nextTurn(), { customerId: "ramesh-2" });
  const second = state.customers.find((c) => c.id === "ramesh-2");
  const firstRamesh = state.customers.find((c) => c.id === a.id);
  assert.equal(second.balance, 250);
  assert.equal(firstRamesh.balance, 0);
});

test("undo removes the last entry, removes a customer it created, and is one step", async () => {
  await applyCommand(credit("Sunil", 100), nextTurn());
  const sunilId = state.customers[0].id;
  await applyCommand(credit("Mohan", 50), nextTurn());
  assert.equal(state.customers.length, 2);

  await undoLast();
  assert.equal(state.customers.length, 1, "Mohan was created by the undone turn");
  assert.equal(state.customers[0].id, sunilId);
  assert.equal(state.undo, null);
  assert.equal(await undoLast(), null, "a second undo is a no-op");
  assert.equal(state.txns.length, 1);
});

test("total pending ignores advances", async () => {
  const s = await applyCommand(credit("Sunil", 500), nextTurn());
  const m = await applyCommand(credit("Mohan", 100), nextTurn());
  await applyCommand(payment("Mohan", 300), nextTurn(), { customerId: m.customer.id });
  assert.ok(s.customer);
  assert.equal(totalPending(), 500);
});

test("today's summary counts today's udhaar and jama", async () => {
  const s = await applyCommand(credit("Sunil", 500), nextTurn());
  await applyCommand(payment("Sunil", 200), nextTurn(), { customerId: s.customer.id });
  assert.deepEqual(summaryToday(), { udhaar: 500, jama: 200, net: 300 });
  assert.deepEqual(summaryToday(Date.now() + 2 * 86400000), { udhaar: 0, jama: 0, net: 0 });
});

test("notes and names change identity fields only, never history", async () => {
  const s = await applyCommand(credit("Sunil", 500), nextTurn());
  await setNote(s.customer.id, "doodhwala");
  await renameCustomer(s.customer.id, "Sunil Kumar");
  const c = state.customers[0];
  assert.equal(c.note, "doodhwala");
  assert.equal(c.name, "Sunil Kumar");
  assert.equal(c.balance, 500);
  await assert.rejects(() => renameCustomer(c.id, "  "));
});

test("a customer with entries cannot be deleted; an empty one can", async () => {
  const s = await applyCommand(credit("Sunil", 500), nextTurn());
  await assert.rejects(() => deleteCustomer(s.customer.id));
  const empty = await createCustomer("Typo Naam");
  await deleteCustomer(empty.id);
  assert.equal(state.customers.some((c) => c.id === empty.id), false);
});

test("export/import round-trips and refuses bad files", async () => {
  await applyCommand(credit("Sunil", 500, ["chini"]), nextTurn());
  const file = await repo.exportLedger();
  assert.equal(file.version, 1);
  await repo.clearAll();
  await initState();
  assert.equal(state.customers.length, 0);

  const result = await repo.importLedger(JSON.stringify(file));
  assert.equal(result.ok, true);
  await initState();
  assert.equal(state.customers[0].balance, 500);
  assert.equal(state.undo, null, "import never restores an undo record");

  assert.equal((await repo.importLedger("{nope")).error, "invalid_json");
  assert.equal((await repo.importLedger({ version: 99, customers: [], txns: [] })).error, "unknown_version");
  assert.equal((await repo.importLedger({ version: 1, customers: [{}], txns: [] })).error, "invalid_shape");
});

test("reminder text follows the language and the net balance", () => {
  assert.match(reminderMessage({ name: "Sunil", balance: 1500 }, "en"), /₹1,500 is pending/);
  const owes = { name: "Sunil", balance: 1500 };
  assert.match(reminderMessage(owes), /₹1,500 उधार बाकी/);
  assert.match(reminderMessage(owes, "hi"), /₹1,500 उधार बाकी/);
  assert.match(reminderMessage({ name: "Sunil", balance: -50 }), /एडवांस/);
});
