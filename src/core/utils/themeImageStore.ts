// Your own background picture for a theme, kept on this device in IndexedDB
// (it can be several megabytes, too big for the settings file). One picture
// per theme id; choosing another replaces it.

const DB_NAME = 'nosidian_theme_images_v1';
const STORE = 'images';
const memory = new Map<string, Blob>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the picture store'));
  });
}

export async function saveThemeImage(theme: string, blob: Blob): Promise<void> {
  memory.set(theme, blob);
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, theme);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* kept in memory for this run */ }
}

export async function loadThemeImage(theme: string): Promise<Blob | null> {
  if (memory.has(theme)) return memory.get(theme)!;
  try {
    const db = await open();
    return await new Promise<Blob | null>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(theme);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch { return null; }
}
