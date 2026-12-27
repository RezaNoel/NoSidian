// The marker: select text on the page to mark it, click a mark to take it
// off. Marks are painted without touching the page, and kept for its address.
interface Mark { html: string; text: string; nth: number }
const g = globalThis as { __nosidianMarks?: () => string[]; __nosidianMarker?: { toggle: (on?: boolean) => void } };

if (!g.__nosidianMarker) {
  const key = `marks:${location.origin}${location.pathname}${location.search}`;
  let marks: Mark[] = [], ranges = new Map<Mark, Range>(), on = false;
  const css = document.createElement("style");
  css.textContent = "::highlight(nosidian) { background-color: #ffe06b; color: #1b1b1b; }";
  const bar = document.createElement("div");

  /** All text of the page and where each piece starts. */
  const pieces = () => { const out: { node: Text; at: number }[] = []; let all = ""; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const node = w.currentNode as Text; if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(node.parentElement?.tagName ?? "")) continue; out.push({ node, at: all.length }); all += node.data; } return { out, all }; };
  const place = (m: Mark, p = pieces()): Range | null => {
    let i = -1;
    for (let n = 0; n <= m.nth; n++) { i = p.all.indexOf(m.text, i + 1); if (i < 0) return null; }
    const find = (at: number, end: boolean) => p.out.filter((x) => (end ? x.at < at : x.at <= at)).pop()!;
    const a = find(i, false), b = find(i + m.text.length, true), r = document.createRange();
    r.setStart(a.node, i - a.at); r.setEnd(b.node, i + m.text.length - b.at);
    return r;
  };
  const paint = () => {
    const p = pieces();
    ranges = new Map(marks.flatMap((m): [Mark, Range][] => { const r = place(m, p); return r ? [[m, r]] : []; }));
    const w = window as unknown as { Highlight?: new (...r: Range[]) => unknown };
    const hl = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    if (w.Highlight && hl) hl.set("nosidian", new w.Highlight(...ranges.values()));
  };
  const keep = () => { void chrome.storage.local[marks.length ? "set" : "remove"](marks.length ? { [key]: marks } : key); paint(); };
  const mark = () => {
    const s = getSelection();
    if (!on || !s || s.isCollapsed || !s.toString().trim()) return;
    const r = s.getRangeAt(0), box = document.createElement("div"), text = r.toString();
    box.append(r.cloneContents());
    for (const a of box.querySelectorAll("a[href]")) try { a.setAttribute("href", new URL(a.getAttribute("href")!, document.baseURI).href); } catch { /* not an address */ }
    const before = document.createRange();
    before.selectNodeContents(document.body); before.setEnd(r.startContainer, r.startOffset);
    const upTo = pieces();
    // The same words can stand on the page more than once.
    const start = r.startContainer.nodeType === Node.TEXT_NODE ? (upTo.out.find((x) => x.node === r.startContainer)?.at ?? 0) + r.startOffset : before.toString().length;
    let nth = 0;
    for (let i = upTo.all.indexOf(text); i >= 0 && i < start; i = upTo.all.indexOf(text, i + 1)) nth++;
    marks.push({ html: box.innerHTML, text, nth });
    s.removeAllRanges();
    keep();
  };
  const unmark = (e: MouseEvent) => {
    if (!on || bar.contains(e.target as Node)) return;
    const hit = [...ranges].find(([, r]) => [...r.getClientRects()].some((b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom));
    if (hit && getSelection()?.isCollapsed) { e.preventDefault(); e.stopPropagation(); marks = marks.filter((m) => m !== hit[0]); keep(); }
  };
  const toggle = (v = !on) => {
    on = v;
    if (on && !bar.isConnected) {
      bar.style.cssText = "all:initial;position:fixed;inset-block-end:16px;inset-inline-start:50%;transform:translateX(-50%);z-index:2147483647;display:flex;gap:12px;align-items:center;padding:8px 14px;border-radius:10px;background:#1c2230;color:#fff;font:14px system-ui,sans-serif;box-shadow:0 4px 18px rgb(0 0 0/.3)";
      const text = document.createElement("span"), done = document.createElement("button");
      text.textContent = chrome.i18n.getMessage("marking"); done.textContent = chrome.i18n.getMessage("done");
      bar.dir = chrome.i18n.getMessage("@@bidi_dir");
      done.style.cssText = "all:unset;cursor:pointer;font-weight:600;color:#8ab8ff";
      done.addEventListener("click", () => toggle(false));
      bar.replaceChildren(text, done);
      document.documentElement.append(bar);
    }
    if (!on) bar.remove();
  };
  document.head.append(css);
  document.addEventListener("mouseup", (e) => { if (!bar.contains(e.target as Node)) setTimeout(mark); });
  document.addEventListener("click", unmark, true);
  g.__nosidianMarks = () => marks.map((m) => m.html);
  g.__nosidianMarker = { toggle };
  void chrome.storage.local.get(key).then((x: Record<string, Mark[]>) => { marks = [...(x[key] ?? []), ...marks]; paint(); });
}
