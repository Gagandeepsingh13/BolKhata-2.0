
import test from "node:test";
import assert from "node:assert/strict";

import * as repo from "../../lib/db/repository.js";

import {
  startSession,
  endSession
} from "../../lib/auth/session.js";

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
  reminderMessage
} from "../../app/state.js";

import {
  makeCommand
} from "../../lib/intent/replies.js";

// TEST USERS

const TEST_OWNER = {
  id: "test-owner",
  username: "admin",
  fullName: "Test Owner",
  businessName: "Test Business",
  role: "owner",
  disabled: false
};

const TEST_OPERATOR = {
  id: "test-operator",
  username: "operator",
  fullName: "Test Operator",
  businessName: "Test Business",
  role: "operator",
  disabled: false
};

// TEST COMMANDS

const credit = (name, amount, items = []) =>
  makeCommand("add_credit", {
    customer_name: name,
    amount,
    items
  });

const payment = (name, amount) =>
  makeCommand("record_payment", {
    customer_name: name,
    amount
  });

let turn = 0;

const nextTurn = () => `turn-${++turn}`;

// AUTHENTICATED TEST SETUP

test.beforeEach(async () => {
  endSession();

  startSession(TEST_OWNER);

  await initState();

  await repo.clearAll();

  await initState();
});

test.afterEach(() => {
  endSession();
});

// TEST 1 - MEMORY STORAGE

test(
  "storage falls back to memory when IndexedDB and localStorage are absent",
  () => {
    assert.equal(state.storage, "memory");
  }
);

// TEST 2 - CREDIT AND PAYMENT

test(
  "credit, part payment, settlement and overpayment derive the balance",
  async () => {
    const first = await applyCommand(
      credit("Sunil", 800),
      nextTurn()
    );

    assert.equal(first.created, true);

    const id = first.customer.id;

    await applyCommand(
      payment("Sunil", 500),
      nextTurn(),
      { customerId: id }
    );

    assert.equal(
      state.customers[0].balance,
      300
    );

    await applyCommand(
      payment("Sunil", 300),
      nextTurn(),
      { customerId: id }
    );

    assert.equal(
      state.customers[0].balance,
      0
    );

    await applyCommand(
      payment("Sunil", 200),
      nextTurn(),
      { customerId: id }
    );

    assert.equal(
      state.customers[0].balance,
      -200,
      "overpayment becomes an advance"
    );
  }
);

// TEST 3 - TRANSACTION ITEMS

test(
  "line items are stored on the transaction",
  async () => {
    const result = await applyCommand(
      credit("Sunil", 180, ["chini"]),
      nextTurn()
    );

    assert.deepEqual(
      result.txn.items,
      ["chini"]
    );
  }
);

// TEST 4 - DUPLICATE TRANSACTION PROTECTION

test(
  "the same turn applied twice writes one transaction",
  async () => {
    const id = nextTurn();

    await applyCommand(
      credit("Sunil", 100),
      id
    );

    const again = await applyCommand(
      credit("Sunil", 100),
      id
    );

    assert.equal(again.duplicate, true);
    assert.equal(state.txns.length, 1);
  }
);

// TEST 5 - CUSTOMER IDENTITY

test(
  "customerId wins over the display name (two people called Ramesh)",
  async () => {
    const a = await createCustomer("Ramesh");

    const b = {
      ...(await repo.loadLedger())
    };

    assert.ok(b);

    await repo.putCustomer({
      id: "ramesh-2",
      name: "Ramesh",
      createdAt: Date.now()
    });

    await initState();

    await applyCommand(
      credit("Ramesh", 250),
      nextTurn(),
      { customerId: "ramesh-2" }
    );

    const second = state.customers.find(
      c => c.id === "ramesh-2"
    );

    const firstRamesh = state.customers.find(
      c => c.id === a.id
    );

    assert.equal(second.balance, 250);
    assert.equal(firstRamesh.balance, 0);
  }
);

// TEST 6 - UNDO

test(
  "undo removes the last entry, removes a customer it created, and is one step",
  async () => {
    await applyCommand(
      credit("Sunil", 100),
      nextTurn()
    );

    const sunilId = state.customers[0].id;

    await applyCommand(
      credit("Mohan", 50),
      nextTurn()
    );

    assert.equal(state.customers.length, 2);

    await undoLast();

    assert.equal(
      state.customers.length,
      1,
      "Mohan was created by the undone turn"
    );

    assert.equal(
      state.customers[0].id,
      sunilId
    );

    assert.equal(state.undo, null);

    assert.equal(
      await undoLast(),
      null,
      "a second undo is a no-op"
    );

    assert.equal(state.txns.length, 1);
  }
);

// TEST 7 - TOTAL PENDING

test(
  "total pending ignores advances",
  async () => {
    const s = await applyCommand(
      credit("Sunil", 500),
      nextTurn()
    );

    const m = await applyCommand(
      credit("Mohan", 100),
      nextTurn()
    );

    await applyCommand(
      payment("Mohan", 300),
      nextTurn(),
      { customerId: m.customer.id }
    );

    assert.ok(s.customer);

    assert.equal(totalPending(), 500);
  }
);

// TEST 8 - DAILY SUMMARY

test(
  "today's summary counts today's udhaar and jama",
  async () => {
    const s = await applyCommand(
      credit("Sunil", 500),
      nextTurn()
    );

    await applyCommand(
      payment("Sunil", 200),
      nextTurn(),
      { customerId: s.customer.id }
    );

    assert.deepEqual(
      summaryToday(),
      {
        udhaar: 500,
        jama: 200,
        net: 300
      }
    );

    assert.deepEqual(
      summaryToday(
        Date.now() + 2 * 86400000
      ),
      {
        udhaar: 0,
        jama: 0,
        net: 0
      }
    );
  }
);

// TEST 9 - CUSTOMER DETAILS

test(
  "notes and names change identity fields only, never history",
  async () => {
    const s = await applyCommand(
      credit("Sunil", 500),
      nextTurn()
    );

    await setNote(
      s.customer.id,
      "doodhwala"
    );

    await renameCustomer(
      s.customer.id,
      "Sunil Kumar"
    );

    const c = state.customers[0];

    assert.equal(c.note, "doodhwala");
    assert.equal(c.name, "Sunil Kumar");
    assert.equal(c.balance, 500);

    await assert.rejects(
      () => renameCustomer(c.id, "  ")
    );
  }
);

// TEST 10 - CUSTOMER DELETION

test(
  "a customer with entries cannot be deleted; an empty one can",
  async () => {
    const s = await applyCommand(
      credit("Sunil", 500),
      nextTurn()
    );

    await assert.rejects(
      () => deleteCustomer(s.customer.id)
    );

    const empty = await createCustomer(
      "Typo Naam"
    );

    await deleteCustomer(empty.id);

    assert.equal(
      state.customers.some(
        c => c.id === empty.id
      ),
      false
    );
  }
);

// TEST 11 - BACKUP AND RESTORE

test(
  "export/import round-trips and refuses bad files",
  async () => {
    await applyCommand(
      credit("Sunil", 500, ["chini"]),
      nextTurn()
    );

    const file = await repo.exportLedger();

    assert.equal(file.version, 1);

    await repo.clearAll();
    await initState();

    assert.equal(
      state.customers.length,
      0
    );

    const result = await repo.importLedger(
      JSON.stringify(file)
    );

    assert.equal(result.ok, true);

    await initState();

    assert.equal(
      state.customers[0].balance,
      500
    );

    assert.equal(
      state.undo,
      null,
      "import never restores an undo record"
    );

    assert.equal(
      (await repo.importLedger("{nope")).error,
      "invalid_json"
    );

    assert.equal(
      (
        await repo.importLedger({
          version: 99,
          customers: [],
          txns: []
        })
      ).error,
      "unknown_version"
    );

    assert.equal(
      (
        await repo.importLedger({
          version: 1,
          customers: [{}],
          txns: []
        })
      ).error,
      "invalid_shape"
    );
  }
);

// TEST 12 - HINDI AND ENGLISH REMINDERS

test(
  "reminder text follows the language and the net balance",
  () => {
    assert.match(
      reminderMessage(
        {
          name: "Sunil",
          balance: 1500
        },
        "en"
      ),
      /\u20B91,500 is pending/
    );

    const owes = {
      name: "Sunil",
      balance: 1500
    };

    const hindiPending =
      "\u20B91,500 " +
      "\u0909\u0927\u093E\u0930 " +
      "\u092C\u093E\u0915\u0940";

    const hindiAdvance =
      "\u090F\u0921\u0935\u093E\u0902\u0938";

    assert.ok(
      reminderMessage(owes)
        .includes(hindiPending)
    );

    assert.ok(
      reminderMessage(owes, "hi")
        .includes(hindiPending)
    );

    assert.ok(
      reminderMessage({
        name: "Sunil",
        balance: -50
      }).includes(hindiAdvance)
    );
  }
);

// TEST 13 - UNAUTHENTICATED ACCESS

test(
  "security: unauthenticated users cannot initialize or modify the ledger",
  async () => {
    endSession();

    await assert.rejects(
      () => initState(),
      /session|sign in/i
    );

    await assert.rejects(
      () => applyCommand(
        credit("Sunil", 500),
        nextTurn()
      ),
      /session|sign in/i
    );

    await assert.rejects(
      () => createCustomer("Unauthorized"),
      /session|sign in/i
    );

    assert.equal(state.txns.length, 0);
  }
);

// TEST 14 - TRANSACTION ATTRIBUTION

test(
  "security: transactions record the authenticated user",
  async () => {
    const result = await applyCommand(
      credit("Sunil", 500),
      nextTurn()
    );

    assert.equal(
      result.txn.createdBy,
      TEST_OWNER.id
    );

    assert.equal(
      result.txn.createdByUsername,
      TEST_OWNER.username
    );

    assert.equal(
      result.txn.createdByRole,
      "owner"
    );

    assert.ok(result.txn.authSessionId);

    const saved = await repo.loadLedger();

    assert.equal(
      saved.txns[0].createdBy,
      TEST_OWNER.id
    );
  }
);

// TEST 15 - OPERATOR PERMISSIONS

test(
  "security: operator can record transactions but cannot undo or manage backups",
  async () => {
    endSession();

    startSession(TEST_OPERATOR);

    await initState();

    const result = await applyCommand(
      credit("Ramesh", 500),
      nextTurn()
    );

    assert.equal(
      result.txn.createdBy,
      TEST_OPERATOR.id
    );

    assert.equal(
      result.txn.createdByRole,
      "operator"
    );

    await assert.rejects(
      () => undoLast(),
      /permission/i
    );

    await assert.rejects(
      () => repo.exportLedger(),
      /permission/i
    );

    await assert.rejects(
      () => repo.importLedger({
        version: 1,
        customers: [],
        txns: []
      }),
      /permission/i
    );

    assert.equal(state.txns.length, 1);

    assert.equal(
      state.customers[0].balance,
      500
    );
  }
);

// TEST 16 - INVALID TRANSACTIONS

test(
  "security: invalid transaction types and amounts are rejected",
  async () => {
    await assert.rejects(
      () => applyCommand(
        {
          intent: "unknown",
          customer_name: "Sunil",
          amount: 500
        },
        nextTurn()
      ),
      /invalid transaction type/i
    );

    for (const amount of [
      0,
      -500,
      1.5,
      1000001,
      NaN,
      Infinity
    ]) {
      await assert.rejects(
        () => applyCommand(
          {
            intent: "add_credit",
            customer_name: "Sunil",
            amount,
            items: []
          },
          nextTurn()
        ),
        /invalid transaction amount/i
      );
    }

    assert.equal(state.txns.length, 0);
    assert.equal(state.customers.length, 0);
  }
);
