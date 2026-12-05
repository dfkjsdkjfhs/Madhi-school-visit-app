"use client";

/**
 * Keeps photo files on the device (IndexedDB) until the server confirms the
 * upload, so failed uploads survive a refresh or leaving the app and can be
 * retried before final submission.
 */
export type LocalPhoto = {
  id: string;
  visitId: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  createdAt: number;
};

const DB_NAME = "madi-visits";
const STORE = "pending-photos";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("visitId", "visitId");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const localPhotos = {
  available: () => typeof indexedDB !== "undefined",
  put: (p: LocalPhoto) => run("readwrite", (s) => s.put(p)).then(() => undefined),
  get: (id: string) => run<LocalPhoto | undefined>("readonly", (s) => s.get(id)),
  remove: (id: string) => run("readwrite", (s) => s.delete(id)).then(() => undefined),
  listForVisit: (visitId: string) => run<LocalPhoto[]>("readonly", (s) => s.index("visitId").getAll(visitId)),
};
