"use client";

// File d'attente hors ligne des ventes, stockée dans IndexedDB et chiffrée avec
// une clé AES-GCM non exportable propre à cet appareil. Chaque vente garde son
// identifiant de requête : le serveur ignore les doublons lors de l'envoi.

export type QueuedSale = {
  id: string;
  createdAt: string;
  pharmacyId: string;
  label: string;
  params: {
    p_pharmacy_id: string;
    p_branch_id: string;
    p_client_request_id: string;
    p_items: unknown;
    p_payments: unknown;
    p_customer_id?: string;
    p_notes?: string;
  };
  error?: string;
};

type StoredRow = { id: string; pharmacyId: string; iv: ArrayBuffer; data: ArrayBuffer };

const DB_NAME = "pharmagest-offline";
const STORE = "sales";
const KEYS = "keys";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(KEYS)) db.createObjectStore(KEYS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getKey(db: IDBDatabase): Promise<CryptoKey> {
  const existing = await tx<CryptoKey | undefined>(db, KEYS, "readonly", (s) => s.get("sales") as IDBRequest<CryptoKey | undefined>);
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await tx(db, KEYS, "readwrite", (s) => s.put(key, "sales"));
  return key;
}

export async function enqueueSale(sale: QueuedSale): Promise<void> {
  const db = await openDb();
  const key = await getKey(db);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(sale)));
  const row: StoredRow = { id: sale.id, pharmacyId: sale.pharmacyId, iv: iv.buffer, data };
  await tx(db, STORE, "readwrite", (s) => s.put(row));
  window.dispatchEvent(new Event("pharmagest:queue"));
}

export async function listQueuedSales(pharmacyId: string): Promise<QueuedSale[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDb();
  const key = await getKey(db);
  const rows = await tx<StoredRow[]>(db, STORE, "readonly", (s) => s.getAll() as IDBRequest<StoredRow[]>);
  const result: QueuedSale[] = [];
  for (const row of rows.filter((r) => r.pharmacyId === pharmacyId)) {
    try {
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(row.iv) }, key, row.data);
      result.push(JSON.parse(new TextDecoder().decode(plain)) as QueuedSale);
    } catch {
      // Donnée illisible (clé perdue) : on l'ignore
    }
  }
  return result.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeQueuedSale(id: string): Promise<void> {
  const db = await openDb();
  await tx(db, STORE, "readwrite", (s) => s.delete(id));
  window.dispatchEvent(new Event("pharmagest:queue"));
}

export async function markQueuedSaleError(sale: QueuedSale, error: string): Promise<void> {
  await enqueueSale({ ...sale, error });
}
