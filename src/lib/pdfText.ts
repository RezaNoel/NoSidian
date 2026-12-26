// Text of a PDF page as pdf.js gives it (a list of pieces): finding words in
// it, and the `selection=a,b,c,d` part of links to a passage (first piece,
// offset in it, last piece, offset in it), which Obsidian writes the same way.

export interface TextPiece { str: string; hasEOL?: boolean }
export type PdfSpan = [number, number, number, number];

const WORD = /[\p{L}\p{N}\p{M}_]/u;
const bare = (s: string) => [...s].map((c) => { const b = c.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC"); return b.length === c.length ? b : c; }).join("");

/** Every place where `query` stands on the page. Any run of spaces or a line end matches a space. */
export function findInPage(pieces: TextPiece[], query: string, opts: { word?: boolean; matchCase?: boolean } = {}): PdfSpan[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // The page as one text, and where each of its characters comes from.
  let text = "";
  const from: [number, number][] = [];
  pieces.forEach((p, i) => {
    for (let c = 0; c < p.str.length; c++) from.push([i, c]);
    text += p.str;
    if (p.hasEOL) { from.push([i, p.str.length]); text += "\n"; }
  });
  const re = new RegExp(words.map((w) => bare(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), opts.matchCase ? "gu" : "giu");
  const plain = bare(text);
  const out: PdfSpan[] = [];
  for (const m of plain.matchAll(re)) {
    const start = m.index, end = start + m[0].length;
    if (opts.word) {
      const before = [...plain.slice(Math.max(0, start - 2), start)].pop(), after = [...plain.slice(end, end + 2)][0];
      if ((before && WORD.test(before)) || (after && WORD.test(after))) continue;
    }
    const a = from[start], b = from[end - 1];
    out.push([a[0], a[1], b[0], b[1] + 1]);
  }
  return out;
}

/** The passage named by a link's `selection=` part. */
export function parseSelection(frag: string | null | undefined): PdfSpan | null {
  const m = /(?:^|&)selection=(\d+),(\d+),(\d+),(\d+)/.exec(frag ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] : null;
}

const pieceOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>("[data-piece]") ?? null;
function offsetIn(piece: HTMLElement, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(piece);
  r.setEnd(node, offset);
  return r.toString().length;
}

/** The page and passage a selection covers (the part on its first page). */
export function selectedSpan(sel: Selection | null): { page: number; span: PdfSpan } | null {
  if (!sel?.rangeCount || sel.isCollapsed) return null;
  const r = sel.getRangeAt(0);
  const inside = [...document.querySelectorAll<HTMLElement>(".textLayer [data-piece]")].filter((x) => r.intersectsNode(x));
  // A piece that is only touched at its edge has nothing selected in it.
  const parts = inside.map((x) => {
    const a = pieceOf(r.startContainer) === x ? offsetIn(x, r.startContainer, r.startOffset) : 0;
    const b = pieceOf(r.endContainer) === x ? offsetIn(x, r.endContainer, r.endOffset) : (x.textContent ?? "").length;
    return { x, a, b, page: Number(x.closest<HTMLElement>("[data-page]")?.dataset.page) };
  }).filter((p) => p.b > p.a && p.page);
  if (!parts.length) return null;
  const page = parts[0].page;
  const on = parts.filter((p) => p.page === page);
  const last = on[on.length - 1];
  return { page, span: [Number(on[0].x.dataset.piece), on[0].a, Number(last.x.dataset.piece), last.b] };
}

/** Mark passages in a drawn text layer; what was marked before is cleared. Returns the first mark of each. */
export function paintSpans(layer: Element, spans: { span: PdfSpan; class: string }[]): (HTMLElement | null)[] {
  for (const p of layer.querySelectorAll<HTMLElement>("[data-piece]")) if (p.querySelector("mark")) p.textContent = p.textContent;
  const first: (HTMLElement | null)[] = spans.map(() => null);
  const parts = new Map<number, { a: number; b: number; i: number }[]>();
  spans.forEach(({ span: [p1, o1, p2, o2] }, i) => {
    for (let p = p1; p <= p2 && p - p1 < 5000; p++) parts.set(p, [...(parts.get(p) ?? []), { a: p === p1 ? o1 : 0, b: p === p2 ? o2 : Infinity, i }]);
  });
  for (const [p, list] of parts) {
    const el = layer.querySelector<HTMLElement>(`[data-piece="${p}"]`);
    const text = el?.textContent ?? "";
    if (!el || !text) continue;
    el.replaceChildren();
    let at = 0;
    for (const { a, b, i } of list.sort((x, y) => x.a - y.a)) {
      const from = Math.max(at, a), to = Math.min(text.length, b);
      if (to <= from) continue;
      if (from > at) el.append(text.slice(at, from));
      const mark = document.createElement("mark");
      mark.className = spans[i].class;
      mark.textContent = text.slice(from, to);
      el.append(mark);
      if (!first[i] || p === spans[i].span[0]) first[i] = mark;
      at = to;
    }
    if (at < text.length) el.append(text.slice(at));
  }
  return first;
}
