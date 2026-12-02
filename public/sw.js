// Service worker of the NoSidian web version (PWA). Keeps the app itself
// available offline and quick to open. Notes are never cached here: they
// come from Google Drive (other origins are not touched).
const CACHE = "nosidian-web-v2";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "manifest.webmanifest", "icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("nosidian-web-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  // The page: from the cache at once (opens instantly, also offline), and
  // fetched again in the background so the next start has the newest build.
  if (req.mode === "navigate") {
    const fresh = fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./", copy)); } return res; });
    e.waitUntil(fresh.catch(() => undefined));
    e.respondWith(caches.match("./").then((hit) => hit || fresh).catch(() => fresh));
    return;
  }
  // Built files have a content hash in their name: cache first.
  if (url.pathname.includes("/assets/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })));
    return;
  }
  // Fonts, sounds, icons: cached copy now, refreshed in the background.
  if (req.headers.has("range")) return;
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => { if (res.ok && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; });
      return hit || net;
    }),
  );
});
