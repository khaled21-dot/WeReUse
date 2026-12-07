/**
 * Keeps this device's unlocked chat keys between page loads, in IndexedDB. The keys are stored as
 * NON-extractable CryptoKey objects: the browser can use them, but nobody (not even this page) can read
 * the key material out of them. Logging out removes them. Without IndexedDB (private windows in some
 * browsers, tests) the keys only live in memory until the page is closed.
 */
const DB_NAME = 'wereuse-e2ee';
const STORE = 'keys';
const memory = new Map(); // `${userId}:${keyId}` -> { userId, keyId, privateKey }

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('userId', 'userId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const result = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveKey(userId, keyId, privateKey) {
  const row = { id: `${userId}:${keyId}`, userId, keyId, privateKey };
  memory.set(row.id, row);
  try {
    await withStore('readwrite', (store) => store.put(row));
  } catch {
    /* memory only */
  }
}

/** Map keyId -> CryptoKey of this user's unlocked keys on this device */
export async function loadKeys(userId) {
  const found = new Map();
  memory.forEach((row) => row.userId === userId && found.set(row.keyId, row.privateKey));
  try {
    const rows = await withStore('readonly', (store) => store.index('userId').getAll(userId));
    (rows || []).forEach((row) => {
      found.set(row.keyId, row.privateKey);
      memory.set(row.id, row);
    });
  } catch {
    /* memory only */
  }
  return found;
}

/** Forget every key on this device (logout), or only one user's. */
export async function clearKeys(userId = null) {
  [...memory.keys()].forEach((id) => (!userId || memory.get(id).userId === userId) && memory.delete(id));
  try {
    await withStore('readwrite', (store) => {
      if (!userId) return store.clear();
      const req = store.index('userId').openCursor(IDBKeyRange.only(userId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      return req;
    });
  } catch {
    /* memory only */
  }
}
