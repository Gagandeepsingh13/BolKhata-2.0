
/**
 * BolKhata 2.0 - Ledger persistence.
 * IndexedDB primary storage with localStorage
 * and memory fallback.
 */

import {
  requirePermission
} from "../auth/permissions.js";

const DB_NAME = "bol-khata";
const DB_VERSION = 1;
const LOCAL_KEY = "bol-khata:ledger";
const STORES = ["customers", "txns", "meta"];

const EMPTY = () => ({
  customers: [],
  txns: [],
  meta: []
});

let backend = null;

function idbAvailable() {
  try {
    return typeof indexedDB !== "undefined" &&
      indexedDB !== null;
  } catch {
    return false;
  }
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionComplete(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();

    tx.onerror = () => reject(
      tx.error || new Error("Transaction failed")
    );

    tx.onabort = () => reject(
      tx.error || new Error("Transaction aborted")
    );
  });
}

class IdbBackend {
  constructor(db) {
    this.db = db;
    this.kind = "idb";
  }

  static async open() {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(
        DB_NAME,
        DB_VERSION
      );

      request.onupgradeneeded = () => {
        const database = request.result;

        if (!database.objectStoreNames.contains("customers")) {
          database.createObjectStore("customers", {
            keyPath: "id"
          });
        }

        if (!database.objectStoreNames.contains("txns")) {
          const store = database.createObjectStore(
            "txns",
            { keyPath: "id" }
          );

          store.createIndex("customerId", "customerId");
          store.createIndex("at", "at");
        }

        if (!database.objectStoreNames.contains("meta")) {
          database.createObjectStore("meta", {
            keyPath: "key"
          });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);

      request.onblocked = () => reject(
        new Error("IndexedDB blocked")
      );
    });

    return new IdbBackend(db);
  }

  async getAll(store) {
    const tx = this.db.transaction(
      store,
      "readonly"
    );

    return requestToPromise(
      tx.objectStore(store).getAll()
    );
  }

  async put(store, value) {
    const tx = this.db.transaction(
      store,
      "readwrite"
    );

    tx.objectStore(store).put(value);

    await transactionComplete(tx);
  }

  async del(store, key) {
    const tx = this.db.transaction(
      store,
      "readwrite"
    );

    tx.objectStore(store).delete(key);

    await transactionComplete(tx);
  }

  async load() {
    const [customers, txns, meta] =
      await Promise.all(
        STORES.map(store => this.getAll(store))
      );

    return {
      customers,
      txns,
      meta
    };
  }

  async replaceAll(snapshot) {
    const tx = this.db.transaction(
      STORES,
      "readwrite"
    );

    for (const store of STORES) {
      tx.objectStore(store).clear();

      for (const item of snapshot[store] || []) {
        tx.objectStore(store).put(item);
      }
    }

    await transactionComplete(tx);
  }
}

class SnapshotBackend {
  constructor(read, write, kind) {
    this.read = read;
    this.write = write;
    this.kind = kind;
  }

  async load() {
    return this.read();
  }

  async put(store, value) {
    const snapshot = this.read();

    const key = store === "meta"
      ? "key"
      : "id";

    const list = snapshot[store] ||
      (snapshot[store] = []);

    const index = list.findIndex(
      item => item[key] === value[key]
    );

    if (index >= 0) {
      list[index] = value;
    } else {
      list.push(value);
    }

    this.write(snapshot);
  }

  async del(store, key) {
    const snapshot = this.read();

    const field = store === "meta"
      ? "key"
      : "id";

    snapshot[store] = (
      snapshot[store] || []
    ).filter(item => item[field] !== key);

    this.write(snapshot);
  }

  async replaceAll(snapshot) {
    this.write({
      customers: snapshot.customers || [],
      txns: snapshot.txns || [],
      meta: snapshot.meta || []
    });
  }
}

function makeLocalBackend() {
  const read = () => {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);

      if (!raw) {
        return EMPTY();
      }

      const parsed = JSON.parse(raw);

      return {
        customers: Array.isArray(parsed.customers)
          ? parsed.customers
          : [],

        txns: Array.isArray(parsed.txns)
          ? parsed.txns
          : [],

        meta: Array.isArray(parsed.meta)
          ? parsed.meta
          : []
      };

    } catch {
      return EMPTY();
    }
  };

  const write = snapshot => {
    localStorage.setItem(
      LOCAL_KEY,
      JSON.stringify(snapshot)
    );
  };

  return new SnapshotBackend(
    read,
    write,
    "local"
  );
}

function makeMemoryBackend() {
  let snapshot = EMPTY();

  return new SnapshotBackend(
    () => JSON.parse(JSON.stringify(snapshot)),

    next => {
      snapshot = JSON.parse(JSON.stringify(next));
    },

    "memory"
  );
}

// INITIALIZE STORAGE

export async function init() {
  if (backend) {
    return backend.kind;
  }

  if (idbAvailable()) {
    try {
      backend = await IdbBackend.open();

      return backend.kind;

    } catch (error) {
      console.warn(
        "IndexedDB unavailable, falling back to localStorage",
        error
      );
    }
  }

  try {
    const local = makeLocalBackend();

    localStorage.setItem(
      `${LOCAL_KEY}:probe`,
      "1"
    );

    localStorage.removeItem(
      `${LOCAL_KEY}:probe`
    );

    backend = local;

  } catch {
    backend = makeMemoryBackend();
  }

  return backend.kind;
}

export function storageKind() {
  return backend?.kind ?? "none";
}

// LOAD LEDGER

export async function loadLedger() {
  const snapshot = await backend.load();

  const meta = {};

  for (const entry of snapshot.meta || []) {
    if (entry && typeof entry.key === "string") {
      meta[entry.key] = entry.value;
    }
  }

  return {
    customers: snapshot.customers || [],
    txns: snapshot.txns || [],
    meta
  };
}

// CUSTOMER OPERATIONS

export async function putCustomer(customer) {
  await backend.put("customers", customer);
}

export async function deleteCustomer(id) {
  await backend.del("customers", id);
}

// TRANSACTION OPERATIONS

export async function putTxn(txn) {
  await backend.put("txns", txn);
}

export async function deleteTxn(id) {
  await backend.del("txns", id);
}

// METADATA OPERATIONS

export async function putMeta(key, value) {
  await backend.put("meta", {
    key,
    value
  });
}

export async function clearAll() {
  await backend.replaceAll(EMPTY());
}

// OWNER-ONLY BACKUP EXPORT

export async function exportLedger() {
  requirePermission("backup.export");

  const snapshot = await backend.load();

  requirePermission("backup.export");

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    customers: snapshot.customers || [],
    txns: snapshot.txns || [],
    meta: snapshot.meta || []
  };
}

// OWNER-ONLY BACKUP RESTORE

export async function importLedger(input) {
  requirePermission("backup.restore");

  let data = input;

  if (typeof input === "string") {
    try {
      data = JSON.parse(input);

    } catch {
      return {
        ok: false,
        error: "invalid_json"
      };
    }
  }

  if (!data || typeof data !== "object") {
    return {
      ok: false,
      error: "invalid_shape"
    };
  }

  if (data.version !== 1) {
    return {
      ok: false,
      error: "unknown_version"
    };
  }

  if (
    !Array.isArray(data.customers) ||
    !Array.isArray(data.txns)
  ) {
    return {
      ok: false,
      error: "invalid_shape"
    };
  }

  if (
    data.customers.some(customer =>
      !customer ||
      typeof customer.id !== "string" ||
      typeof customer.name !== "string"
    )
  ) {
    return {
      ok: false,
      error: "invalid_shape"
    };
  }

  if (
    data.txns.some(txn =>
      !txn ||
      typeof txn.id !== "string" ||
      typeof txn.customerId !== "string"
    )
  ) {
    return {
      ok: false,
      error: "invalid_shape"
    };
  }

  const meta = Array.isArray(data.meta)
    ? data.meta
    : [];

  requirePermission("backup.restore");

  await backend.replaceAll({
    customers: data.customers,
    txns: data.txns,

    meta: meta.filter(
      entry => entry && entry.key !== "undo"
    )
  });

  return {
    ok: true,

    counts: {
      customers: data.customers.length,
      txns: data.txns.length
    }
  };
}
