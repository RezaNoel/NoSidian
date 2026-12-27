// What the browser version needs from a cloud store (Google Drive or GitHub).
// Same rules as the app's sync engine (crates/nosidian-core/src/sync.rs).

export interface RemoteEntry {
  path: string;
  /** Changes whenever the content changes (Drive md5, git blob sha). */
  rev: string;
  /** Handle to fetch or replace it (Drive file id, git blob sha). */
  ref: string;
  size: number;
  modified: number;
  created: number;
}

export interface Put { path: string; bytes: Uint8Array; text: boolean; prev?: RemoteEntry }

export interface Remote {
  list(): Promise<{ files: Map<string, RemoteEntry>; folders: string[] }>;
  download(e: { ref: string; size?: number }): Promise<Uint8Array>;
  /** Send changes (one commit on GitHub). Returns the new entries of `puts`. */
  push(puts: Put[], dels: RemoteEntry[]): Promise<RemoteEntry[]>;
}

const SKIP_NAMES = ["node_modules", "Thumbs.db", "desktop.ini", "$RECYCLE.BIN"];
const LOCAL_ONLY_DOCS = ["vault.json", "workspace.json", "web-tabs.json"];

/** Paths that travel between devices (port of `is_synced_path`). */
export function isSyncedPath(rel: string): boolean {
  if (!rel || rel.startsWith("/") || rel.includes("\\") || rel.includes("\0")) return false;
  const parts = rel.split("/");
  if (parts.some((p) => !p || p === "." || p === "..")) return false;
  const name = parts[parts.length - 1];
  if (name.endsWith("~") || name.endsWith(".tmp") || name.endsWith(".part") || name.startsWith("~$")) return false;
  if (parts.some((p) => SKIP_NAMES.includes(p))) return false;
  if (parts[0] === ".nosidian") {
    if (parts.length === 2) return name.endsWith(".json") && !name.startsWith(".") && !LOCAL_ONLY_DOCS.includes(name);
    if (parts.length >= 3) return parts[1] === "assets" && !parts.slice(2).some((p) => p.startsWith("."));
    return false;
  }
  return !parts.some((p) => p.startsWith("."));
}

/** Git's id for file content: sha1("blob <size>\0" + bytes). */
export async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", all));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const mimeOf = (path: string): string => MIME[path.slice(path.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
const MIME: Record<string, string> = {
  md: "text/markdown", markdown: "text/markdown", json: "application/json", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
  m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm", txt: "text/plain", canvas: "application/json",
};
