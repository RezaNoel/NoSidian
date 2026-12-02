// Small IndexedDB cache of note text by Drive file id and checksum, so a
// reopened vault only downloads the notes that changed since last time.
const DB = "nosidian-web";
const STORE = "text";

interface Entry { md5: string; text: string }

let db: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  db ??= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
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
