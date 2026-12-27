// End-to-end encrypted vaults in the browser version: the same format as
// crates/nosidian-core/src/sealed.rs, around a Drive or GitHub remote.
import type { Remote, RemoteEntry } from "./remote";

export const SEALED_DIR = ".sealed";
export const KEY_FILE = ".sealed/key.json";
const NAME_PART = 200;
const OVERHEAD = 32;
const enc = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

const unb64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64 = (b: Uint8Array): string => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));
const toUrl = (s: string) => s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromUrl = (s: string) => s.replace(/-/g, "+").replace(/_/g, "/");
const join = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

async function hmac(key: Uint8Array, text: Uint8Array): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", new Uint8Array(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, new Uint8Array(text)));
}
const aes = (key: Bytes) => crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt", "decrypt"]);

export interface VaultKey { text: string; data: CryptoKey; name: CryptoKey; nameIv: Bytes }

export async function keyFromText(text: string): Promise<VaultKey> {
  const master = unb64(text);
  return { text, data: await aes(await hmac(master, enc.encode("data"))), name: await aes(await hmac(master, enc.encode("name"))), nameIv: await hmac(master, enc.encode("name-iv")) };
}

/** Open `key.json` with the password; null when it is the wrong one. */
export async function unlockKey(file: string, password: string): Promise<VaultKey | null> {
  const f = JSON.parse(file) as { v: number; iterations: number; salt: string; key: string };
  if (f.v !== 1 || f.iterations < 1_000 || f.iterations > 10_000_000) throw { code: "sync-failed", detail: "key file" };
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const kek = await aes(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(f.salt), iterations: f.iterations }, base, 256)));
  const key = unb64(f.key);
  try {
    const master = await crypto.subtle.decrypt({ name: "AES-GCM", iv: key.slice(0, 12), additionalData: enc.encode("nosidian-key-v1") }, kek, key.slice(12));
    return await keyFromText(b64(new Uint8Array(master)));
  } catch { return null; }
}

export async function sealPath(k: VaultKey, path: string): Promise<string> {
  const p = enc.encode(path), iv = (await hmac(k.nameIv, p)).slice(0, 12);
  const text = toUrl(b64(join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k.name, p)))));
  return [SEALED_DIR, ...(text.match(new RegExp(`.{1,${NAME_PART}}`, "g")) ?? [])].join("/");
}
export async function openPath(k: VaultKey, sealed: string): Promise<string | null> {
  try {
    const raw = unb64(fromUrl(sealed.slice(SEALED_DIR.length + 1).replace(/\//g, "")));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, k.name, raw.slice(12)));
  } catch { return null; }
}
export async function sealBytes(k: VaultKey, path: string, bytes: Uint8Array): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return join(enc.encode("NSD1"), iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(path) }, k.data, new Uint8Array(bytes))));
}
export async function openBytes(k: VaultKey, path: string, sealed: Uint8Array): Promise<Bytes> {
  const b = new Uint8Array(sealed);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(4, 16), additionalData: enc.encode(path) }, k.data, b.slice(16)));
}

const KEYS = "nosidian.web.sealed";
const saved = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEYS) ?? "{}") as Record<string, string>; } catch { return {}; } };

let ask: (wrong: boolean) => Promise<string | null> = () => Promise.resolve(null);
/** How to ask the person for a vault's password. */
export function onVaultPassword(fn: typeof ask): void { ask = fn; }

/** `inner`, opened with the vault's password when it is an encrypted one. `id` names it on this device. */
export function sealedRemote(inner: Remote, id: string): Remote {
  let key: VaultKey | null = null;
  /** Vault path by cloud handle: contents are tied to their path. */
  const pathOf = new Map<string, string>();
  const seen = (e: RemoteEntry, path: string): RemoteEntry => { pathOf.set(e.ref, path); return { ...e, path, size: Math.max(0, e.size - OVERHEAD) }; };

  const unlock = async (file: RemoteEntry): Promise<VaultKey> => {
    const known = saved()[id];
    if (known) return keyFromText(known);
    const text = new TextDecoder().decode(await inner.download(file));
    for (let wrong = false; ; wrong = true) {
      const password = await ask(wrong);
      if (password === null) throw { code: "sync-sealed", detail: "" };
      const k = await unlockKey(text, password);
      if (!k) continue;
      try { localStorage.setItem(KEYS, JSON.stringify({ ...saved(), [id]: k.text })); } catch { /* asked again next time */ }
      return k;
    }
  };
  return {
    async list() {
      const l = await inner.list();
      const file = l.files.get(KEY_FILE);
      if (!file) { key = null; return l; }
      const k = key ??= await unlock(file);
      const files = new Map<string, RemoteEntry>();
      const folders = new Set<string>();
      await Promise.all([...l.files].filter(([p]) => p.startsWith(`${SEALED_DIR}/`) && p !== KEY_FILE).map(async ([p, e]) => {
        const path = await openPath(k, p);
        if (path === null) return;
        files.set(path, seen(e, path));
        for (let d = path; d.includes("/");) { d = d.slice(0, d.lastIndexOf("/")); folders.add(d); }
      }));
      return { files, folders: [...folders] };
    },
    async download(e) {
      const bytes = await inner.download(e);
      if (!key && !saved()[id]) return bytes;
      const path = pathOf.get(e.ref);
      if (!path) {
        // Opened from the copy in this browser, before the first listing.
        if (new TextDecoder().decode(bytes.slice(0, 4)) !== "NSD1") return bytes;
        await this.list();
        const now = pathOf.get(e.ref);
        if (!now || !key) throw { code: "sync-failed", detail: "encrypted file" };
        return openBytes(key, now, bytes);
      }
      return key ? openBytes(key, path, bytes) : bytes;
    },
    async push(puts, dels) {
      const k = key;
      if (!k) return inner.push(puts, dels);
      const outer = async (e: RemoteEntry) => ({ ...e, path: await sealPath(k, e.path) });
      const out = await inner.push(
        await Promise.all(puts.map(async (p) => ({ path: await sealPath(k, p.path), bytes: await sealBytes(k, p.path, p.bytes), text: false, prev: p.prev && (await outer(p.prev)) }))),
        await Promise.all(dels.map(outer)),
      );
      return out.map((e, i) => seen(e, puts[i].path));
    },
  };
}
