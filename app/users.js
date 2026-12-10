
import {
  openAuthDB,
  getAllUsers,
  getUserById,
  getUserByUsername,
  getVoiceProfile,
  addAuditEvent
} from "../lib/auth/repository.js";

import {
  hashPassword,
  validatePassword
} from "../lib/auth/password.js";

import {
  requirePermission
} from "../lib/auth/permissions.js";

function verifyOwner(actor) {
  const session = requirePermission("users.manage");

  if (session.id !== actor.id) {
    throw new Error("Session changed. Sign in again.");
  }

  return session;
}

async function audit(actor, action, details) {
  try {
    await addAuditEvent(
      actor.userId,
      action,
      details
    );
  } catch (error) {
    console.warn("User management audit failed", error);
  }
}

export async function listUsers() {
  const actor = requirePermission("users.manage");

  const users = await getAllUsers();

  const result = await Promise.all(
    users.map(async user => {
      const profile = await getVoiceProfile(user.id);

      return {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        businessName: user.businessName,
        role: user.role,
        disabled: Boolean(user.disabled),
        createdAt: user.createdAt,
        voiceEnrolled: profile?.status === "enrolled"
      };
    })
  );

  verifyOwner(actor);

  return result.sort((a, b) => {
    if (a.role !== b.role) {
      return a.role === "owner" ? -1 : 1;
    }

    return a.fullName.localeCompare(b.fullName);
  });
}

export async function createOperator({
  fullName,
  username,
  password,
  confirmPassword
}) {
  const actor = requirePermission("users.manage");

  fullName = String(fullName || "").trim();

  username = String(username || "")
    .trim()
    .toLowerCase();

  if (!fullName || fullName.length > 100) {
    throw new Error("Enter a valid full name.");
  }

  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    throw new Error(
      "Username must contain 3-32 valid characters."
    );
  }

  const passwordError = validatePassword(password);

  if (passwordError) {
    throw new Error(passwordError);
  }

  if (password !== confirmPassword) {
    throw new Error("Passwords do not match.");
  }

  if (await getUserByUsername(username)) {
    throw new Error("Username already exists.");
  }

  const owner = await getUserById(actor.userId);

  if (!owner || owner.disabled || owner.role !== "owner") {
    throw new Error("Owner account is unavailable.");
  }

  const credentials = await hashPassword(password);

  const user = {
    id: crypto.randomUUID(),
    fullName,
    username,
    businessName: owner.businessName,
    credentials,
    role: "operator",
    disabled: false,
    createdBy: actor.userId,
    createdAt: new Date().toISOString()
  };

  const db = await openAuthDB();

  verifyOwner(actor);

  await new Promise((resolve, reject) => {
    const tx = db.transaction("users", "readwrite");

    tx.oncomplete = () => resolve();

    tx.onabort = () => reject(
      tx.error?.name === "ConstraintError"
        ? new Error("Username already exists.")
        : tx.error || new Error("Account creation failed.")
    );

    tx.objectStore("users").add(user);
  });

  await audit(actor, "operator_created", {
    targetUserId: user.id,
    username: user.username
  });

  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    role: user.role,
    disabled: false
  };
}

export async function setOperatorDisabled(
  userId,
  disabled
) {
  const actor = requirePermission("users.manage");

  if (typeof disabled !== "boolean") {
    throw new Error("Invalid account status.");
  }

  if (userId === actor.userId) {
    throw new Error("You cannot disable your own account.");
  }

  const db = await openAuthDB();

  verifyOwner(actor);

  await new Promise((resolve, reject) => {
    const tx = db.transaction("users", "readwrite");

    const store = tx.objectStore("users");

    const request = store.get(userId);

    let failure;

    request.onsuccess = () => {
      const user = request.result;

      if (!user || user.role !== "operator") {
        failure = new Error(
          "Only operator accounts can be modified."
        );

        tx.abort();
        return;
      }

      try {
        verifyOwner(actor);

        store.put({
          ...user,
          disabled,
          updatedAt: new Date().toISOString()
        });

      } catch (error) {
        failure = error;
        tx.abort();
      }
    };

    tx.oncomplete = () => resolve();

    tx.onabort = () => reject(
      failure ||
      tx.error ||
      new Error("Unable to update account.")
    );
  });

  await audit(
    actor,
    disabled ? "operator_disabled" : "operator_enabled",
    { targetUserId: userId }
  );

  return { ok: true };
}
