// What every importer works with: files in, notes and attachments out.
import { propLine } from "../yamlBlocks";

export interface InFile { path: string; bytes: Uint8Array }
export interface OutNote { path: string; text: string }
export interface Imported {
  notes: OutNote[];
  files: InFile[];
  /** Files that could not be read or have no place in a vault. */
  skipped: string[];
}
export type Importer = (files: InFile[]) => Promise<Imported>;

const utf8 = new TextDecoder();
export const textOf = (f: InFile): string => utf8.decode(f.bytes).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
export const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
export const folderOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const stemOf = (path: string): string => nameOf(path).replace(/\.[^./]+$/, "");
export const extOf = (path: string): string => (/\.([^./]+)$/.exec(nameOf(path))?.[1] ?? "").toLowerCase();
export const inside = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);

/** A name every system can store and a link can hold. */
export function safeName(name: string, fallback = "Untitled"): string {
  const clean = name.replace(/[\\/:*?"<>|#^[\]\x00-\x1f]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|[. ]+$/g, "");
  return [...clean].slice(0, 120).join("").trim() || fallback;
}
export const safePath = (path: string): string => path.split("/").filter((x) => x && x !== "." && x !== "..").map((x) => safeName(x)).join("/");

/** Gives each path once: a taken one gets a number. */
export function freePaths(): (path: string) => string {
  const taken = new Set<string>();
  return (path) => {
    const m = /^(.*?)(\.[^./]+)?$/.exec(path)!;
    let out = path;
    for (let i = 2; taken.has(out.toLowerCase()); i++) out = `${m[1]} ${i}${m[2] ?? ""}`;
    taken.add(out.toLowerCase());
    return out;
  };
}

/** Front matter with the properties that have a value. */
export function withFront(props: Record<string, string | string[] | undefined>, body: string): string {
  const lines = Object.entries(props).flatMap(([k, v]) => (v === undefined || !v.length ? [] : [propLine(k, v)]));
  return lines.length ? `---\n${lines.join("\n")}\n---\n${body}` : body;
}

export const tagName = (s: string): string => s.trim().replace(/^#/, "").replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_/-]/gu, "");
export const isoTime = (ms: number): string => { const d = new Date(ms); return Number.isNaN(+d) ? "" : new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

/** A path written in a note at `from`, as a path in the export. */
export function resolveFrom(from: string, link: string): string {
  let to = link;
  try { to = decodeURIComponent(link); } catch { /* keep as written */ }
  const out = folderOf(from).split("/").filter(Boolean);
  for (const x of to.split("/")) { if (x === "..") out.pop(); else if (x && x !== ".") out.push(x); }
  return out.join("/");
}

const MEDIA = /\.(png|jpe?g|gif|webp|svg|bmp|avif|mp3|wav|ogg|m4a|flac|mp4|m4v|webm|pdf)$/i;
const wiki = (path: string, label: string, embed: boolean) => {
  const target = path.replace(/\.md$/i, "");
  return `${embed ? "!" : ""}[[${target}${!embed && label && label !== nameOf(target) ? `|${label.replace(/[[\]|]/g, " ")}` : ""}]]`;
};

/** Point the Markdown links and pictures of a note at where their files went. `place` gives the new path of an old one. */
export function relink(text: string, from: string, place: (old: string) => string | undefined): string {
  let fence = false;
  return text.split("\n").map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return line; }
    if (fence) return line;
    return line.replace(/(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(<?([^)<>\s]+(?:\([^)\s]*\)[^)<>\s]*)*|[^<>]*?)>?(?:\s+"[^"]*")?\)/g, (all, bang: string, label: string, url: string) => {
      if (!url || /^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(url)) return all;
      const [file, frag] = url.split("#");
      const to = place(resolveFrom(from, file));
      if (!to) return all;
      const embed = !!bang || (MEDIA.test(to) && !/\.pdf$/i.test(to));
      return frag && !embed ? `[[${to.replace(/\.md$/i, "")}#${frag}|${label}]]` : wiki(to, label, embed);
    });
  }).join("\n");
}

export async function unzip(bytes: Uint8Array): Promise<InFile[]> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes);
  const out: InFile[] = [];
  for (const f of Object.values(zip.files)) {
    if (f.dir || /(^|\/)(__MACOSX\/|\.DS_Store$|\._)/.test(f.name)) continue;
    const data = await f.async("uint8array");
    // Notion puts zips in its zip.
    if (/\.(zip|textpack)$/i.test(f.name)) out.push(...(await unzip(data)).map((x) => ({ ...x, path: inside(/\.textpack$/i.test(f.name) ? f.name.replace(/pack$/i, "bundle") : folderOf(f.name), x.path) })));
    else out.push({ path: f.name.replace(/\\/g, "/"), bytes: data });
  }
  return out;
}

export const base64Bytes = (s: string): Uint8Array => Uint8Array.from(atob(s.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
export const latin = (b: Uint8Array): string => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s; };
