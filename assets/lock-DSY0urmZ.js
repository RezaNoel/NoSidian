import{i as h}from"./SiteStudio-BUzLc5-J.js";import"./index-B4mrY6Xc.js";import"./circle-check-_s1V3Jv0.js";import"./notebook-text-BQE1hG5S.js";import"./info-DZdMOZ0P.js";const d=4e5,w="NSL1",g=new Set([".nojekyll","CNAME","robots.txt"]),m=new Set(["index.xml","sitemap.xml"]),l={en:{title:"This site has a password",hint:"Ask the person who sent you the link.",password:"Password",open:"Open",wrong:"That password is not right.",unsupported:"This browser cannot open the site. Use a current browser, not in private mode, over https."},fa:{title:"این سایت رمز دارد",hint:"رمز را از کسی بپرسید که پیوند را برایتان فرستاده است.",password:"رمز",open:"باز کردن",wrong:"این رمز درست نیست.",unsupported:"این مرورگر نمی‌تواند سایت را باز کند. از یک مرورگر به‌روز، خارج از حالت خصوصی و با https استفاده کنید."},ar:{title:"هذا الموقع محمي بكلمة مرور",hint:"اطلبها ممن أرسل إليك الرابط.",password:"كلمة المرور",open:"فتح",wrong:"كلمة المرور غير صحيحة.",unsupported:"لا يستطيع هذا المتصفح فتح الموقع. استخدم متصفحا حديثا خارج الوضع الخاص وعبر https."},de:{title:"Diese Website hat ein Passwort",hint:"Frage die Person, die dir den Link geschickt hat.",password:"Passwort",open:"Öffnen",wrong:"Das Passwort stimmt nicht.",unsupported:"Dieser Browser kann die Website nicht öffnen. Nutze einen aktuellen Browser ohne Privatmodus über https."},es:{title:"Este sitio tiene contraseña",hint:"Pídesela a quien te envió el enlace.",password:"Contraseña",open:"Abrir",wrong:"La contraseña no es correcta.",unsupported:"Este navegador no puede abrir el sitio. Usa un navegador actual, sin modo privado y con https."},fr:{title:"Ce site a un mot de passe",hint:"Demandez-le à la personne qui vous a envoyé le lien.",password:"Mot de passe",open:"Ouvrir",wrong:"Ce mot de passe n'est pas le bon.",unsupported:"Ce navigateur ne peut pas ouvrir le site. Utilisez un navigateur à jour, hors navigation privée, en https."},hi:{title:"इस साइट पर पासवर्ड है",hint:"जिसने लिंक भेजा उससे पूछें।",password:"पासवर्ड",open:"खोलें",wrong:"यह पासवर्ड सही नहीं है।",unsupported:"यह ब्राउज़र साइट नहीं खोल सकता। निजी मोड के बिना नया ब्राउज़र https पर इस्तेमाल करें।"},it:{title:"Questo sito ha una password",hint:"Chiedila a chi ti ha mandato il link.",password:"Password",open:"Apri",wrong:"La password non è corretta.",unsupported:"Questo browser non può aprire il sito. Usa un browser aggiornato, non in modalità privata, con https."},ja:{title:"このサイトにはパスワードがあります",hint:"リンクを送ってくれた人に聞いてください。",password:"パスワード",open:"開く",wrong:"パスワードが違います。",unsupported:"このブラウザーでは開けません。最新のブラウザーを通常モードで、https で使ってください。"},ko:{title:"비밀번호가 있는 사이트입니다",hint:"링크를 보낸 사람에게 물어보세요.",password:"비밀번호",open:"열기",wrong:"비밀번호가 맞지 않습니다.",unsupported:"이 브라우저로는 열 수 없습니다. 최신 브라우저를 일반 모드에서 https로 사용하세요."},"pt-BR":{title:"Este site tem senha",hint:"Peça a quem enviou o link.",password:"Senha",open:"Abrir",wrong:"A senha não está certa.",unsupported:"Este navegador não consegue abrir o site. Use um navegador atual, fora do modo privado, com https."},ru:{title:"Сайт закрыт паролем",hint:"Спросите его у того, кто прислал ссылку.",password:"Пароль",open:"Открыть",wrong:"Пароль неверный.",unsupported:"Этот браузер не может открыть сайт. Нужен современный браузер, не приватный режим и https."},tr:{title:"Bu sitenin parolası var",hint:"Bağlantıyı gönderen kişiye sorun.",password:"Parola",open:"Aç",wrong:"Parola doğru değil.",unsupported:"Bu tarayıcı siteyi açamıyor. Güncel bir tarayıcıyı gizli mod dışında ve https ile kullanın."},zh:{title:"此网站设有密码",hint:"请向发给您链接的人询问。",password:"密码",open:"打开",wrong:"密码不正确。",unsupported:"此浏览器无法打开该网站。请使用最新浏览器，退出无痕模式，并通过 https 访问。"}},c=new TextEncoder,u=e=>{let r="";for(let a=0;a<e.length;a+=32768)r+=String.fromCharCode(...e.subarray(a,a+32768));return btoa(r)},y=e=>Uint8Array.from(atob(e),r=>r.charCodeAt(0)),B=()=>u(crypto.getRandomValues(new Uint8Array(16)));async function f(e,r){const a=await crypto.subtle.importKey("raw",c.encode(e),"PBKDF2",!1,["deriveBits"]),n=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:y(r),iterations:d},a,512));return{data:await crypto.subtle.importKey("raw",n.slice(0,32),"AES-GCM",!1,["encrypt","decrypt"]),nonce:await crypto.subtle.importKey("raw",n.slice(32),{name:"HMAC",hash:"SHA-256"},!1,["sign"])}}async function b(e,r,a){const n=c.encode(`${r}\0`),o=new Uint8Array(n.length+a.length);o.set(n),o.set(a,n.length);const t=new Uint8Array(await crypto.subtle.sign("HMAC",e.nonce,o)).slice(0,12),i=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:t},e.data,new Uint8Array(a))),p=new Uint8Array(16+i.length);return p.set(c.encode(w)),p.set(t,4),p.set(i,16),p}const v=`"use strict";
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
`,k=`(async function(){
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
})()`,s=e=>e.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");function x(e,r,a){const n=l[e.language]??l[e.language.split("-")[0]]??l.en;let o="../".repeat(r.split("/").length-1)||"./";if(r==="404.html")try{o=new URL(e.baseUrl).pathname.replace(/\/*$/,"/")}catch{o="/"}return`<!doctype html>
<html lang="${s(e.language)}" dir="${h(e.language)?"rtl":"ltr"}" data-root="${s(o)}" data-salt="${s(e.salt)}" data-iterations="${d}" data-wrong="${s(n.wrong)}" data-unsupported="${s(n.unsupported)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${s(e.title)}</title>
<style>:root{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;font:16px/1.6 system-ui,sans-serif;background:Canvas;color:CanvasText}main{width:min(100%,360px)}h1{font-size:1.25rem;margin:0 0 4px}p{margin:0 0 16px;opacity:.75}form{display:flex;gap:8px;flex-wrap:wrap}input{flex:1 1 180px;min-width:0}input,button{font:inherit;padding:10px 12px;min-height:44px;border-radius:8px;border:1px solid color-mix(in srgb,CanvasText 30%,Canvas);background:Canvas;color:CanvasText}button{background:${s(e.accent)};border-color:transparent;color:#fff;cursor:pointer}#note{color:#c9364a;margin-top:12px;min-height:1.6em;opacity:1}</style></head>
<body><main><h1>${s(n.title)}</h1><p>${s(n.hint)}</p><form><input type="password" autocomplete="current-password" aria-label="${s(n.password)}" placeholder="${s(n.password)}" required><button>${s(n.open)}</button></form><p id="note" role="alert"></p></main>
<script id="locked" type="text/plain">${u(a)}<\/script>
<script>${k}<\/script></body></html>
`}async function U(e,r,a){const n=await f(r.password,r.salt),o=[{path:"site-lock.js",text:v}];for(const t of e){if(m.has(t.path))continue;if(t.path==="robots.txt"){o.push({path:t.path,text:`User-agent: *
Disallow: /
`});continue}if(g.has(t.path)&&"text"in t){o.push({path:t.path,text:t.text});continue}const i=await b(n,t.path,"text"in t?c.encode(t.text):await a(t.source));o.push(/\.html?$/i.test(t.path)?{path:t.path,text:x(r,t.path,i)}:{path:t.path,bytes:i})}return o}export{v as WORKER,f as lockKeys,U as lockSite,B as newSalt};
