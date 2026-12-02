// Google Drive as a remote: the vault folder `NoSidian/<vault>`, every item
// below it carrying nsv=<vault folder id> (same as src-tauri/src/sync.rs).
import * as drive from "./drive";
import { mimeOf, type Put, type Remote, type RemoteEntry } from "./remote";

const stamp = (s?: string) => Date.parse(s ?? "") || Date.now();
const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** Turn the flat Drive listing into vault paths. */
export function layout(vaultId: string, items: drive.DriveItem[]) {
  const folderOf = new Map<string, { name: string; parent: string }>();
  for (const it of items) if (it.mimeType === drive.FOLDER_MIME) folderOf.set(it.id, { name: it.name, parent: it.parents?.[0] ?? "" });
  const memo = new Map<string, string | null>([[vaultId, ""]]);
  const pathOf = (id: string): string | null => {
    if (memo.has(id)) return memo.get(id)!;
    const parts: string[] = [];
    let at = id;
    for (let i = 0; i < 64; i++) {
      if (memo.has(at)) {
        const base = memo.get(at);
        const p = base === null || base === undefined ? null : [base, ...parts.reverse()].filter(Boolean).join("/");
        memo.set(id, p);
        return p;
      }
      const f = folderOf.get(at);
      if (!f) break;
      parts.push(f.name);
      at = f.parent;
    }
    memo.set(id, null);
    return null;
  };
  const folders = new Map<string, string>([["", vaultId]]);
  for (const id of folderOf.keys()) {
    const p = pathOf(id);
    if (p !== null && !folders.has(p)) folders.set(p, id);
  }
  const files = new Map<string, drive.DriveItem>();
  for (const it of items) {
    if (it.mimeType === drive.FOLDER_MIME || it.mimeType.startsWith("application/vnd.google-apps.")) continue;
    const dir = pathOf(it.parents?.[0] ?? "");
    if (dir === null) continue;
    const path = dir ? `${dir}/${it.name}` : it.name;
    // Two devices adding the same new file at once: keep the newest.
    const old = files.get(path);
    if (!old || stamp(old.modifiedTime) < stamp(it.modifiedTime)) files.set(path, it);
  }
  return { folders, files };
}

function entry(path: string, it: drive.DriveItem): RemoteEntry {
  return { path, rev: it.md5Checksum ?? it.modifiedTime ?? it.id, ref: it.id, size: Number(it.size ?? 0), modified: stamp(it.modifiedTime), created: stamp(it.createdTime) };
}

export function driveRemote(vaultId: string): Remote {
  let folders = new Map<string, string>([["", vaultId]]);
  const ensureFolder = async (dir: string): Promise<string> => {
    const known = folders.get(dir);
    if (known) return known;
    const parent = await ensureFolder(parentOf(dir));
    const f = await drive.createFolder(baseName(dir), parent, { nsv: vaultId });
    folders.set(dir, f.id);
    return f.id;
  };
  return {
    async list() {
      const l = layout(vaultId, await drive.listVaultItems(vaultId));
      folders = l.folders;
      const files = new Map<string, RemoteEntry>();
      for (const [p, it] of l.files) files.set(p, entry(p, it));
      return { files, folders: [...l.folders.keys()].filter(Boolean) };
    },
    download: (e) => drive.download(e.ref),
    async push(puts: Put[], dels: RemoteEntry[]) {
      for (const d of dels) await drive.trash(d.ref);
      const out: RemoteEntry[] = [];
      for (const p of puts) {
        const it = p.prev
          ? await drive.upload(p.prev.ref, {}, p.bytes, mimeOf(p.path))
          : await drive.upload(null, { name: baseName(p.path), parents: [await ensureFolder(parentOf(p.path))], appProperties: { nsv: vaultId } }, p.bytes, mimeOf(p.path));
        out.push(entry(p.path, it));
      }
      return out;
    },
  };
}
