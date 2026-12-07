// Script of the published site: theme switch, search, explorer, graph,
// table of contents, link previews and code copy. Plain browser JS with no
// dependencies; the builder fills in the words object below.
(function () {
  "use strict";
  var W = __WORDS__;
  var doc = document.documentElement;
  var ROOT = doc.getAttribute("data-root") || "./";
  var SLUG = doc.getAttribute("data-slug") || "";
  var indexPromise = null;
  var FOLDERS = {};

  function loadIndex() {
    if (!indexPromise) indexPromise = fetch(ROOT + "static/content-index.json").then(function (r) { return r.json(); }).then(function (j) { FOLDERS = j.folders || {}; return j.pages || {}; }).catch(function () { return {}; });
    return indexPromise;
  }
  function urlOf(slug) { return ROOT + (slug ? slug + "/" : ""); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function css(name) { return getComputedStyle(doc).getPropertyValue("--" + name).trim(); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  // Theme
  document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
    b.addEventListener("click", function () {
      var next = doc.getAttribute("data-theme") === "dark" ? "light" : "dark";
      doc.setAttribute("data-theme", next);
      store("site-theme", next);
      document.dispatchEvent(new Event("themechange"));
    });
  });

  // Mobile menu
  document.querySelectorAll("[data-menu]").forEach(function (b) {
    b.addEventListener("click", function (e) { e.stopPropagation(); document.body.classList.toggle("menu-open"); });
  });
  document.addEventListener("click", function (e) {
    if (document.body.classList.contains("menu-open") && !e.target.closest(".sidebar.left")) document.body.classList.remove("menu-open");
  });

  // Code copy
  document.querySelectorAll(".code-copy").forEach(function (b) {
    b.textContent = W.copy;
    b.addEventListener("click", function () {
      var code = b.closest(".code-block").querySelector("code");
      navigator.clipboard && navigator.clipboard.writeText(code.textContent).then(function () {
        b.textContent = W.copied;
        setTimeout(function () { b.textContent = W.copy; }, 1500);
      });
    });
  });

  // Mermaid diagrams, loaded only when a page has one.
  if (document.querySelector(".mermaid-block")) {
    import("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs").then(function (m) {
      var mermaid = m.default;
      mermaid.initialize({ startOnLoad: false, theme: doc.getAttribute("data-theme") === "dark" ? "dark" : "default" });
      document.querySelectorAll(".mermaid-block").forEach(function (b, i) {
        mermaid.render("mmd" + i, decodeURIComponent(b.getAttribute("data-mermaid") || "")).then(function (r) { b.innerHTML = r.svg; }).catch(function () {});
      });
    }).catch(function () {});
  }

  // Explorer: built from the index so pages stay small.
  var exp = document.querySelector("[data-explorer]");
  if (exp) loadIndex().then(function (idx) {
    var tree = { kids: {}, notes: [] };
    Object.keys(idx).forEach(function (slug) {
      if (!slug) return;
      var parts = slug.split("/"), node = tree;
      for (var i = 0; i < parts.length - 1; i++) {
        node = node.kids[parts[i]] || (node.kids[parts[i]] = { kids: {}, notes: [], slug: parts.slice(0, i + 1).join("/") });
      }
      if (node.kids[parts[parts.length - 1]]) node.kids[parts[parts.length - 1]].note = slug;
      else node.notes.push(slug);
    });
    // A note whose slug is also a folder (folder/index.md) becomes that folder's link.
    function fix(n) { Object.keys(n.kids).forEach(function (k) { var f = n.kids[k]; n.notes = n.notes.filter(function (s) { if (s === f.slug) { f.note = s; return false; } return true; }); fix(f); }); }
    fix(tree);
    var openState = JSON.parse(store("site-explorer") || "{}");
    function title(slug) { return (idx[slug] && idx[slug].t) || slug.split("/").pop(); }
    function render(n) {
      var ul = el("ul");
      Object.keys(n.kids).sort(function (a, b) { return (FOLDERS[n.kids[a].slug] || a).localeCompare(FOLDERS[n.kids[b].slug] || b); }).forEach(function (k) {
        var f = n.kids[k], li = el("li", "folder"), row = el("div", "folder-row"), btn = el("button");
        btn.type = "button";
        btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
        var label = f.note ? title(f.note) : FOLDERS[f.slug] || k.replace(/-/g, " ");
        btn.setAttribute("aria-label", label);
        row.appendChild(btn);
        if (W.folderPages || f.note) {
          var a = el("a", SLUG === f.slug ? "active" : null, label);
          a.href = urlOf(f.slug);
          row.appendChild(a);
        } else row.appendChild(el("span", null, label));
        var inside = SLUG === f.slug || SLUG.indexOf(f.slug + "/") === 0;
        var open = openState[f.slug] != null ? openState[f.slug] : inside;
        if (!open) li.classList.add("closed");
        btn.setAttribute("aria-expanded", String(open));
        btn.addEventListener("click", function () {
          var closed = li.classList.toggle("closed");
          btn.setAttribute("aria-expanded", String(!closed));
          openState[f.slug] = !closed;
          store("site-explorer", JSON.stringify(openState));
        });
        li.appendChild(row);
        li.appendChild(render(f));
        ul.appendChild(li);
      });
      n.notes.sort(function (a, b) { return title(a).localeCompare(title(b)); }).forEach(function (s) {
        var li = el("li"), a = el("a", s === SLUG ? "active" : null, title(s));
        a.href = urlOf(s);
        li.appendChild(a);
        ul.appendChild(li);
      });
      return ul;
    }
    exp.appendChild(render(tree));
  });

  // Search
  var overlay = null;
  function openSearch() {
    if (overlay) return;
    overlay = el("div", "search-overlay");
    var panel = el("div", "search-panel"), input = el("input"), list = el("div", "search-results");
    input.type = "search";
    input.placeholder = W.search;
    input.setAttribute("aria-label", W.search);
    panel.appendChild(input);
    panel.appendChild(list);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    input.focus();
    var sel = 0, hits = [];
    function close() { if (overlay) { overlay.remove(); overlay = null; } }
    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    function mark(text, q) {
      var i = text.toLowerCase().indexOf(q);
      var frag = document.createDocumentFragment();
      if (i < 0 || !q) { frag.appendChild(document.createTextNode(text)); return frag; }
      frag.appendChild(document.createTextNode(text.slice(0, i)));
      frag.appendChild(el("mark", null, text.slice(i, i + q.length)));
      frag.appendChild(document.createTextNode(text.slice(i + q.length)));
      return frag;
    }
    function draw(q) {
      list.textContent = "";
      if (!q) return;
      if (!hits.length) { list.appendChild(el("p", null, W.noResults)); return; }
      hits.forEach(function (h, i) {
        var a = el("a", i === sel ? "sel" : null);
        a.href = urlOf(h.slug);
        var b = el("b"); b.appendChild(mark(h.t, q)); a.appendChild(b);
        var s = el("small"); s.appendChild(mark(h.snip, q)); a.appendChild(s);
        list.appendChild(a);
      });
    }
    loadIndex().then(function (idx) {
      function run() {
        var q = input.value.trim().toLowerCase();
        var words = q.split(/\s+/).filter(Boolean);
        hits = [];
        if (words.length) Object.keys(idx).forEach(function (slug) {
          var d = idx[slug], t = d.t.toLowerCase(), x = d.x.toLowerCase(), g = d.g.join(" ").toLowerCase(), score = 0;
          for (var i = 0; i < words.length; i++) {
            var w = words[i], s = 0;
            if (t.indexOf(w) >= 0) s += t.indexOf(w) === 0 ? 12 : 8;
            if (g.indexOf(w) >= 0) s += 5;
            if (x.indexOf(w) >= 0) s += 2;
            if (!s) return;
            score += s;
          }
          var at = x.indexOf(words[0]);
          var snip = at >= 0 ? (at > 40 ? "…" : "") + d.x.slice(Math.max(0, at - 40), at + 120) : d.x.slice(0, 140);
          hits.push({ slug: slug, t: d.t, snip: snip, score: score });
        });
        hits.sort(function (a, b) { return b.score - a.score; });
        hits = hits.slice(0, 20);
        sel = 0;
        draw(words[0] || "");
      }
      input.addEventListener("input", run);
      input.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown") { sel = Math.min(hits.length - 1, sel + 1); draw(input.value.trim().toLowerCase().split(/\s+/)[0]); e.preventDefault(); }
        else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); draw(input.value.trim().toLowerCase().split(/\s+/)[0]); e.preventDefault(); }
        else if (e.key === "Enter" && hits[sel]) location.href = urlOf(hits[sel].slug);
      });
    });
    input.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  }
  document.querySelectorAll("[data-search]").forEach(function (b) { b.addEventListener("click", openSearch); });
  document.addEventListener("keydown", function (e) {
    if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !/input|textarea/i.test(document.activeElement.tagName))) {
      if (document.querySelector("[data-search]")) { e.preventDefault(); openSearch(); }
    }
  });

  // Table of contents: mark the section being read.
  var tocLinks = document.querySelectorAll(".toc a");
  if (tocLinks.length && "IntersectionObserver" in window) {
    var byId = {};
    tocLinks.forEach(function (a) { byId[decodeURIComponent(a.getAttribute("href").slice(1))] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && byId[en.target.id]) {
          tocLinks.forEach(function (a) { a.classList.remove("active"); });
          byId[en.target.id].classList.add("active");
        }
      });
    }, { rootMargin: "0px 0px -70% 0px" });
    Object.keys(byId).forEach(function (id) { var h = document.getElementById(id); if (h) io.observe(h); });
  }

  // Link previews
  if (doc.hasAttribute("data-popovers") && matchMedia("(hover: hover)").matches) {
    var cache = {}, pop = null, timer = 0;
    function hide() { clearTimeout(timer); if (pop) { pop.remove(); pop = null; } }
    document.addEventListener("mouseover", function (e) {
      var a = e.target.closest && e.target.closest("a.internal");
      if (!a || a.closest(".popover") || a.closest(".sidebar") && !a.closest(".backlinks, .recent")) return;
      clearTimeout(timer);
      timer = setTimeout(function () {
        var href = a.href.split("#")[0];
        (cache[href] || (cache[href] = fetch(href).then(function (r) { return r.text(); }).then(function (t) {
          var d = new DOMParser().parseFromString(t, "text/html");
          var box = el("div");
          var h = d.querySelector(".article-title"), c = d.querySelector(".content");
          if (h) box.appendChild(el("h1", null, h.textContent));
          if (c) box.appendChild(document.importNode(c, true));
          return box.innerHTML;
        }))).then(function (html) {
          hide();
          pop = el("div", "popover");
          pop.innerHTML = html;
          document.body.appendChild(pop);
          var r = a.getBoundingClientRect();
          var left = Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 12);
          pop.style.left = Math.max(window.scrollX + 8, left) + "px";
          pop.style.top = (window.scrollY + r.bottom + 8) + "px";
        }).catch(function () {});
      }, 350);
    });
    document.addEventListener("mouseout", function (e) { if (e.target.closest && e.target.closest("a.internal")) hide(); });
    window.addEventListener("scroll", hide, { passive: true });
  }

  // Graph: a small force layout on a canvas.
  function drawGraph(canvas, mode) {
    loadIndex().then(function (idx) {
      var ids = Object.keys(idx), keep = {};
      if (mode === "local" && idx[SLUG] !== undefined) {
        keep[SLUG] = true;
        (idx[SLUG].l || []).forEach(function (s) { keep[s] = true; });
        ids.forEach(function (s) { if ((idx[s].l || []).indexOf(SLUG) >= 0) keep[s] = true; });
        ids = ids.filter(function (s) { return keep[s]; });
      }
      var nodes = ids.map(function (s, i) { var a = i / ids.length * Math.PI * 2; return { id: s, x: Math.cos(a) * 80 + Math.random(), y: Math.sin(a) * 80 + Math.random(), vx: 0, vy: 0, deg: 0 }; });
      var at = {}; nodes.forEach(function (n) { at[n.id] = n; });
      var links = [];
      ids.forEach(function (s) { (idx[s].l || []).forEach(function (t) { if (at[t] && t !== s) { links.push([at[s], at[t]]); at[s].deg++; at[t].deg++; } }); });
      var ctx = canvas.getContext("2d"), dpr = window.devicePixelRatio || 1, W2 = 0, H2 = 0;
      var view = { x: 0, y: 0, k: 1 }, hover = null, drag = null, alpha = 1, raf = 0;
      function size() { var r = canvas.getBoundingClientRect(); W2 = r.width; H2 = r.height; canvas.width = W2 * dpr; canvas.height = H2 * dpr; }
      size();
      function tick() {
        for (var i = 0; i < nodes.length; i++) {
          var a = nodes[i];
          for (var j = i + 1; j < nodes.length; j++) {
            var b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01;
            if (d2 > 90000) continue;
            var f = 900 / d2 * alpha;
            a.vx += dx * f / 10; a.vy += dy * f / 10; b.vx -= dx * f / 10; b.vy -= dy * f / 10;
          }
          a.vx -= a.x * 0.004 * alpha; a.vy -= a.y * 0.004 * alpha;
        }
        links.forEach(function (l) {
          var dx = l[1].x - l[0].x, dy = l[1].y - l[0].y, d = Math.sqrt(dx * dx + dy * dy) || 1, f = (d - 50) * 0.02 * alpha;
          l[0].vx += dx / d * f; l[0].vy += dy / d * f; l[1].vx -= dx / d * f; l[1].vy -= dy / d * f;
        });
        nodes.forEach(function (n) { if (n === drag) return; n.vx *= 0.6; n.vy *= 0.6; n.x += n.vx; n.y += n.vy; });
        alpha *= 0.985;
      }
      function draw() {
        var gray = css("gray"), sec = css("secondary"), dark = css("darkgray"), light = css("lightgray");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W2, H2);
        ctx.translate(W2 / 2 + view.x, H2 / 2 + view.y);
        ctx.scale(view.k, view.k);
        ctx.lineWidth = 1 / view.k;
        links.forEach(function (l) {
          var on = hover && (l[0] === hover || l[1] === hover);
          ctx.strokeStyle = on ? sec : light;
          ctx.beginPath(); ctx.moveTo(l[0].x, l[0].y); ctx.lineTo(l[1].x, l[1].y); ctx.stroke();
        });
        nodes.forEach(function (n) {
          var r = 3 + Math.sqrt(n.deg) * 1.5;
          ctx.fillStyle = n.id === SLUG ? sec : n === hover ? sec : gray;
          ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
          if (n === hover || n.id === SLUG || view.k > 1.6 || nodes.length < 14) {
            ctx.fillStyle = dark;
            ctx.font = (11 / Math.max(1, view.k * 0.8)) + "px " + css("font-body");
            ctx.textAlign = "center";
            ctx.fillText(idx[n.id].t, n.x, n.y + r + 11 / view.k);
          }
        });
      }
      function loop() { if (alpha > 0.02 || drag) tick(); draw(); raf = alpha > 0.02 || drag ? requestAnimationFrame(loop) : 0; }
      function kick() { if (!raf) raf = requestAnimationFrame(loop); }
      loop();
      function pt(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - W2 / 2 - view.x) / view.k, y: (e.clientY - r.top - H2 / 2 - view.y) / view.k }; }
      function find(p) { for (var i = nodes.length - 1; i >= 0; i--) { var n = nodes[i], dx = n.x - p.x, dy = n.y - p.y; if (dx * dx + dy * dy < 64 / view.k) return n; } return null; }
      var pan = null, moved = false;
      canvas.addEventListener("pointerdown", function (e) {
        var p = pt(e), n = find(p); moved = false;
        canvas.setPointerCapture(e.pointerId);
        if (n) { drag = n; alpha = Math.max(alpha, 0.3); kick(); } else pan = { x: e.clientX - view.x, y: e.clientY - view.y };
      });
      canvas.addEventListener("pointermove", function (e) {
        var p = pt(e);
        if (drag) { drag.x = p.x; drag.y = p.y; moved = true; return; }
        if (pan) { view.x = e.clientX - pan.x; view.y = e.clientY - pan.y; moved = true; kick(); return; }
        var h = find(p);
        if (h !== hover) { hover = h; canvas.style.cursor = h ? "pointer" : "grab"; kick(); }
      });
      canvas.addEventListener("pointerup", function () {
        if (drag && !moved) location.href = urlOf(drag.id);
        drag = null; pan = null;
      });
      canvas.addEventListener("wheel", function (e) { e.preventDefault(); view.k = Math.min(4, Math.max(0.3, view.k * (e.deltaY < 0 ? 1.1 : 0.9))); kick(); }, { passive: false });
      document.addEventListener("themechange", kick);
      window.addEventListener("resize", function () { size(); kick(); });
    });
  }
  document.querySelectorAll("canvas[data-graph]").forEach(function (c) { drawGraph(c, c.getAttribute("data-graph")); });
  document.querySelectorAll("[data-graph-expand]").forEach(function (b) {
    b.addEventListener("click", function () {
      var full = el("div", "graph-full"), box = el("div", "graph-box"), c = el("canvas"), x = el("button", "graph-expand");
      x.type = "button"; x.setAttribute("aria-label", W.close); x.textContent = "✕";
      box.appendChild(c); box.appendChild(x); full.appendChild(box); document.body.appendChild(full);
      function close() { full.remove(); document.removeEventListener("keydown", esc); }
      function esc(e) { if (e.key === "Escape") close(); }
      x.addEventListener("click", close);
      full.addEventListener("click", function (e) { if (e.target === full) close(); });
      document.addEventListener("keydown", esc);
      drawGraph(c, "global");
    });
  });
  // ---------- website style ----------
  // Header menu on phones.
  var navToggle = document.querySelector("[data-nav-toggle]");
  var nav = document.getElementById("w-nav");
  if (navToggle && nav) {
    function setNav(open) { nav.classList.toggle("open", open); navToggle.setAttribute("aria-expanded", open ? "true" : "false"); }
    navToggle.addEventListener("click", function (e) { e.stopPropagation(); setNav(!nav.classList.contains("open")); });
    document.addEventListener("click", function (e) { if (nav.classList.contains("open") && !nav.contains(e.target)) setNav(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && nav.classList.contains("open")) { setNav(false); navToggle.focus(); } });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) setNav(false); });
  }
  // Header over the hero: solid once the page scrolls; back-to-top button.
  var header = document.querySelector(".w-header");
  var toTop = document.querySelector("[data-to-top]");
  if (header || toTop) {
    var onScroll = function () {
      var y = window.scrollY || 0;
      if (header) header.classList.toggle("scrolled", y > 10);
      if (toTop) toTop.classList.toggle("show", y > 600);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
  if (toTop) toTop.addEventListener("click", function (e) { e.preventDefault(); window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  // Fade sections in as they scroll into view.
  if (document.body.hasAttribute("data-animate") && "IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.body.classList.add("animate");
    var io = new IntersectionObserver(function (list) {
      list.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    document.querySelectorAll(".reveal").forEach(function (n) { io.observe(n); });
  }
  // Share links for this page.
  document.querySelectorAll("[data-share]").forEach(function (box) {
    var url = location.href, title = document.title;
    var targets = {
      x: "https://x.com/intent/tweet?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(title),
      telegram: "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(title),
      linkedin: "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(url),
      whatsapp: "https://wa.me/?text=" + encodeURIComponent(title + " " + url),
      email: "mailto:?subject=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(url),
    };
    box.querySelectorAll("[data-share-to]").forEach(function (a) { a.href = targets[a.getAttribute("data-share-to")] || "#"; });
    var copy = box.querySelector("[data-share-copy]");
    if (copy) copy.addEventListener("click", function () {
      var label = copy.textContent;
      navigator.clipboard && navigator.clipboard.writeText(url).then(function () {
        copy.textContent = copy.getAttribute("data-done") || label;
        setTimeout(function () { copy.textContent = label; }, 1600);
      });
    });
  });
  // Contact form: sent with fetch to the form service, or opened in the mail app.
  document.querySelectorAll("form[data-contact]").forEach(function (form) {
    var status = form.querySelector(".form-status");
    var button = form.querySelector("button[type=submit]");
    function say(text, bad) { if (status) { status.textContent = text; status.classList.toggle("error", !!bad); } }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (form.elements._gotcha && form.elements._gotcha.value) return;
      var mail = form.getAttribute("data-mailto");
      if (mail) {
        var body = form.elements.message.value + "\n\n" + form.elements.name.value + " <" + form.elements.email.value + ">";
        location.href = "mailto:" + mail + "?subject=" + encodeURIComponent(document.title) + "&body=" + encodeURIComponent(body);
        return;
      }
      button.disabled = true;
      say(W.sending);
      fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
        .then(function (r) { if (!r.ok) throw new Error(String(r.status)); form.reset(); say(W.sent); })
        .catch(function () { say(W.sendFailed, true); })
        .then(function () { button.disabled = false; });
    });
  });
})();
