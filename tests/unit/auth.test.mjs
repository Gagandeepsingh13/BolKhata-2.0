
import test from "node:test";
import assert from "node:assert/strict";

import {
  validatePassword,
  hashPassword,
  verifyPassword
} from "../../lib/auth/password.js";

import {
  startSession,
  endSession,
  getSession,
  isAuthenticated,
  requireSession
} from "../../lib/auth/session.js";

import {
  hasPermission,
  requirePermission
} from "../../lib/auth/permissions.js";

// PASSWORD TESTS

test("auth: rejects short passwords", () => {
  assert.notEqual(validatePassword("123"), null);
  assert.notEqual(validatePassword(""), null);
  assert.notEqual(validatePassword(null), null);
});

test("auth: accepts valid password length", () => {
  assert.equal(validatePassword("DemoPass123"), null);
  assert.notEqual(
    validatePassword("a".repeat(129)),
    null
  );
});

test("auth: hashes and verifies passwords", async () => {
  const password = "DemoPass123";

  const record = await hashPassword(password);

  assert.equal(record.algorithm, "PBKDF2-SHA256");
  assert.equal(record.iterations, 600000);
  assert.equal(record.salt.length, 32);
  assert.equal(record.hash.length, 64);

  assert.notEqual(record.hash, password);

  assert.equal(
    await verifyPassword(password, record),
    true
  );

  assert.equal(
    await verifyPassword("WrongPass123", record),
    false
  );
});

test("auth: generates unique password salts", async () => {
  const first = await hashPassword("DemoPass123");
  const second = await hashPassword("DemoPass123");

  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, second.hash);
});

test("auth: rejects malformed password records", async () => {
  assert.equal(
    await verifyPassword("DemoPass123", null),
    false
  );

  assert.equal(
    await verifyPassword("DemoPass123", {
      algorithm: "invalid",
      iterations: 1,
      salt: "invalid",
      hash: "invalid"
    }),
    false
  );
});

// ROLE-BASED PERMISSION TESTS

test("auth: owner has administrative permissions", () => {
  assert.equal(
    hasPermission("owner", "users.manage"),
    true
  );

  assert.equal(
    hasPermission("owner", "backup.restore"),
    true
  );

  assert.equal(
    hasPermission("owner", "ledger.write"),
    true
  );

  assert.equal(
    hasPermission("owner", "reports.export"),
    true
  );
});

test("auth: operator cannot access owner-only actions", () => {
  assert.equal(
    hasPermission("operator", "ledger.write"),
    true
  );

  assert.equal(
    hasPermission("operator", "users.manage"),
    false
  );

  assert.equal(
    hasPermission("operator", "backup.restore"),
    false
  );

  assert.equal(
    hasPermission("operator", "ledger.undo"),
    false
  );
});

test("auth: unknown roles and permissions are denied", () => {
  assert.equal(
    hasPermission("guest", "ledger.write"),
    false
  );

  assert.equal(
    hasPermission("owner", "unknown.permission"),
    false
  );

  assert.equal(
    hasPermission("toString", "ledger.write"),
    false
  );
});

// SESSION TESTS

test("auth: session creation and logout", () => {
  endSession();

  assert.equal(isAuthenticated(), false);
  assert.throws(() => requireSession());

  try {
    startSession({
      id: "test-owner",
      username: "admin",
      fullName: "Demo Owner",
      businessName: "Demo Store",
      role: "owner",
      disabled: false
    });

    assert.equal(isAuthenticated(), true);
    assert.equal(getSession().userId, "test-owner");
    assert.equal(getSession().role, "owner");

    assert.equal(
      requirePermission("users.manage").role,
      "owner"
    );

    endSession();

    assert.equal(isAuthenticated(), false);
    assert.equal(getSession(), null);
    assert.throws(() => requireSession());

  } finally {
    endSession();
  }
});
