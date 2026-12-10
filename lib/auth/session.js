
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_SESSION_MS = 8 * 60 * 60 * 1000;

let activeSession = null;

const listeners = new Set();

function notifyListeners() {
  const snapshot = activeSession
    ? { ...activeSession }
    : null;

  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch (error) {
      console.warn("Session listener failed:", error);
    }
  }
}

export function startSession(user) {
  if (
    !user?.id ||
    !user?.username ||
    user.disabled ||
    !["owner", "operator"].includes(user.role)
  ) {
    throw new Error("Invalid or disabled user account.");
  }

  const now = Date.now();

  activeSession = {
    id: globalThis.crypto.randomUUID(),
    userId: user.id,
    username: user.username,
    fullName: user.fullName || "",
    businessName: user.businessName || "",
    role: user.role,
    createdAt: now,
    lastActivity: now
  };

  notifyListeners();

  return { ...activeSession };
}

export function endSession() {
  if (!activeSession) return;

  activeSession = null;

  notifyListeners();
}

export function getSession() {
  if (!activeSession) {
    return null;
  }

  const now = Date.now();

  const idleExpired =
    now - activeSession.lastActivity >= IDLE_TIMEOUT_MS;

  const sessionExpired =
    now - activeSession.createdAt >= MAX_SESSION_MS;

  if (idleExpired || sessionExpired) {
    endSession();
    return null;
  }

  return { ...activeSession };
}

export function touchSession() {
  const session = getSession();

  if (!session) {
    return null;
  }

  activeSession.lastActivity = Date.now();

  return { ...activeSession };
}

export function isAuthenticated() {
  return getSession() !== null;
}

export function requireSession() {
  const session = getSession();

  if (!session) {
    throw new Error(
      "Your session has expired. Please sign in again."
    );
  }

  return session;
}

export function onSessionChange(listener) {
  if (typeof listener !== "function") {
    throw new Error("Invalid session listener.");
  }

  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
