
import {
  hashPassword,
  verifyPassword,
  validatePassword
} from "../lib/auth/password.js";

import {
  countUsers,
  createFirstOwner,
  getUserByUsername,
  getUserById,
  getVoiceProfile,
  addAuditEvent
} from "../lib/auth/repository.js";

import {
  startSession,
  endSession,
  getSession
} from "../lib/auth/session.js";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 60 * 1000;

let failedAttempts = 0;
let lockedUntil = 0;
let authenticating = false;

function normalizeUsername(username) {
  return String(username || "")
    .trim()
    .toLowerCase();
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    businessName: user.businessName,
    role: user.role,
    disabled: user.disabled,
    createdAt: user.createdAt
  };
}

async function audit(userId, action, details = {}) {
  try {
    await addAuditEvent(userId, action, details);
  } catch (error) {
    console.warn("Authentication audit failed:", error);
  }
}

function resetFailedAttempts() {
  failedAttempts = 0;
  lockedUntil = 0;
}

function checkLoginLock() {
  if (lockedUntil > Date.now()) {
    const remaining = Math.ceil(
      (lockedUntil - Date.now()) / 1000
    );

    throw new Error(
      `Too many failed attempts. Try again in ${remaining} seconds.`
    );
  }

  if (lockedUntil !== 0) {
    resetFailedAttempts();
  }
}

function registerFailedAttempt() {
  failedAttempts++;

  if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
    lockedUntil = Date.now() + LOCK_DURATION_MS;
  }
}

// INITIALIZE AUTHENTICATION

export async function initAuth() {
  return {
    hasUsers: (await countUsers()) > 0,
    session: getSession()
  };
}

// FIRST-TIME OWNER REGISTRATION

export async function registerOwner({
  fullName,
  businessName,
  username,
  password,
  confirmPassword
}) {
  if (authenticating) {
    throw new Error(
      "Authentication is already in progress."
    );
  }

  authenticating = true;

  try {
    fullName = String(fullName || "").trim();
    businessName = String(businessName || "").trim();
    username = normalizeUsername(username);

    if (!fullName || fullName.length > 100) {
      throw new Error(
        "Enter a valid full name."
      );
    }

    if (!businessName || businessName.length > 100) {
      throw new Error(
        "Enter a valid business name."
      );
    }

    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      throw new Error(
        "Username must contain 3–32 letters, numbers, dots, underscores or hyphens."
      );
    }

    const passwordError = validatePassword(password);

    if (passwordError) {
      throw new Error(passwordError);
    }

    if (password !== confirmPassword) {
      throw new Error("Passwords do not match.");
    }

    if ((await countUsers()) > 0) {
      throw new Error(
        "An owner account already exists."
      );
    }

    const credentials = await hashPassword(password);

    const user = {
      id: globalThis.crypto.randomUUID(),
      username,
      fullName,
      businessName,
      credentials,
      role: "owner",
      disabled: false,
      createdAt: new Date().toISOString()
    };

    await createFirstOwner(user);

    startSession(user);

    resetFailedAttempts();

    await audit(user.id, "owner_registered", {
      role: user.role
    });

    return {
      user: publicUser(user),
      requiresEnrollment: true
    };

  } finally {
    authenticating = false;
  }
}

// USER LOGIN

export async function login(username, password) {
  if (authenticating) {
    throw new Error(
      "Authentication is already in progress."
    );
  }

  checkLoginLock();

  authenticating = true;

  try {
    username = normalizeUsername(username);

    const user = await getUserByUsername(username);

    const valid =
      user &&
      !user.disabled &&
      await verifyPassword(
        password,
        user.credentials
      );

    if (!valid) {
      registerFailedAttempt();

      await audit(
        user?.id || null,
        "login_failed"
      );

      if (lockedUntil > Date.now()) {
        throw new Error(
          "Too many failed attempts. Try again after 60 seconds."
        );
      }

      throw new Error(
        "Invalid username or password."
      );
    }

    const voiceProfile = await getVoiceProfile(
      user.id
    );

    startSession(user);

    resetFailedAttempts();

    await audit(user.id, "login_success", {
      role: user.role
    });

    return {
      user: publicUser(user),
      requiresEnrollment:
        voiceProfile?.status !== "enrolled"
    };

  } finally {
    authenticating = false;
  }
}

// USER LOGOUT

export async function logout() {
  const session = getSession();

  endSession();

  if (session) {
    await audit(session.userId, "logout");
  }
}

// CURRENT AUTHENTICATED USER

export async function currentUser() {
  const session = getSession();

  if (!session) {
    return null;
  }

  const user = await getUserById(session.userId);

  if (!user || user.disabled) {
    endSession();
    return null;
  }

  const latestSession = getSession();

  if (latestSession?.id !== session.id) {
    return null;
  }

  return publicUser(user);
}
