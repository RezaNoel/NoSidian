// The vault as rows for bases: every file with its properties, tags and
// links. What a note holds is worked out once per version of its text.
import { createMemo, createRoot } from "solid-js";
import { parse as parseYaml } from "yaml";
import type { Note } from "../core/types";
import { fromYaml, LinkV, type FileInfo, type Host, type Obj } from "../core/bases/values";
import { locale } from "../i18n";
import { parseProps } from "../lib/frontmatter";
import { folderOf, linkAliases, resolveLink, splitFrontMatter } from "../lib/markdown";
import { stripCode } from "../lib/markdown";
import { relativeTime } from "../lib/tree";
import { corpus } from "./corpus";
import { propTypes } from "./propOptions";
import { tree } from "./vault";

const YAML_NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
const plain = (s: string): unknown => (s === "" || /^(null|~)$/i.test(s) ? null : /^(true|false)$/i.test(s) ? /^t/i.test(s) : YAML_NUMBER.test(s) ? Number(s) : s);

function propsOf(content: string, path: string): Obj {
  const props = parseProps(content);
  let raw: Record<string, unknown> | null = null;
  // Nested values need a real YAML reader; plain ones, nearly all of them, do not.
  if (props.some((p) => p.complex)) try { raw = parseYaml(splitFrontMatter(content)[0]) as Record<string, unknown>; } catch { /* read line by line below */ }
  return Object.fromEntries(props.map((p) => {
    const v = p.complex && raw && typeof raw === "object" && p.key in raw ? raw[p.key] : Array.isArray(p.value) ? p.value.map(plain) : propTypes.state[p.key] === "text" ? p.value || null : plain(p.value);
    // `tags: a, b` is a list too.
    return [p.key, fromYaml(/^tags?$/i.test(p.key) && typeof v === "string" ? v.split(/[,\s]+/).filter(Boolean) : v, path, p.key)];
  }));
}

interface Facts { props: Obj; tags: string[]; links: LinkV[]; embeds: LinkV[] }
const facts = new WeakMap<Note, Facts>();
function factsOf(n: Note): Facts {
  let f = facts.get(n);
  if (f) return f;
  const props = propsOf(n.content, n.path);
  const [fm, body] = splitFrontMatter(n.content);
  const text = stripCode(body);
  const tags = new Map<string, string>();
  const tag = (x: string) => { const s = x.replace(/^#/, "").trim(); if (s && !tags.has(s.toLowerCase())) tags.set(s.toLowerCase(), s); };
  for (const [k, v] of Object.entries(props)) if (/^tags?$/i.test(k) && Array.isArray(v)) for (const x of v) tag(x && typeof x === "object" && "name" in x ? String(x.name) : String(x ?? ""));
  for (const m of text.matchAll(/(?:^|\s)#([\p{L}\p{M}\p{N}_/-]*[\p{L}\p{M}_/-][\p{L}\p{M}\p{N}_/-]*)/gu)) tag(m[1]);
  const links: LinkV[] = [], embeds: LinkV[] = [];
  for (const m of `${fm}\n${text}`.matchAll(/(!?)\[\[([^[\]|\n]+)(?:\|([^[\]\n]*))?\]\]|(!?)\[([^\]\n]*)\]\((?!https?:|mailto:|#)([^)\s]+)\)/g)) {
    let target = (m[2] ?? m[6]).replace(/\\$/, "").trim();
    if (m[6]) try { target = decodeURIComponent(target); } catch { /* as written */ }
    if (!target || /^[a-z][\w+.-]*:/i.test(target)) continue;
    (m[1] || m[4] ? embeds : links).push(new LinkV(target, (m[3] ?? m[5]) || undefined, n.path));
  }
  f = { props, tags: [...tags.values()], links, embeds };
  facts.set(n, f);
  return f;
}

const NONE: Facts = { props: {}, tags: [], links: [], embeds: [] };

function build(): { files: FileInfo[]; host: Host } {
  const notes = new Map(corpus().map((n) => [n.path, n]));
  const metas = [...tree.notes, ...(tree.files ?? [])];
  const exact = new Map<string, string>();
  const byName = new Map<string, string>();
  const known = new Map<string, string | null>();
  for (const m of metas) {
    exact.set(m.path.toLowerCase(), m.path);
    const name = m.path.split("/").pop()!.toLowerCase();
    const old = byName.get(name);
    // The one nearest the top of the vault wins, as when the link is clicked.
    if (!old || m.path.split("/").length < old.split("/").length) byName.set(name, m.path);
  }
  const paths = [...notes.keys()];
  const find = (target: string, from: string): string | null => {
    const t = target.replace(/#.*$/, "").replace(/^\.?\//, "").trim().toLowerCase();
    if (!t) return from || null;
    if (/^\.\.\//.test(t) || (from && t.includes("/"))) {
      const parts = folderOf(from).toLowerCase().split("/").filter(Boolean);
      for (const s of t.split("/")) if (s === "..") parts.pop(); else if (s !== ".") parts.push(s);
      const near = parts.join("/");
      const hit = exact.get(`${near}.md`) ?? exact.get(near);
      if (hit) return hit;
    }
    return exact.get(`${t}.md`) ?? exact.get(t) ?? (t.includes("/") ? resolveLink(target, paths, linkAliases()) : byName.get(`${t}.md`) ?? byName.get(t) ?? linkAliases().get(t) ?? null);
  };
  const host: Host = {
    resolve(target, from) {
      const k = target.includes("/") || !target.replace(/#.*$/, "") ? `${from}\n${target}` : target;
      let r = known.get(k);
      if (r === undefined) known.set(k, (r = find(target, from)));
      return r;
    },
    file: (p) => files().get(p) ?? null,
    relative: (ms) => relativeTime(ms, locale()),
  };
  let back: Map<string, LinkV[]> | null = null;
  const backlinks = (path: string): LinkV[] => {
    if (!back) {
      back = new Map();
      for (const n of notes.values()) {
        const seen = new Set<string>();
        for (const l of [...factsOf(n).links, ...factsOf(n).embeds]) {
          const to = host.resolve(l.target, n.path);
          if (!to || to === n.path || seen.has(to)) continue;
          seen.add(to);
          if (!back.has(to)) back.set(to, []);
          back.get(to)!.push(new LinkV(n.path));
        }
      }
    }
    return back.get(path) ?? [];
  };
  const list = metas.map((m): FileInfo => {
    const name = m.path.split("/").pop()!;
    const dot = name.lastIndexOf(".");
    const n = notes.get(m.path);
    const f = () => (n ? factsOf(n) : NONE);
    return {
      path: m.path, name, basename: dot > 0 ? name.slice(0, dot) : name, folder: folderOf(m.path), ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : "",
      size: m.size, ctime: m.created || m.modified, mtime: m.modified,
      get props() { return f().props; }, get tags() { return f().tags; }, get links() { return f().links; }, get embeds() { return f().embeds; },
      backlinks: () => backlinks(m.path),
    };
  });
  let map: Map<string, FileInfo> | null = null;
  const files = () => (map ??= new Map(list.map((f) => [f.path, f])));
  return { files: list, host };
}

/** Every file of the vault, with a way to follow links between them. Follows edits after a pause in typing. */
export const baseVault = createRoot(() => createMemo(build, { files: [], host: { resolve: () => null, file: () => null, relative: () => "" } }));
export const fileInfo = (path: string): FileInfo | null => baseVault().host.file(path);

/** Note properties used in the vault, most used first. */
export const noteProps = createRoot(() => createMemo(() => {
  const count = new Map<string, number>();
  for (const f of baseVault().files) for (const k of Object.keys(f.props)) count.set(k, (count.get(k) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
}));
