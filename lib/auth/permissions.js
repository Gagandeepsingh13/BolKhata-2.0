
import { requireSession } from "./session.js";

const PERMISSIONS = Object.freeze({
  owner: Object.freeze([
    "ledger.read",
    "ledger.write",
    "ledger.undo",
    "customers.manage",
    "reports.read",
    "reports.export",
    "users.manage",
    "backup.export",
    "backup.restore",
    "voice.manage",
    "audit.read"
  ]),

  operator: Object.freeze([
    "ledger.read",
    "ledger.write",
    "customers.manage",
    "reports.read"
  ])
});

export function hasPermission(role, permission) {
  if (!Object.hasOwn(PERMISSIONS, role)) {
    return false;
  }

  return PERMISSIONS[role].includes(permission);
}

export function requirePermission(permission) {
  const session = requireSession();

  if (!hasPermission(session.role, permission)) {
    throw new Error(
      "You do not have permission to perform this action."
    );
  }

  return session;
}

export function getRolePermissions(role) {
  if (!Object.hasOwn(PERMISSIONS, role)) {
    return [];
  }

  return [...PERMISSIONS[role]];
}
