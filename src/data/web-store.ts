/**
 * Where the web app keeps its database file between visits: one record in this site's IndexedDB (on the
 * phone, like the rest of the app's data). Used only by src/data/db.web.ts.
 */
const IDB_NAME = 'paisa-book';
const STORE = 'files';
const KEY = 'paisa-book.db';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

let handle: Promise<IDBDatabase> | null = null;
function idb(): Promise<IDBDatabase> {
  if (!handle) {
    handle = openIdb();
    handle.catch(() => {
      handle = null;
    });
  }
  return handle;
}

/** The saved database file, or null on first run. */
export async function loadDbFile(): Promise<Uint8Array | null> {
  const store = (await idb()).transaction(STORE, 'readonly').objectStore(STORE);
  return new Promise((resolve, reject) => {
    const req = store.get(KEY);
    req.onsuccess = () => {
      const v: unknown = req.result;
      resolve(v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null);
    };
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
  });
}

/** Saves the database file; resolves once IndexedDB has committed it. */
export async function saveDbFile(bytes: Uint8Array): Promise<void> {
  const tx = (await idb()).transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(bytes, KEY);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
  });
}

/** Asks the browser not to clear this site's storage under pressure. Best effort; never throws. */
export async function askPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not supported or refused: the data still lives in IndexedDB.
  }
}
