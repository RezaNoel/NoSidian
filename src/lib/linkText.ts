// How a link to a file is written: the shortest name that is still clear, a
// path from the note's own folder, or the full path in the vault.
import { folderOf, joinPath } from "./markdown";

export type LinkFormat = "shortest" | "relative" | "absolute";

const isNote = (p: string) => /\.md$/i.test(p);

/** `to` as seen from a folder: `../Other/Note.md`. */
export function relativePath(folder: string, to: string): string {
  const a = folder ? folder.split("/") : [];
  const b = to.split("/");
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/");
}

const isRelative = (target: string) => /^\.\.?\//.test(target);

/** A wikilink target that starts with `./` or `../`, as a path from the top of the vault. */
export const fromTop = (target: string, from: string): string => (isRelative(target) ? joinPath(folderOf(from), target) ?? target : target);

/** The path part of a link from the note `from` to the file `to`; `files` are all files of the vault. */
export function linkPath(to: string, from: string, format: LinkFormat, files: string[]): string {
  const name = to.split("/").pop()!;
  const lower = name.toLowerCase();
  const alone = () => files.filter((p) => p.toLowerCase().endsWith(lower) && p.split("/").pop()!.toLowerCase() === lower).length <= 1;
  if (format === "absolute") return to;
  if (format === "shortest") return alone() ? name : to;
  const rel = relativePath(folderOf(from), to);
  // A path that starts with a folder name also reads as one from the top of the vault.
  return rel.startsWith("../") || (rel.includes("/") ? rel === to : alone()) ? rel : `./${rel}`;
}

/** Letters a link's `#heading` cannot have. */
export const headingFrag = (text: string): string =>
  text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a: string, b?: string) => b ?? a).replace(/%%|[[\]#|^\\]/g, " ").replace(/\s+/g, " ").trim();

export interface LinkParts { path: string; frag?: string; label?: string; embed?: boolean; wiki: boolean }

/** The link itself, as a wikilink or a Markdown link. */
export function writeLink({ path, frag, label, embed, wiki }: LinkParts): string {
  const hash = frag ? `#${frag}` : "";
  const bang = embed ? "!" : "";
  if (wiki) return `${bang}[[${isNote(path) ? path.replace(/\.md$/i, "") : path}${hash}${label ? `|${label}` : ""}]]`;
  const enc = (s: string) => s.replace(/[\s%?<>\\()]/g, (c) => (c === "(" ? "%28" : c === ")" ? "%29" : encodeURIComponent(c)));
  const text = label ?? ([path.split("/").pop()!.replace(/\.md$/i, ""), frag?.replace(/^\^/, "")].filter(Boolean).join(" › "));
  return `${bang}[${embed && !isNote(path) ? label ?? "" : text.replace(/[[\]]/g, "")}](${enc(path).replace(/#/g, "%23")}${enc(hash)})`;
}
