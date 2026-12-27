// nosidian:// and obsidian:// addresses. Both read the same way:
// `obsidian://open?vault=Name&file=Note%23Heading`, and the short forms
// `obsidian://vault/Name/Note` and `obsidian:///full/path/to/Note`.
/** Apps whose links open from a note. The desktop app's permissions list the same ones. */
export const APPS = "obsidian|nosidian|zotero|vscode|things|todoist|notion|slack|spotify|steam|tg|zoommtg|msteams|onenote|evernote|logseq|raycast|shortcuts";

export type UriAction = "open" | "new" | "daily" | "unique" | "search" | "choose-vault";
const ACTIONS: UriAction[] = ["open", "new", "daily", "unique", "search", "choose-vault"];

export interface AppUri { action: UriAction; params: Record<string, string> }

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/** `any` also takes actions this app does not know, for plugins that do. */
export function parseAppUri(text: string, any = false): AppUri | null {
  const m = /^(?:nosidian|obsidian):(?:\/\/)?([^?]*)(?:\?([\s\S]*))?$/i.exec(text.trim());
  if (!m) return null;
  const [, place, query = ""] = m;
  const params: Record<string, string> = {};
  for (const part of query.split("&")) {
    if (!part) continue;
    const i = part.indexOf("=");
    // A parameter that is only named ("&append") counts as on.
    params[decode(i < 0 ? part : part.slice(0, i))] = i < 0 ? "true" : decode(part.slice(i + 1));
  }
  if (place.startsWith("/")) return { action: "open", params: { ...params, path: decode(place).replace(/^\/([A-Za-z]:)/, "$1") } };
  const [first, ...rest] = place.replace(/\/+$/, "").split("/");
  if (first.toLowerCase() === "vault" && rest.length) {
    return { action: "open", params: { ...params, vault: decode(rest[0]), ...(rest.length > 1 ? { file: decode(rest.slice(1).join("/")) } : {}) } };
  }
  // Quick capture is a new note to write in.
  const name = (first.toLowerCase() === "capture" ? "new" : first.toLowerCase()) as UriAction;
  return any || ACTIONS.includes(name) ? { action: name, params } : null;
}

/** On unless it says no. */
export const isOn = (v: string | undefined): boolean => v !== undefined && !/^(false|0|no)$/i.test(v);

/** The address that opens a note. */
export const noteUri = (vault: string, path: string): string =>
  `nosidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(path.replace(/\.md$/i, ""))}`;

const same = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");
/** The vault a file on disk lies in (the closest one), and its place there. */
export function vaultOfPath(path: string, vaults: string[]): { root: string; file: string } | null {
  const p = same(path);
  // Windows and macOS do not mind the case of a path.
  const low = /^[a-z]:/i.test(p) ? p.toLowerCase() : p;
  const root = vaults.filter((v) => { const x = `${same(v)}/`; return low.startsWith(/^[a-z]:/i.test(x) ? x.toLowerCase() : x); }).sort((a, b) => b.length - a.length)[0];
  return root ? { root, file: p.slice(same(root).length + 1) } : null;
}
