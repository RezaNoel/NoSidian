// Google Drive REST calls for the browser version. Same layout as the
// desktop/phone sync (src-tauri/src/sync.rs): a `NoSidian` folder in My Drive
// (app property nosidian=root), one folder per vault inside it
// (nosidian=vault, device=<name>) and every item below a vault carrying
// nsv=<vault folder id>. With the drive.file scope only these are visible.
import { dropToken, getToken } from "./google";

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
const FIELDS = "id,name,mimeType,parents,md5Checksum,modifiedTime,createdTime,size";

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  md5Checksum?: string;
  modifiedTime?: string;
  createdTime?: string;
  size?: string;
  appProperties?: Record<string, string>;
}

export interface DriveVaultInfo { id: string; name: string; device: string; created: number }

type Err = { code: string; detail: string };

async function call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const t = await getToken(false);
  let r: Response;
  try {
    r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${t}` } });
  } catch {
    throw { code: "google-offline", detail: "" } satisfies Err;
  }
  if (r.status === 401 && retry) {
    dropToken();
    return call(url, init, false);
  }
  if ((r.status === 429 || r.status >= 500) && retry) {
    await new Promise((res) => setTimeout(res, 1500));
    return call(url, init, false);
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    if (r.status === 401) throw { code: "google-signed-out", detail: "" } satisfies Err;
    if (r.status === 404) throw { code: "not-found", detail: url } satisfies Err;
    if (/storageQuotaExceeded/.test(body)) throw { code: "sync-quota", detail: "" } satisfies Err;
    throw { code: "io", detail: `${r.status} ${body.slice(0, 200)}` } satisfies Err;
  }
  return r;
}

const json = async <T>(url: string, init?: RequestInit): Promise<T> => (await call(url, init)).json() as Promise<T>;
const q = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export async function listQuery(query: string, fields = FIELDS): Promise<DriveItem[]> {
  const out: DriveItem[] = [];
  let page = "";
  for (;;) {
    const u = new URL(API);
    u.searchParams.set("q", query);
    u.searchParams.set("fields", `nextPageToken,files(${fields})`);
    u.searchParams.set("pageSize", "1000");
    u.searchParams.set("spaces", "drive");
    if (page) u.searchParams.set("pageToken", page);
    const j = await json<{ files?: DriveItem[]; nextPageToken?: string }>(u.toString());
    out.push(...(j.files ?? []));
    if (!j.nextPageToken) return out;
    page = j.nextPageToken;
  }
}

export async function findRoot(): Promise<string | null> {
  const f = await listQuery(`mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='nosidian' and value='root' }`, "id");
  return f[0]?.id ?? null;
}

export async function createFolder(name: string, parent: string | null, props: Record<string, string>): Promise<DriveItem> {
  const meta: Record<string, unknown> = { name, mimeType: FOLDER_MIME, appProperties: props };
  if (parent) meta.parents = [parent];
  return json<DriveItem>(`${API}?fields=${FIELDS}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(meta) });
}

/** Vault folders made by any NoSidian device. */
export async function listVaults(): Promise<DriveVaultInfo[]> {
  const root = await findRoot();
  if (!root) return [];
  const items = await listQuery(
    `'${q(root)}' in parents and mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='nosidian' and value='vault' }`,
    "id,name,appProperties,createdTime",
  );
  return items
    .map((f) => ({ id: f.id, name: f.name, device: f.appProperties?.device ?? "", created: Date.parse(f.createdTime ?? "") || 0 }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.created - b.created);
}

export async function createVaultFolder(name: string, device: string): Promise<DriveVaultInfo> {
  const root = (await findRoot()) ?? (await createFolder("NoSidian", null, { nosidian: "root" })).id;
  const f = await createFolder(name, root, { nosidian: "vault", device });
  return { id: f.id, name: f.name, device, created: Date.now() };
}

export async function getItem(id: string): Promise<DriveItem> {
  return json<DriveItem>(`${API}/${encodeURIComponent(id)}?fields=${FIELDS},trashed,appProperties`);
}

/** Every file and folder below a vault folder. */
export function listVaultItems(vaultId: string): Promise<DriveItem[]> {
  return listQuery(`appProperties has { key='nsv' and value='${q(vaultId)}' } and trashed=false`);
}

export async function download(id: string): Promise<Uint8Array> {
  const r = await call(`${API}/${encodeURIComponent(id)}?alt=media`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Create (no `id`) or replace the content of a file. */
export async function upload(id: string | null, meta: Record<string, unknown>, bytes: Uint8Array, mime: string): Promise<DriveItem> {
  const boundary = `nosidian${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`;
  const body = new Blob([head, bytes as BlobPart, `\r\n--${boundary}--`]);
  const url = id ? `${UPLOAD}/${encodeURIComponent(id)}?uploadType=multipart&fields=${FIELDS}` : `${UPLOAD}?uploadType=multipart&fields=${FIELDS}`;
  return json<DriveItem>(url, { method: id ? "PATCH" : "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
}

/** Rename and/or move an item. */
export async function move(id: string, name: string | null, addParent?: string, removeParent?: string): Promise<DriveItem> {
  const u = new URL(`${API}/${encodeURIComponent(id)}`);
  u.searchParams.set("fields", FIELDS);
  if (addParent && removeParent && addParent !== removeParent) {
    u.searchParams.set("addParents", addParent);
    u.searchParams.set("removeParents", removeParent);
  }
  return json<DriveItem>(u.toString(), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(name ? { name } : {}) });
}

/** Into Drive's bin (kept 30 days). */
export async function trash(id: string): Promise<void> {
  try {
    await call(`${API}/${encodeURIComponent(id)}?fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
  } catch (e) {
    if ((e as Err).code !== "not-found") throw e;
  }
}
