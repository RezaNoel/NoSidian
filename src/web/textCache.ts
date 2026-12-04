// Small IndexedDB cache of note text by Drive file id and checksum, so a
// reopened vault only downloads the notes that changed since last time.
const DB = "nosidian-web";
const STORE = "text";
const VAULTS = "vaults";

interface Entry { md5: string; text: string }

let db: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  db ??= new Promise((resolve) => {
    // Never hold up startup: no answer in 3 s means no local copy.
    setTimeout(() => resolve(null), 3000);
    try {
      const r = indexedDB.open(DB, 2);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
        if (!r.result.objectStoreNames.contains(VAULTS)) r.result.createObjectStore(VAULTS);
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return db;
}

export async function cacheGet(id: string, md5: string | undefined): Promise<string | null> {
  if (!md5) return null;
  const d = await open();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const r = d.transaction(STORE, "readonly").objectStore(STORE).get(id);
      r.onsuccess = () => { const e = r.result as Entry | undefined; resolve(e && e.md5 === md5 ? e.text : null); };
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function cachePut(id: string, md5: string | undefined, text: string): Promise<void> {
  if (!md5) return;
  const d = await open();
  if (!d) return;
  try { d.transaction(STORE, "readwrite").objectStore(STORE).put({ md5, text } satisfies Entry, id); } catch { /* full or private mode */ }
}

export async function cacheDelete(id: string): Promise<void> {
  const d = await open();
  if (!d) return;
  try { d.transaction(STORE, "readwrite").objectStore(STORE).delete(id); } catch { /* ignore */ }
}

/** Local copy of a whole vault (file list, note text, unsent edits). */
export async function vaultGet<T>(id: string): Promise<T | null> {
  const d = await open();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const r = d.transaction(VAULTS, "readonly").objectStore(VAULTS).get(id);
      r.onsuccess = () => resolve((r.result as T | undefined) ?? null);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

export async function vaultPut(id: string, value: unknown): Promise<void> {
  const d = await open();
  if (!d) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = d.transaction(VAULTS, "readwrite");
      tx.objectStore(VAULTS).put(value, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch { resolve(); }
  });
}
