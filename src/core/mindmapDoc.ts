// Editable mind map over a Markdown note. Headings and list items become
// nodes; every node knows the lines it spans in the note, so edits (rename,
// add a child or a sibling, delete, move a branch) rewrite only those lines
// and the rest of the note stays exactly as it was.

export type MapKind = "root" | "heading" | "bullet";

export interface MapNode {
  /** "root", or the kind and line ("h-12", "l-14"); changes when lines move. */
  id: string;
  kind: MapKind;
  /** Text as written after the marker (Markdown kept). */
  raw: string;
  /** Text to show: links, emphasis and code marks removed. */
  text: string;
  /** Line in the whole file (frontmatter included); -1 for the root. */
  line: number;
  /** Last line of this node's branch (inclusive). */
  end: number;
  /** Heading level 1-6; 0 for root and list items. */
  level: number;
  /** Leading whitespace of a list item, measured in columns (tab = 4). */
  indent: number;
  /** "- ", "* ", "1. " and so on, plus "[ ] " when it is a task. */
  marker: string;
  task?: boolean;
  done?: boolean;
  /** First [[link]] in the text, when there is one. */
  link?: string;
  children: MapNode[];
  parent?: MapNode;
}

export interface MapDoc {
  root: MapNode;
  lines: string[];
  /** First line after the frontmatter. */
  bodyStart: number;
  byId: Map<string, MapNode>;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const BULLET = /^([ \t]*)([-*+]|\d{1,9}[.)])\s+(\[[ xX]\]\s+)?(.*)$/;

const columns = (ws: string) => [...ws].reduce((n, c) => n + (c === "\t" ? 4 - (n % 4) : 1), 0);

/** Markdown to plain label: [[a|b]] -> b, [t](u) -> t, **x** -> x. */
export function plainText(raw: string): string {
  return raw
    .replace(/!?\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, a: string, b?: string) => (b ?? a.split("/").pop() ?? a).trim())
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, "$2")
    .replace(/(^|[^*_])[*_]([^*_]+)[*_]/g, "$1$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function frontmatterLines(lines: string[]): number {
  if (lines[0]?.trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) if (/^(---|\.\.\.)\s*$/.test(lines[i])) return i + 1;
  return 0;
}

export function parseMap(content: string, title: string): MapDoc {
  const lines = content.split(/\r?\n/);
  const bodyStart = frontmatterLines(lines);
  const root: MapNode = { id: "root", kind: "root", raw: title, text: title, line: -1, end: lines.length - 1, level: 0, indent: -1, marker: "", children: [] };
  const byId = new Map<string, MapNode>([["root", root]]);
  const stack: MapNode[] = [root];
  let fence: string | null = null;
  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i];
    const f = /^\s*(```|~~~)/.exec(line);
    if (f) { fence = fence === null ? f[1] : fence === f[1] ? null : fence; continue; }
    if (fence) continue;
    const h = HEADING.exec(line);
    const b = h ? null : BULLET.exec(line);
    if (!h && !b) continue;
    let node: MapNode;
    if (h) {
      const level = h[1].length;
      while (stack.length > 1) {
        const top = stack[stack.length - 1];
        if (top.kind === "bullet" || top.level >= level) stack.pop(); else break;
      }
      node = { id: `h-${i}`, kind: "heading", raw: h[2], text: plainText(h[2]), line: i, end: i, level, indent: -1, marker: h[1] + " ", children: [] };
    } else {
      const indent = columns(b![1]);
      while (stack.length > 1) {
        const top = stack[stack.length - 1];
        if (top.kind === "bullet" && top.indent >= indent) stack.pop(); else break;
      }
      const box = b![3];
      node = {
        id: `l-${i}`, kind: "bullet", raw: b![4], text: plainText(b![4]), line: i, end: i, level: 0, indent,
        marker: `${b![1]}${b![2]} ${box ? box.trim().slice(0, 3) + " " : ""}`, children: [],
        task: !!box, done: !!box && /x/i.test(box),
      };
    }
    const link = /\[\[([^\]|#]+)/.exec(node.raw);
    if (link) node.link = link[1].trim();
    const parent = stack[stack.length - 1];
    node.parent = parent;
    parent.children.push(node);
    stack.push(node);
    byId.set(node.id, node);
  }
  // Where each branch ends.
  const headingEnd = (n: MapNode) => {
    for (let i = n.line + 1; i < lines.length; i++) {
      const h = HEADING.exec(lines[i]);
      if (h && h[1].length <= n.level && !inFence(i)) return i - 1;
    }
    return lines.length - 1;
  };
  const fenceAt = new Set<number>();
  {
    let open: string | null = null;
    for (let i = bodyStart; i < lines.length; i++) {
      const f = /^\s*(```|~~~)/.exec(lines[i]);
      if (f) { open = open === null ? f[1] : open === f[1] ? null : open; fenceAt.add(i); continue; }
      if (open) fenceAt.add(i);
    }
  }
  function inFence(i: number) { return fenceAt.has(i); }
  const bulletEnd = (n: MapNode) => {
    let end = n.line;
    for (let i = n.line + 1; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      if (HEADING.test(l) && !inFence(i)) break;
      const ws = /^[ \t]*/.exec(l)![0];
      if (columns(ws) <= n.indent) break;
      end = i;
    }
    return end;
  };
  const trim = (from: number, to: number) => { while (to > from && !lines[to].trim()) to--; return to; };
  for (const n of byId.values()) {
    if (n.kind === "heading") n.end = trim(n.line, headingEnd(n));
    else if (n.kind === "bullet") n.end = bulletEnd(n);
  }
  root.end = trim(bodyStart - 1, lines.length - 1);
  return { root, lines, bodyStart, byId };
}

const join = (lines: string[]) => lines.join("\n");
const childIndentOf = (n: MapNode, lines: string[]) => {
  const kid = n.children.find((c) => c.kind === "bullet");
  if (kid) return /^[ \t]*/.exec(lines[kid.line])![0];
  const own = /^[ \t]*/.exec(lines[n.line])![0];
  return own + (own.includes("\t") ? "\t" : "  ");
};
const bulletOf = (marker: string) => {
  const m = /^[ \t]*([-*+]|\d{1,9}[.)])/.exec(marker);
  const sym = m?.[1] ?? "-";
  return /\d/.test(sym) ? sym.replace(/\d+/, (d) => String(Number(d) + 1)) : sym;
};

/** Where a new list item that is a direct child of `n` goes. */
function childSlot(doc: MapDoc, n: MapNode): number {
  const firstHeading = n.children.find((c) => c.kind === "heading");
  if (firstHeading) {
    let at = firstHeading.line;
    while (at - 1 > Math.max(n.line, doc.bodyStart - 1) && !doc.lines[at - 1].trim()) at--;
    return at;
  }
  if (n.kind === "root") {
    const lastBullet = [...n.children].reverse().find((c) => c.kind === "bullet");
    return lastBullet ? lastBullet.end + 1 : n.end + 1;
  }
  return n.end + 1;
}

export interface EditResult { content: string; /** Line of the new or moved node. */ line: number }

export function renameNode(doc: MapDoc, id: string, text: string): string | null {
  const n = doc.byId.get(id);
  if (!n || n.kind === "root") return null;
  const lines = [...doc.lines];
  const clean = text.replace(/\s*\n\s*/g, " ").trim();
  if (n.kind === "heading") lines[n.line] = `${n.marker}${clean}`;
  else lines[n.line] = `${n.marker}${clean}`;
  return join(lines);
}

export function addChild(doc: MapDoc, id: string, text: string): EditResult | null {
  const n = doc.byId.get(id);
  if (!n) return null;
  const lines = [...doc.lines];
  const at = Math.max(childSlot(doc, n), doc.bodyStart);
  let row: string;
  if (n.kind === "bullet") {
    const kid = n.children.find((c) => c.kind === "bullet");
    const marker = kid ? kid.marker.replace(/^[ \t]*/, "").replace(/\[[xX]\]/, "[ ]") : `${bulletOf(n.marker)} ${n.task ? "[ ] " : ""}`;
    row = `${childIndentOf(n, lines)}${marker}${text}`;
  } else {
    const kid = n.children.find((c) => c.kind === "bullet" && c.indent === Math.min(...n.children.filter((x) => x.kind === "bullet").map((x) => x.indent)));
    row = `${kid ? /^[ \t]*/.exec(lines[kid.line])![0] + kid.marker.replace(/^[ \t]*/, "").replace(/\[[xX]\] /, "[ ] ") : "- "}${text}`;
  }
  const insert = [row];
  // A list right under a heading line reads better with a blank line between.
  if (n.kind === "heading" && at === n.line + 1) insert.unshift("");
  if (n.kind === "root" && at > doc.bodyStart && lines[at - 1]?.trim() && !BULLET.test(lines[at - 1])) insert.unshift("");
  if (at < lines.length && lines[at]?.trim() && HEADING.test(lines[at])) insert.push("");
  lines.splice(at, 0, ...insert);
  return { content: join(lines), line: at + insert.indexOf(row) };
}

export function addSibling(doc: MapDoc, id: string, text: string): EditResult | null {
  const n = doc.byId.get(id);
  if (!n || n.kind === "root") return null;
  const lines = [...doc.lines];
  if (n.kind === "bullet") {
    const indent = /^[ \t]*/.exec(lines[n.line])![0];
    const row = `${indent}${bulletOf(n.marker)} ${n.task ? "[ ] " : ""}${text}`;
    lines.splice(n.end + 1, 0, row);
    return { content: join(lines), line: n.end + 1 };
  }
  const head = `${"#".repeat(n.level)} ${text}`;
  const insert = ["", head];
  if (n.end + 1 < lines.length && lines[n.end + 1]?.trim()) insert.push("");
  lines.splice(n.end + 1, 0, ...insert);
  return { content: join(lines), line: n.end + 2 };
}

export function removeNode(doc: MapDoc, id: string): string | null {
  const n = doc.byId.get(id);
  if (!n || n.kind === "root") return null;
  const lines = [...doc.lines];
  let count = n.end - n.line + 1;
  // Drop one blank line left behind by a removed section.
  if (n.kind === "heading" && n.line > 0 && !lines[n.line - 1]?.trim() && !lines[n.end + 1]?.trim()) count++;
  lines.splice(n.line, count);
  return join(lines);
}

export function toggleTask(doc: MapDoc, id: string): string | null {
  const n = doc.byId.get(id);
  if (!n?.task) return null;
  const lines = [...doc.lines];
  lines[n.line] = lines[n.line].replace(/\[[ xX]\]/, n.done ? "[ ]" : "[x]");
  return join(lines);
}

/** True when `target` is `n` or inside n's branch. */
export function isInside(n: MapNode, target: MapNode): boolean {
  for (let p: MapNode | undefined = target; p; p = p.parent) if (p === n) return true;
  return false;
}

/**
 * Move a list item (with its branch) to become the last child of `targetId`,
 * or to sit just before or after it. Headings cannot be moved this way.
 */
export function moveNode(doc: MapDoc, id: string, targetId: string, where: "child" | "before" | "after", title: string): EditResult | null {
  const n = doc.byId.get(id);
  const target = doc.byId.get(targetId);
  if (!n || !target || n.kind !== "bullet" || isInside(n, target)) return null;
  if (where !== "child" && target.kind !== "bullet") return null;
  const block = doc.lines.slice(n.line, n.end + 1);
  const from = columns(/^[ \t]*/.exec(block[0])![0]);
  const rest = [...doc.lines];
  rest.splice(n.line, block.length);
  const shift = (l: number) => (l > n.end ? l - block.length : l);
  const doc2 = parseMap(join(rest), title);
  const t2 = targetId === "root" ? doc2.root : doc2.byId.get(`${target.kind === "heading" ? "h" : "l"}-${shift(target.line)}`);
  if (!t2) return null;
  let at: number, indent: string;
  if (where === "child") {
    at = Math.max(childSlot(doc2, t2), doc2.bodyStart);
    indent = t2.kind === "bullet" ? childIndentOf(t2, doc2.lines) : (() => { const k = t2.children.find((c) => c.kind === "bullet"); return k ? /^[ \t]*/.exec(doc2.lines[k.line])![0] : ""; })();
  } else {
    at = where === "before" ? t2.line : t2.end + 1;
    indent = /^[ \t]*/.exec(doc2.lines[t2.line])![0];
  }
  const delta = columns(indent) - from;
  const moved = block.map((l, i) => {
    if (!l.trim()) return l;
    const ws = /^[ \t]*/.exec(l)![0];
    if (i === 0) return indent + l.slice(ws.length);
    const col = Math.max(0, columns(ws) + delta);
    return (indent.includes("\t") ? "\t".repeat(Math.floor(col / 4)) + " ".repeat(col % 4) : " ".repeat(col)) + l.slice(ws.length);
  });
  const lines = [...doc2.lines];
  if (where === "child" && t2.kind === "heading" && at === t2.line + 1) { lines.splice(at, 0, ""); at++; }
  lines.splice(at, 0, ...moved);
  return { content: join(lines), line: at };
}

/** The map as a plain outline: "# Title" and a nested list. */
export function mapToMarkdown(root: MapNode): string {
  const out = [`# ${root.text}`, ""];
  const walk = (n: MapNode, depth: number) => {
    for (const c of n.children) {
      out.push(`${"  ".repeat(depth)}- ${c.task ? (c.done ? "[x] " : "[ ] ") : ""}${c.raw}`);
      walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return out.join("\n") + "\n";
}
