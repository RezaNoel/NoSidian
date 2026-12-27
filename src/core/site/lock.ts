// A password for the published site. The files are encrypted before they are
// sent, so a plain web host (GitHub Pages, FTP) needs no code of its own and
// never sees the text. A page asks for the password once; a small service
// worker then opens every page, image and data file in the reader's browser.
//
// Every file is AES-256-GCM with a key from the password (PBKDF2-SHA256). The
// nonce comes from the content, so a file that did not change stays the same
// and is not sent again. Addresses of pages stay readable for the host.
import type { SiteFile } from "./build";
import { isRtl } from "./words";

const ITERATIONS = 400_000;
const MAGIC = "NSL1";
/** Files the host itself needs, and lists of pages that would give them away. */
const HOST_FILES = new Set([".nojekyll", "CNAME", "robots.txt"]);
const DROPPED = new Set(["index.xml", "sitemap.xml"]);

export type LockedFile = { path: string; text: string } | { path: string; bytes: Uint8Array };

interface Words { title: string; hint: string; password: string; open: string; wrong: string; unsupported: string }
const W: Record<string, Words> = {
  en: { title: "This site has a password", hint: "Ask the person who sent you the link.", password: "Password", open: "Open", wrong: "That password is not right.", unsupported: "This browser cannot open the site. Use a current browser, not in private mode, over https." },
  fa: { title: "این سایت رمز دارد", hint: "رمز را از کسی بپرسید که پیوند را برایتان فرستاده است.", password: "رمز", open: "باز کردن", wrong: "این رمز درست نیست.", unsupported: "این مرورگر نمی‌تواند سایت را باز کند. از یک مرورگر به‌روز، خارج از حالت خصوصی و با https استفاده کنید." },
  ar: { title: "هذا الموقع محمي بكلمة مرور", hint: "اطلبها ممن أرسل إليك الرابط.", password: "كلمة المرور", open: "فتح", wrong: "كلمة المرور غير صحيحة.", unsupported: "لا يستطيع هذا المتصفح فتح الموقع. استخدم متصفحا حديثا خارج الوضع الخاص وعبر https." },
  de: { title: "Diese Website hat ein Passwort", hint: "Frage die Person, die dir den Link geschickt hat.", password: "Passwort", open: "Öffnen", wrong: "Das Passwort stimmt nicht.", unsupported: "Dieser Browser kann die Website nicht öffnen. Nutze einen aktuellen Browser ohne Privatmodus über https." },
  es: { title: "Este sitio tiene contraseña", hint: "Pídesela a quien te envió el enlace.", password: "Contraseña", open: "Abrir", wrong: "La contraseña no es correcta.", unsupported: "Este navegador no puede abrir el sitio. Usa un navegador actual, sin modo privado y con https." },
  fr: { title: "Ce site a un mot de passe", hint: "Demandez-le à la personne qui vous a envoyé le lien.", password: "Mot de passe", open: "Ouvrir", wrong: "Ce mot de passe n'est pas le bon.", unsupported: "Ce navigateur ne peut pas ouvrir le site. Utilisez un navigateur à jour, hors navigation privée, en https." },
  hi: { title: "इस साइट पर पासवर्ड है", hint: "जिसने लिंक भेजा उससे पूछें।", password: "पासवर्ड", open: "खोलें", wrong: "यह पासवर्ड सही नहीं है।", unsupported: "यह ब्राउज़र साइट नहीं खोल सकता। निजी मोड के बिना नया ब्राउज़र https पर इस्तेमाल करें।" },
  it: { title: "Questo sito ha una password", hint: "Chiedila a chi ti ha mandato il link.", password: "Password", open: "Apri", wrong: "La password non è corretta.", unsupported: "Questo browser non può aprire il sito. Usa un browser aggiornato, non in modalità privata, con https." },
  ja: { title: "このサイトにはパスワードがあります", hint: "リンクを送ってくれた人に聞いてください。", password: "パスワード", open: "開く", wrong: "パスワードが違います。", unsupported: "このブラウザーでは開けません。最新のブラウザーを通常モードで、https で使ってください。" },
  ko: { title: "비밀번호가 있는 사이트입니다", hint: "링크를 보낸 사람에게 물어보세요.", password: "비밀번호", open: "열기", wrong: "비밀번호가 맞지 않습니다.", unsupported: "이 브라우저로는 열 수 없습니다. 최신 브라우저를 일반 모드에서 https로 사용하세요." },
  "pt-BR": { title: "Este site tem senha", hint: "Peça a quem enviou o link.", password: "Senha", open: "Abrir", wrong: "A senha não está certa.", unsupported: "Este navegador não consegue abrir o site. Use um navegador atual, fora do modo privado, com https." },
  ru: { title: "Сайт закрыт паролем", hint: "Спросите его у того, кто прислал ссылку.", password: "Пароль", open: "Открыть", wrong: "Пароль неверный.", unsupported: "Этот браузер не может открыть сайт. Нужен современный браузер, не приватный режим и https." },
  tr: { title: "Bu sitenin parolası var", hint: "Bağlantıyı gönderen kişiye sorun.", password: "Parola", open: "Aç", wrong: "Parola doğru değil.", unsupported: "Bu tarayıcı siteyi açamıyor. Güncel bir tarayıcıyı gizli mod dışında ve https ile kullanın." },
  zh: { title: "此网站设有密码", hint: "请向发给您链接的人询问。", password: "密码", open: "打开", wrong: "密码不正确。", unsupported: "此浏览器无法打开该网站。请使用最新浏览器，退出无痕模式，并通过 https 访问。" },
};

const enc = new TextEncoder();
const b64 = (b: Uint8Array): string => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const newSalt = (): string => b64(crypto.getRandomValues(new Uint8Array(16)));

export async function lockKeys(password: string, salt: string): Promise<{ data: CryptoKey; nonce: CryptoKey }> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: ITERATIONS }, base, 512));
  return {
    data: await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt", "decrypt"]),
    nonce: await crypto.subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
  };
}

async function seal(keys: { data: CryptoKey; nonce: CryptoKey }, path: string, bytes: Uint8Array): Promise<Uint8Array> {
  const name = enc.encode(`${path}\0`);
  const named = new Uint8Array(name.length + bytes.length);
  named.set(name);
  named.set(bytes, name.length);
  const nonce = new Uint8Array(await crypto.subtle.sign("HMAC", keys.nonce, named)).slice(0, 12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, keys.data, new Uint8Array(bytes)));
  const out = new Uint8Array(4 + 12 + ct.length);
  out.set(enc.encode(MAGIC));
  out.set(nonce, 4);
  out.set(ct, 16);
  return out;
}

/** Opens files for pages of this site; runs in the reader's browser. */
export const WORKER = `"use strict";
const SCOPE = new URL(self.registration.scope).pathname, DB = "site-lock:" + SCOPE;
let key;
const getKey = () => key ? Promise.resolve(key) : new Promise((done) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore("k");
  r.onerror = () => done(null);
  r.onsuccess = () => { const g = r.result.transaction("k").objectStore("k").get("key"); g.onsuccess = () => { key = g.result; r.result.close(); done(key); }; g.onerror = () => done(null); };
});
const TYPES = { css: "text/css", js: "text/javascript", json: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", pdf: "application/pdf", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm", woff2: "font/woff2" };
const open = async (k, b) => crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(4, 16) }, k, b.slice(16));
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => { if (e.data === "new-key") key = undefined; });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith(SCOPE)) return;
  e.respondWith(answer(e.request, url));
});
async function answer(req, url) {
  const range = /^bytes=(\\d+)-(\\d*)$/.exec(req.headers.get("range") || "");
  const res = await fetch(range ? new Request(url.href) : req);
  const k = await getKey();
  if (!k || res.type === "opaqueredirect" || res.status === 304) return res;
  const raw = new Uint8Array(await res.clone().arrayBuffer());
  try {
    let bytes = null, type = TYPES[url.pathname.split(".").pop().toLowerCase()] || res.headers.get("content-type") || "application/octet-stream";
    if (raw[0] === 78 && raw[1] === 83 && raw[2] === 76 && raw[3] === 49) bytes = await open(k, raw);
    else if ((res.headers.get("content-type") || "").includes("html")) {
      const m = /<script id="locked" type="text\\/plain">([^<]+)</.exec(new TextDecoder().decode(raw));
      if (m) { bytes = await open(k, Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))); type = "text/html; charset=utf-8"; }
    }
    if (!bytes) return res;
    if (range) {
      const size = bytes.byteLength, a = +range[1], b = range[2] ? Math.min(+range[2], size - 1) : size - 1;
      return new Response(bytes.slice(a, b + 1), { status: 206, headers: { "content-type": type, "accept-ranges": "bytes", "content-range": "bytes " + a + "-" + b + "/" + size } });
    }
    return new Response(bytes, { status: res.status, headers: { "content-type": type } });
  } catch { return res; }
}
`;

const PAGE_SCRIPT = `(async function(){
var d=document,h=d.documentElement,ROOT=new URL(h.dataset.root,location.href).pathname,DB="site-lock:"+ROOT;
var un=function(s){return Uint8Array.from(atob(s),function(c){return c.charCodeAt(0)})},body=un(d.getElementById("locked").textContent);
var form=d.querySelector("form"),input=d.querySelector("input"),note=d.getElementById("note");
var db=function(mode,job){return new Promise(function(ok,no){var r=indexedDB.open(DB,1);r.onupgradeneeded=function(){r.result.createObjectStore("k")};r.onerror=no;r.onsuccess=function(){var q=job(r.result.transaction("k",mode).objectStore("k"));q.onsuccess=function(){r.result.close();ok(q.result)};q.onerror=no}})};
var fits=function(k){return crypto.subtle.decrypt({name:"AES-GCM",iv:body.slice(4,16)},k,body.slice(16)).then(function(){return true},function(){return false})};
var enter=async function(){
  var reg=await navigator.serviceWorker.register(ROOT+"site-lock.js",{scope:ROOT});
  await navigator.serviceWorker.ready;
  var w=reg.active||reg.waiting||reg.installing;if(w)w.postMessage("new-key");
  if(!navigator.serviceWorker.controller)await new Promise(function(ok){navigator.serviceWorker.addEventListener("controllerchange",ok,{once:true});setTimeout(ok,1500)});
  location.reload();
};
if(!window.isSecureContext||!navigator.serviceWorker||!window.indexedDB){note.textContent=h.dataset.unsupported;form.hidden=true;return}
try{
  var old=await db("readonly",function(s){return s.get("key")});
  if(old&&await fits(old)&&!sessionStorage.getItem("site-lock-tried")){sessionStorage.setItem("site-lock-tried","1");await enter();return}
}catch(e){}
form.addEventListener("submit",async function(e){
  e.preventDefault();note.textContent="";var b=form.querySelector("button");b.disabled=true;
  try{
    var base=await crypto.subtle.importKey("raw",new TextEncoder().encode(input.value),"PBKDF2",false,["deriveBits"]);
    var bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:un(h.dataset.salt),iterations:+h.dataset.iterations},base,512);
    var key=await crypto.subtle.importKey("raw",bits.slice(0,32),"AES-GCM",false,["decrypt"]);
    if(!await fits(key)){note.textContent=h.dataset.wrong;input.select();return}
    await db("readwrite",function(s){return s.put(key,"key")});await enter();
  }catch(x){note.textContent=h.dataset.unsupported}finally{b.disabled=false}
});
input.focus();
})()`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface LockOptions { password: string; salt: string; language: string; title: string; accent: string; baseUrl: string }

function lockPage(o: LockOptions, path: string, sealed: Uint8Array): string {
  const w = W[o.language] ?? W[o.language.split("-")[0]] ?? W.en;
  // The host shows 404.html at any address, so its links start at the site's own root.
  let root = "../".repeat(path.split("/").length - 1) || "./";
  if (path === "404.html") { try { root = new URL(o.baseUrl).pathname.replace(/\/*$/, "/"); } catch { root = "/"; } }
  return `<!doctype html>
<html lang="${esc(o.language)}" dir="${isRtl(o.language) ? "rtl" : "ltr"}" data-root="${esc(root)}" data-salt="${esc(o.salt)}" data-iterations="${ITERATIONS}" data-wrong="${esc(w.wrong)}" data-unsupported="${esc(w.unsupported)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(o.title)}</title>
<style>:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;font:16px/1.6 system-ui,sans-serif;background:Canvas;color:CanvasText}main{width:min(100%,360px)}h1{font-size:1.25rem;margin:0 0 4px}p{margin:0 0 16px;opacity:.75}form{display:flex;gap:8px;flex-wrap:wrap}input{flex:1 1 180px;min-width:0}input,button{font:inherit;padding:10px 12px;min-height:44px;border-radius:8px;border:1px solid color-mix(in srgb,CanvasText 30%,Canvas);background:Canvas;color:CanvasText}button{background:${esc(o.accent)};border-color:transparent;color:#fff;cursor:pointer}#note{color:#c9364a;margin-top:12px;min-height:1.6em;opacity:1}</style></head>
<body><main><h1>${esc(w.title)}</h1><p>${esc(w.hint)}</p><form><input type="password" autocomplete="current-password" aria-label="${esc(w.password)}" placeholder="${esc(w.password)}" required><button>${esc(w.open)}</button></form><p id="note" role="alert"></p></main>
<script id="locked" type="text/plain">${b64(sealed)}</script>
<script>${PAGE_SCRIPT}</script></body></html>
`;
}

/** The files of a built site, encrypted. `read` gives the bytes of files copied from the vault. */
export async function lockSite(files: SiteFile[], o: LockOptions, read: (source: string) => Promise<Uint8Array>): Promise<LockedFile[]> {
  const keys = await lockKeys(o.password, o.salt);
  const out: LockedFile[] = [{ path: "site-lock.js", text: WORKER }];
  for (const f of files) {
    if (DROPPED.has(f.path)) continue;
    if (f.path === "robots.txt") { out.push({ path: f.path, text: "User-agent: *\nDisallow: /\n" }); continue; }
    if (HOST_FILES.has(f.path) && "text" in f) { out.push({ path: f.path, text: f.text }); continue; }
    const sealed = await seal(keys, f.path, "text" in f ? enc.encode(f.text) : await read(f.source));
    out.push(/\.html?$/i.test(f.path) ? { path: f.path, text: lockPage(o, f.path, sealed) } : { path: f.path, bytes: sealed });
  }
  return out;
}
