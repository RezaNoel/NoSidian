// GitHub for the browser version: device-flow sign-in (through the small
// Cloudflare Worker, since github.com/login has no CORS) and the vault
// repositories, laid out like the app does (src-tauri/src/github.rs): one
// private repository per vault with the topic `nosidian-vault`, the vault at
// the repository root, a `.nosidian-vault` marker, one commit per sync.
import { createRoot, createSignal } from "solid-js";
import { githubClientId, githubLoginProxy } from "./env";
import { gitBlobSha, type Put, type Remote, type RemoteEntry } from "./remote";

const API = "https://api.github.com";
const TOPIC = "nosidian-vault";
const MARKER = ".nosidian-vault";
const KEY = "nosidian.web.github";

export interface GithubVault { id: string; name: string; detail: string; created: number }
/** refresh/expiresAt are set when the OAuth App gives expiring (eight hour) tokens. */
interface Saved { token: string; login: string; refresh?: string; expiresAt?: number }

function readSaved(): Saved | null {
  try { const v = localStorage.getItem(KEY); return v ? (JSON.parse(v) as Saved) : null; } catch { return null; }
}

const s = createRoot(() => {
  const [account, setAccount] = createSignal<Saved | null>(readSaved());
  const [code, setCode] = createSignal<{ userCode: string; uri: string } | null>(null);
  return { account, setAccount, code, setCode };
});
/** Signed-in GitHub user (an expiring token is renewed with its refresh token). */
export const githubAccount = () => s.account()?.login ?? null;
/** The code to type on github.com while sign-in waits. */
export const githubSignInCode = s.code;
export const githubConfigured = (): boolean => !!githubClientId();
export const hasGithubToken = (): boolean => !!s.account()?.token;

type Err = { code: string; detail: string };

let cancelled = false;
export function cancelGithubSignIn(): void { cancelled = true; s.setCode(null); }

async function form(path: string, body: Record<string, string>): Promise<Record<string, string>> {
  let r: Response;
  try {
    r = await fetch(`${githubLoginProxy()}${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams(body) });
  } catch { throw { code: "github-offline", detail: "" } satisfies Err; }
  const j = (await r.json().catch(() => ({}))) as Record<string, string>;
  if (!r.ok && !j.error) throw { code: "github-failed", detail: String(r.status) } satisfies Err;
  return j;
}

/** Device flow: shows the code through `githubSignInCode()`, opens GitHub, waits. */
export async function signInGithub(): Promise<string> {
  if (!githubConfigured()) throw { code: "github-not-configured", detail: "" } satisfies Err;
  cancelled = false;
  const d = await form("/device/code", { client_id: githubClientId(), scope: "repo" });
  if (!d.device_code) throw { code: "github-failed", detail: d.error_description ?? d.error ?? "" } satisfies Err;
  s.setCode({ userCode: d.user_code, uri: d.verification_uri });
  void navigator.clipboard?.writeText(d.user_code).catch(() => undefined);
  window.open(d.verification_uri, "_blank", "noopener");
  let interval = Math.max(5, Number(d.interval) || 5) * 1000;
  const until = Date.now() + (Number(d.expires_in) || 900) * 1000;
  try {
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, interval));
      if (cancelled) throw { code: "github-denied", detail: "" } satisfies Err;
      const t = await form("/access_token", { client_id: githubClientId(), device_code: d.device_code, grant_type: "urn:ietf:params:oauth:grant-type:device_code" });
      if (t.access_token) {
        const me = await (await fetch(`${API}/user`, { headers: headers(t.access_token) })).json().catch(() => ({})) as { login?: string };
        const saved: Saved = { ...tokens(t), login: me.login ?? "" };
        store(saved);
        return saved.login;
      }
      if (t.error === "slow_down") interval += 5000;
      else if (t.error === "access_denied") throw { code: "github-denied", detail: "" } satisfies Err;
      else if (t.error === "expired_token") throw { code: "github-expired", detail: "" } satisfies Err;
      else if (t.error !== "authorization_pending") throw { code: "github-failed", detail: t.error_description ?? t.error ?? "" } satisfies Err;
    }
    throw { code: "github-expired", detail: "" } satisfies Err;
  } finally {
    s.setCode(null);
  }
}

function tokens(t: Record<string, string>): Omit<Saved, "login"> {
  const secs = Number(t.expires_in) || 0;
  return { token: t.access_token, refresh: t.refresh_token || undefined, expiresAt: secs > 0 ? Date.now() + secs * 1000 : undefined };
}

function store(saved: Saved): void {
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ }
  s.setAccount(saved);
}

/** Renew an expiring token. The refresh token is single use, so one renewal
 *  runs at a time. "gone" means GitHub no longer takes the sign-in. */
let renewing: Promise<"done" | "gone" | "later"> | null = null;
function renew(): Promise<"done" | "gone" | "later"> {
  renewing ??= (async () => {
    const a = s.account();
    if (!a?.refresh) return "gone" as const;
    let t: Record<string, string>;
    try {
      // Device flow tokens refresh without the client secret.
      t = await form("/access_token", { client_id: githubClientId(), grant_type: "refresh_token", refresh_token: a.refresh });
    } catch { return "later" as const; }
    if (t.access_token) {
      const next = tokens(t);
      store({ ...a, ...next, refresh: next.refresh ?? a.refresh });
      return "done" as const;
    }
    return t.error === "bad_refresh_token" || t.error === "unauthorized_client" ? "gone" as const : "later" as const;
  })().finally(() => { renewing = null; });
  return renewing;
}

/** Refresh this long before the token runs out. */
const MARGIN_MS = 15 * 60 * 1000;

export function signOutGithub(): void {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  s.setAccount(null);
}

function headers(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
}

async function api<T>(method: string, path: string, body?: unknown, ok404 = false): Promise<T | null> {
  const a = s.account();
  if (!a?.token) throw { code: "sync-signed-out", detail: "github" } satisfies Err;
  if (a.expiresAt && a.refresh && Date.now() + MARGIN_MS >= a.expiresAt) await renew();
  const send = async (): Promise<Response> => {
    const token = s.account()?.token;
    if (!token) throw { code: "sync-signed-out", detail: "github" } satisfies Err;
    try {
      return await fetch(`${API}${path}`, { method, headers: { ...headers(token), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    } catch { throw { code: "sync-offline", detail: "" } satisfies Err; }
  };
  let r = await send();
  if (r.status === 401) {
    // Turned down: renew once and try again before giving up the sign-in.
    const before = s.account()?.token;
    const got = before !== a.token ? "done" : await renew();
    if (got === "later") throw { code: "sync-offline", detail: "" } satisfies Err;
    if (got === "done") r = await send();
  }
  if (r.status === 401) { signOutGithub(); throw { code: "sync-signed-out", detail: "github" } satisfies Err; }
  if (ok404 && (r.status === 404 || r.status === 409)) return null;
  if (!r.ok) throw { code: r.status === 422 ? "sync-busy" : "sync-failed", detail: `${r.status} ${(await r.text().catch(() => "")).slice(0, 160)}` } satisfies Err;
  return r.status === 204 ? (null as T) : ((await r.json()) as T);
}

interface Repo { full_name: string; name: string; description: string | null; created_at: string; default_branch: string; topics?: string[] }

export async function listGithubVaults(): Promise<GithubVault[]> {
  const out: GithubVault[] = [];
  for (let page = 1; page <= 5; page++) {
    const list = (await api<Repo[]>("GET", `/user/repos?affiliation=owner&per_page=100&sort=updated&page=${page}`)) ?? [];
    for (const r of list) {
      if (!r.topics?.includes(TOPIC)) continue;
      const rest = r.description?.startsWith("NoSidian vault: ") ? r.description.slice(16) : "";
      out.push({ id: r.full_name, name: r.name, detail: rest, created: Date.parse(r.created_at) || 0 });
    }
    if (list.length < 100) break;
  }
  return out;
}

/** Repository name from the vault name (same as the app). */
export function repoSlug(vault: string): string {
  let s = "";
  for (const c of vault) {
    if (/[A-Za-z0-9._]/.test(c)) s += c.toLowerCase();
    else if (!s.endsWith("-")) s += "-";
  }
  s = s.replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
  return s ? `nosidian-${s}` : "nosidian-vault";
}

export async function createGithubVault(vault: string, device: string): Promise<GithubVault> {
  const base = repoSlug(vault);
  const description = `NoSidian vault: ${vault} (${device})`;
  for (let n = 1; n <= 20; n++) {
    const name = n === 1 ? base : `${base}-${n}`;
    let r: Repo | null;
    try {
      r = await api<Repo>("POST", "/user/repos", { name, private: true, description, has_issues: false, has_wiki: false, has_projects: false, auto_init: false });
    } catch (e) {
      if ((e as Err).code === "sync-busy") continue; // name taken
      throw e;
    }
    if (!r) break;
    await api("PUT", `/repos/${r.full_name}/topics`, { names: [TOPIC] }).catch(() => undefined);
    await writeMarker(r.full_name, r.default_branch || "main", vault, device);
    return { id: r.full_name, name: r.name, detail: `${vault} (${device})`, created: Date.now() };
  }
  throw { code: "sync-failed", detail: "no free repository name" } satisfies Err;
}

async function writeMarker(repo: string, branch: string, vault: string, device: string) {
  const body = `{\n  "app": "NoSidian",\n  "vault": ${JSON.stringify(vault)},\n  "device": ${JSON.stringify(device)}\n}\n`;
  const content = btoa(String.fromCharCode(...new TextEncoder().encode(body)));
  await api("PUT", `/repos/${repo}/contents/${MARKER}`, { message: "Start NoSidian vault", content, branch });
}

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function githubRemote(repo: string, vaultName: string, device: string): Remote {
  let branch = "";
  let head = "";
  let tree = "";
  let headMs = 0;
  const readHead = async (): Promise<boolean> => {
    if (!branch) branch = (await api<Repo>("GET", `/repos/${repo}`))?.default_branch || "main";
    const ref = await api<{ object: { sha: string } }>("GET", `/repos/${repo}/git/ref/heads/${branch}`, undefined, true);
    if (!ref) { head = ""; tree = ""; return false; }
    head = ref.object.sha;
    const c = await api<{ tree: { sha: string }; committer: { date: string } }>("GET", `/repos/${repo}/git/commits/${head}`);
    tree = c?.tree.sha ?? "";
    headMs = Date.parse(c?.committer.date ?? "") || Date.now();
    return true;
  };
  return {
    async list() {
      const files = new Map<string, RemoteEntry>();
      if (!(await readHead())) return { files, folders: [] };
      const t = await api<{ truncated: boolean; tree: { path: string; type: string; mode: string; sha: string; size?: number }[] }>("GET", `/repos/${repo}/git/trees/${tree}?recursive=1`);
      if (t?.truncated) throw { code: "sync-failed", detail: "the repository has too many files for GitHub to list" } satisfies Err;
      const folders: string[] = [];
      for (const e of t?.tree ?? []) {
        if (e.type === "tree") folders.push(e.path);
        if (e.type !== "blob" || e.mode === "120000") continue;
        files.set(e.path, { path: e.path, rev: e.sha, ref: e.sha, size: e.size ?? 0, modified: headMs, created: headMs });
      }
      return { files, folders };
    },
    async download(e) {
      const b = await api<{ content: string; encoding: string }>("GET", `/repos/${repo}/git/blobs/${e.ref}`);
      const raw = atob((b?.content ?? "").replace(/\n/g, ""));
      return Uint8Array.from(raw, (c) => c.charCodeAt(0));
    },
    async push(puts: Put[], dels: RemoteEntry[]) {
      if (!puts.length && !dels.length) return [];
      if (!head && !(await readHead())) {
        await writeMarker(repo, branch || "main", vaultName, device);
        if (!(await readHead())) throw { code: "sync-failed", detail: "the repository has no branch" } satisfies Err;
      }
      const out: RemoteEntry[] = [];
      const entries: unknown[] = [];
      for (const p of puts) {
        const sha = await gitBlobSha(p.bytes);
        if (p.text) entries.push({ path: p.path, mode: "100644", type: "blob", content: new TextDecoder().decode(p.bytes) });
        else {
          await api("POST", `/repos/${repo}/git/blobs`, { content: b64(p.bytes), encoding: "base64" });
          entries.push({ path: p.path, mode: "100644", type: "blob", sha });
        }
        out.push({ path: p.path, rev: sha, ref: sha, size: p.bytes.length, modified: Date.now(), created: p.prev?.created ?? Date.now() });
      }
      for (const d of dels) entries.push({ path: d.path, mode: "100644", type: "blob", sha: null });
      const nt = await api<{ sha: string }>("POST", `/repos/${repo}/git/trees`, { base_tree: tree, tree: entries });
      if (!nt || nt.sha === tree) return out;
      const msg = [puts.length ? `${puts.length} updated` : "", dels.length ? `${dels.length} removed` : ""].filter(Boolean).join(", ");
      const c = await api<{ sha: string }>("POST", `/repos/${repo}/git/commits`, { message: `Sync from ${device}: ${msg}`, tree: nt.sha, parents: [head] });
      // Someone else pushed meanwhile: 422, tried again on the next run.
      await api("PATCH", `/repos/${repo}/git/refs/heads/${branch}`, { sha: c!.sha, force: false });
      head = c!.sha;
      tree = nt.sha;
      return out;
    },
  };
}
