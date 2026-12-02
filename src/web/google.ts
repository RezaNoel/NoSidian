// Google sign-in for the browser version: Google Identity Services token
// flow (no client secret, no redirect). The access token (drive.file only,
// valid one hour) is kept in this browser so a reload needs no new sign-in;
// when it runs out a silent renewal is tried, and the vault keeps working
// from the local copy until the person signs in again.
import { createRoot, createSignal } from "solid-js";
import { webClientId } from "./env";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const GIS_URL = "https://accounts.google.com/gsi/client";
const HINT_KEY = "nosidian.web.google";
const TOKEN_KEY = "nosidian.web.token";

interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string; login_hint?: string }): void }
interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(o: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
      }): TokenClient;
      revoke(token: string, done?: () => void): void;
    };
  };
}
declare global { interface Window { google?: Gis } }

export interface Account { name: string; email: string }

const s = createRoot(() => {
  const [account, setAccount] = createSignal<Account | null>(readHint());
  const [signedIn, setSignedIn] = createSignal(false);
  return { account, setAccount, signedIn, setSignedIn };
});
/** Who signed in last on this browser (kept after the token expires). */
export const googleAccount = s.account;
/** True while there is a valid access token. */
export const googleSignedIn = s.signedIn;

function readHint(): Account | null {
  try { const v = localStorage.getItem(HINT_KEY); return v ? (JSON.parse(v) as Account) : null; } catch { return null; }
}
function writeHint(a: Account | null) {
  try { if (a) localStorage.setItem(HINT_KEY, JSON.stringify(a)); else localStorage.removeItem(HINT_KEY); } catch { /* private mode */ }
}

export const googleConfigured = (): boolean => !!webClientId();

let gis: Promise<Gis> | null = null;
function loadGis(): Promise<Gis> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  gis ??= new Promise<Gis>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = GIS_URL;
    el.async = true;
    el.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google) : reject({ code: "google-offline", detail: "gsi" }));
    el.onerror = () => { gis = null; el.remove(); reject({ code: "google-offline", detail: "gsi" }); };
    document.head.appendChild(el);
  });
  return gis;
}

let token = "";
let expiresAt = 0;
try {
  const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null") as { token: string; expiresAt: number } | null;
  if (saved && saved.expiresAt > Date.now() + 60_000) { token = saved.token; expiresAt = saved.expiresAt; s.setSignedIn(true); }
} catch { /* private mode */ }
function saveToken() {
  try { if (token) localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expiresAt })); else localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}
let pending: Promise<string> | null = null;

const valid = () => !!token && Date.now() < expiresAt - 60_000;
/** A usable token is at hand (no network, no Google window). */
export const hasToken = (): boolean => valid();

function request(prompt: "" | "consent" | "select_account"): Promise<string> {
  if (!googleConfigured()) return Promise.reject({ code: "google-not-configured", detail: "" });
  return loadGis().then((g) => new Promise<string>((resolve, reject) => {
    let done = false;
    // Silent attempts that never answer (blocked third-party cookies) give up.
    const timer = prompt === "" ? setTimeout(() => { if (!done) { done = true; reject({ code: "google-signed-out", detail: "timeout" }); } }, 6_000) : undefined;
    const client = g.accounts.oauth2.initTokenClient({
      client_id: webClientId(),
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (!r.access_token) return reject({ code: r.error === "access_denied" ? "google-denied" : "google-signed-out", detail: r.error_description ?? r.error ?? "" });
        token = r.access_token;
        expiresAt = Date.now() + Number(r.expires_in ?? 3600) * 1000;
        saveToken();
        s.setSignedIn(true);
        resolve(token);
      },
      error_callback: (e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject({ code: e.type === "popup_closed" ? "google-denied" : "google-signed-out", detail: e.message ?? e.type ?? "" });
      },
    });
    const hint = s.account()?.email;
    client.requestAccessToken(hint ? { prompt, login_hint: hint } : { prompt });
  }));
}

/**
 * A valid access token. `interactive` may open Google's window, so call it
 * from a click; otherwise only a silent refresh is tried.
 */
export function getToken(interactive = false): Promise<string> {
  if (valid()) return Promise.resolve(token);
  if (pending) return pending;
  const silent = s.account() ? request("") : Promise.reject({ code: "google-signed-out", detail: "" });
  pending = (interactive ? silent.catch(() => request(s.account() ? "" : "consent").catch(() => request("consent"))) : silent)
    .then(async (t) => { await loadAccount(t); return t; })
    .catch((e) => { s.setSignedIn(false); throw e; })
    .finally(() => { pending = null; });
  return pending;
}

/** Token went bad (401): forget it so the next call asks again. */
export function dropToken(): void {
  token = "";
  expiresAt = 0;
  saveToken();
  s.setSignedIn(false);
}

async function loadAccount(t: string): Promise<void> {
  try {
    const r = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)", { headers: { Authorization: `Bearer ${t}` } });
    if (!r.ok) return;
    const j = (await r.json()) as { user?: { displayName?: string; emailAddress?: string } };
    const a = { name: j.user?.displayName ?? "", email: j.user?.emailAddress ?? "" };
    s.setAccount(a);
    writeHint(a);
  } catch { /* keep the last known */ }
}

export function signIn(): Promise<string> {
  return getToken(true);
}

export async function signOut(): Promise<void> {
  const t = token;
  dropToken();
  s.setAccount(null);
  writeHint(null);
  if (t) await loadGis().then((g) => new Promise<void>((r) => g.accounts.oauth2.revoke(t, () => r()))).catch(() => undefined);
}
