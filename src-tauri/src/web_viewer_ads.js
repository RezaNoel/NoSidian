// Runs before a page's own scripts in the web viewer: keeps requests to
// well-known ad and tracking hosts from loading, and hides the empty boxes.
(() => {
  const HOSTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|google-analytics\.com|googletagmanager\.com|googletagservices\.com|adservice\.google\.[a-z.]+|adnxs\.com|adsrvr\.org|amazon-adsystem\.com|criteo\.(com|net)|taboola\.com|outbrain\.com|pubmatic\.com|rubiconproject\.com|openx\.net|casalemedia\.com|scorecardresearch\.com|quantserve\.com|hotjar\.com|moatads\.com|adform\.net|smartadserver\.com|yieldmo\.com|media\.net|zedo\.com|popads\.net|propellerads\.com|mgid\.com|revcontent\.com|sharethrough\.com|3lift\.com|teads\.tv|advertising\.com|adroll\.com|bat\.bing\.com|connect\.facebook\.net|mc\.yandex\.ru|an\.yandex\.ru|yektanet\.com|tapsell\.ir|mediaad\.org|adivery\.com|kaprila\.com)$/i;
  const isAd = (url) => { try { return HOSTS.test(new URL(url, location.href).hostname); } catch { return false; } };
  const fetch0 = window.fetch;
  if (fetch0) window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input && (input.url || String(input));
    return isAd(url) ? Promise.reject(new TypeError("Failed to fetch")) : fetch0.call(this, input, init);
  };
  const open0 = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { return open0.call(this, method, isAd(url) ? "data:," : url, ...rest); };
  const beacon0 = navigator.sendBeacon;
  if (beacon0) navigator.sendBeacon = function (url, data) { return isAd(url) ? true : beacon0.call(this, url, data); };
  // Elements made by scripts: the address is checked as it is set, before anything loads.
  for (const [proto, name] of [[HTMLScriptElement.prototype, "src"], [HTMLIFrameElement.prototype, "src"], [HTMLImageElement.prototype, "src"]]) {
    const d = Object.getOwnPropertyDescriptor(proto, name);
    if (d && d.set) Object.defineProperty(proto, name, { ...d, set(v) { if (!isAd(String(v))) d.set.call(this, v); } });
  }
  // Elements written in the page itself.
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      const all = n.matches("script[src],iframe[src],img[src]") ? [n] : [];
      if (n.firstElementChild) all.push(...n.querySelectorAll("script[src],iframe[src],img[src]"));
      for (const el of all) if (isAd(el.getAttribute("src"))) { if (el.tagName === "SCRIPT") el.type = "text/blocked"; el.remove(); }
    }
  }).observe(document, { childList: true, subtree: true });
  const css = document.createElement("style");
  css.textContent = "ins.adsbygoogle,.adsbygoogle,[id^='google_ads'],[id^='div-gpt-ad'],[data-ad-slot],[id^='taboola-'],.OUTBRAIN{display:none!important}";
  const add = () => (document.head || document.documentElement)?.append(css);
  if (document.documentElement) add(); else document.addEventListener("readystatechange", add, { once: true });
})();
