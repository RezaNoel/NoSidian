// Tools for settling sync conflicts: find conflict copies, compare two
// versions line by line, and build the final text from the parts chosen
// (one version, both, a pick per change, or all versions one after another).

/** `Name (conflict 2026-11-28 2040 Android).md` → where it came from. */
export interface ConflictCopy { path: string; original: string; when: string; device: string }

const COPY = /^(.*) \(conflict (\d{4}-\d{2}-\d{2}) (\d{2})(\d{2}) ([^)]*?)(?: (\d+))?\)(\.[^./]+)?$/;

export function parseConflictPath(path: string): ConflictCopy | null {
  const slash = path.lastIndexOf("/");
  const dir = slash >= 0 ? path.slice(0, slash + 1) : "";
  const m = path.slice(slash + 1).match(COPY);
  if (!m) return null;
  const [, stem, day, hh, mm, device, , ext = ""] = m;
  return { path, original: `${dir}${stem}${ext}`, when: `${day} ${hh}:${mm}`, device: device.trim() };
}

/** Conflict copies grouped by the file they belong to. */
export function groupConflicts(paths: string[]): { original: string; copies: ConflictCopy[] }[] {
  const by = new Map<string, ConflictCopy[]>();
  for (const p of paths) {
    const c = parseConflictPath(p);
    if (!c) continue;
    const list = by.get(c.original) ?? [];
    list.push(c);
    by.set(c.original, list);
  }
  return [...by.entries()].map(([original, copies]) => ({ original, copies: copies.sort((a, b) => a.when.localeCompare(b.when)) }));
}

// ---------- Line diff ----------

export type Segment =
  | { kind: "same"; lines: string[] }
  | { kind: "change"; ours: string[]; theirs: string[] };

const LIMIT = 4_000_000;

/** Line diff of `a` (ours) against `b` (theirs): unchanged runs and changed blocks. */
export function diffLines(a: string, b: string): Segment[] {
  const A = a.split("\n");
  const B = b.split("\n");
  // Trim the common start and end first; most conflicts touch a small part.
  let start = 0;
  while (start < A.length && start < B.length && A[start] === B[start]) start++;
  let endA = A.length;
  let endB = B.length;
  while (endA > start && endB > start && A[endA - 1] === B[endB - 1]) { endA--; endB--; }
  const out: Segment[] = [];
  const push = (s: Segment) => {
    const last = out[out.length - 1];
    if (s.kind === "same") {
      if (!s.lines.length) return;
      if (last?.kind === "same") last.lines.push(...s.lines); else out.push(s);
    } else {
      if (!s.ours.length && !s.theirs.length) return;
      if (last?.kind === "change") { last.ours.push(...s.ours); last.theirs.push(...s.theirs); } else out.push(s);
    }
  };
  push({ kind: "same", lines: A.slice(0, start) });
  const a2 = A.slice(start, endA);
  const b2 = B.slice(start, endB);
  if (a2.length * b2.length > LIMIT) {
    push({ kind: "change", ours: a2, theirs: b2 });
  } else {
    // Longest common subsequence table, then walk it.
    const n = a2.length;
    const m = b2.length;
    const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a2[i] === b2[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a2[i] === b2[j]) { push({ kind: "same", lines: [a2[i]] }); i++; j++; }
      else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { push({ kind: "change", ours: [], theirs: [b2[j]] }); j++; }
      else { push({ kind: "change", ours: [a2[i]], theirs: [] }); i++; }
    }
  }
  push({ kind: "same", lines: A.slice(endA) });
  return out;
}

interface Hunk { start: number; end: number; lines: string[] }
/** Changed runs of `next` against `base`, as line ranges of the base. */
function hunks(base: string, next: string): Hunk[] {
  const out: Hunk[] = [];
  let at = 0;
  for (const s of diffLines(base, next)) {
    if (s.kind === "same") { at += s.lines.length; continue; }
    out.push({ start: at, end: at + s.ours.length, lines: s.theirs });
    at += s.ours.length;
  }
  return out;
}

/**
 * Both sets of changes made to `base`, together. Null when they touch the same
 * or neighbouring lines, where only a person can tell what the text should be.
 */
export function merge3(base: string, ours: string, theirs: string): string | null {
  if (ours === theirs || base === theirs) return ours;
  if (base === ours) return theirs;
  // The editor writes plain line ends, other apps may not.
  if (/\r\n/.test(base + ours + theirs)) return merge3Lines(...([base, ours, theirs].map((x) => x.replace(/\r\n/g, "\n")) as [string, string, string]));
  return merge3Lines(base, ours, theirs);
}

function merge3Lines(base: string, ours: string, theirs: string): string | null {
  const lines = base.split("\n");
  const a = hunks(base, ours);
  const b = hunks(base, theirs);
  const out: string[] = [];
  let at = 0;
  const put = (h: Hunk) => { out.push(...lines.slice(at, h.start), ...h.lines); at = h.end; };
  while (a.length || b.length) {
    const [x, y] = [a[0], b[0]];
    if (x && y && x.start <= y.end && y.start <= x.end) {
      if (x.start !== y.start || x.end !== y.end || x.lines.join("\n") !== y.lines.join("\n")) return null;
      put(x); a.shift(); b.shift();
    } else if (!y || (x && x.start < y.start)) put(a.shift()!);
    else put(b.shift()!);
  }
  return [...out, ...lines.slice(at)].join("\n");
}

/** For each changed block: keep ours, theirs, both (either order) or neither. */
export type Pick = "ours" | "theirs" | "both" | "both-theirs-first" | "none";

/** The text that results from `segs` with one pick per changed block (missing picks keep ours). */
export function applyPicks(segs: Segment[], picks: Pick[]): string {
  const lines: string[] = [];
  let c = 0;
  for (const s of segs) {
    if (s.kind === "same") { lines.push(...s.lines); continue; }
    const p = picks[c++] ?? "ours";
    if (p === "ours") lines.push(...s.ours);
    else if (p === "theirs") lines.push(...s.theirs);
    else if (p === "both") lines.push(...s.ours, ...s.theirs);
    else if (p === "both-theirs-first") lines.push(...s.theirs, ...s.ours);
  }
  return lines.join("\n");
}

export const changeCount = (segs: Segment[]) => segs.filter((s) => s.kind === "change").length;

/** Strip a leading YAML front matter block; returns [front matter, body]. */
function splitFront(text: string): [string, string] {
  const m = text.match(/^---\n[\s\S]*?\n---\n?/);
  return m ? [m[0], text.slice(m[0].length)] : ["", text];
}

/**
 * All versions one after another, in the given order. The first version's
 * front matter is kept once; with `headings`, each part starts with its label.
 */
export function joinVersions(versions: { label: string; text: string }[], headings: boolean): string {
  if (!versions.length) return "";
  const [front] = splitFront(versions[0].text);
  const parts = versions.map((v) => {
    const body = splitFront(v.text)[1].replace(/^\n+|\s+$/g, "");
    return headings ? `## ${v.label}\n\n${body}` : body;
  });
  return `${front}${parts.join(headings ? "\n\n" : "\n\n---\n\n")}\n`;
}
