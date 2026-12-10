
const DB_NAME = "bolkhata-auth";
const DB_VERSION = 1;

let dbPromise = null;

export function openAuthDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("Local authentication storage is unavailable."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains("users")) {
        const users = db.createObjectStore("users", {
          keyPath: "id"
        });

        users.createIndex("username", "username", {
          unique: true
        });
      }

      if (!db.objectStoreNames.contains("voiceProfiles")) {
        db.createObjectStore("voiceProfiles", {
          keyPath: "userId"
        });
      }

      if (!db.objectStoreNames.contains("audit")) {
        db.createObjectStore("audit", {
          keyPath: "id"
        });
      }
    };

    request.onsuccess = () => {
      const db = request.result;

      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };

      resolve(db);
    };

    request.onerror = () => {
      reject(
        request.error ||
        new Error("Unable to open authentication database.")
      );
    };
  }).catch(error => {
    dbPromise = null;
    throw error;
  });

  return dbPromise;
}

async function read(storeName, operation) {
  const db = await openAuthDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      storeName,
      "readonly"
    );

    const store = transaction.objectStore(storeName);
    const request = operation(store);

    request.onsuccess = () => resolve(request.result);

    request.onerror = () => {
      reject(
        request.error ||
        new Error("Database read failed.")
      );
    };

    transaction.onabort = () => {
      reject(
        transaction.error ||
        new Error("Read aborted.")
      );
    };
  });
}

async function write(storeName, operation) {
  const db = await openAuthDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      storeName,
      "readwrite"
    );

    const store = transaction.objectStore(storeName);
    const request = operation(store);

    transaction.oncomplete = () => {
      resolve(request.result);
    };

    transaction.onerror = () => {
      reject(
        transaction.error ||
        new Error("Database write failed.")
      );
    };

    transaction.onabort = () => {
      reject(
        transaction.error ||
        new Error("Write aborted.")
      );
    };
  });
}

// USER MANAGEMENT

export async function getUserByUsername(username) {
  const normalized = String(username || "")
    .trim()
    .toLowerCase();

  return read("users", store =>
    store.index("username").get(normalized)
  );
}

export async function getUserById(userId) {
  return read("users", store => store.get(userId));
}

export async function getAllUsers() {
  return read("users", store => store.getAll());
}

export async function countUsers() {
  return read("users", store => store.count());
}

export async function createFirstOwner(user) {
  if (
    !user?.id ||
    !user?.username ||
    !user?.credentials ||
    user.role !== "owner"
  ) {
    throw new Error("Invalid owner account.");
  }

  const db = await openAuthDB();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      "users",
      "readwrite"
    );

    const store = transaction.objectStore("users");
    const countRequest = store.count();

    let failure = null;

    countRequest.onsuccess = () => {
      if (countRequest.result !== 0) {
        failure = new Error(
          "An owner account already exists."
        );

        transaction.abort();
        return;
      }

      store.add(user);
    };

    transaction.oncomplete = () => {
      resolve(user);
    };

    transaction.onerror = () => {
      reject(
        failure ||
        transaction.error ||
        new Error("Owner registration failed.")
      );
    };

    transaction.onabort = () => {
      reject(
        failure ||
        transaction.error ||
        new Error("Owner registration aborted.")
      );
    };
  });
}

export async function updateUser(user) {
  if (!user?.id || !user?.username) {
    throw new Error("Invalid user record.");
  }

  await write("users", store => store.put(user));

  return user;
}

// VOICE PROFILE MANAGEMENT

export async function getVoiceProfile(userId) {
  return read("voiceProfiles", store =>
    store.get(userId)
  );
}

export async function saveVoiceProfile(profile) {
  if (!profile?.userId) {
    throw new Error("Invalid voice profile.");
  }

  await write("voiceProfiles", store =>
    store.put(profile)
  );

  return profile;
}

// AUTHENTICATION AUDIT EVENTS

export async function addAuditEvent(
  userId,
  action,
  details = {}
) {
  const event = {
    id: globalThis.crypto.randomUUID(),
    userId: userId || null,
    action,
    details,
    at: new Date().toISOString()
  };

  await write("audit", store => store.add(event));

  return event;
}

export async function getAuditEvents() {
  const events = await read(
    "audit",
    store => store.getAll()
  );

  return events.sort(
    (a, b) => b.at.localeCompare(a.at)
  );
}
