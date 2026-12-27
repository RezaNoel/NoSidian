// After a rename or a move: point the links of the whole vault at the new place.
import { batch } from "solid-js";
import { t } from "../i18n";
import { linkAliases } from "../lib/markdown";
import { lookup, relinkCanvas, relinkText, type FileSet } from "../lib/relink";
import { pref } from "./prefs";
import { toast } from "./ui";
import { contents, ensureLoadedMany, markdownPaths, setContent, tree, vault } from "./vault";

/** The vault's files right now; take it before the move. */
export function fileSet(): FileSet {
  return {
    notes: markdownPaths(),
    files: [...tree.notes.filter((n) => n.kind !== "markdown").map((n) => n.path), ...(tree.files ?? []).map((f) => f.path)],
    aliases: linkAliases(),
  };
}

/** Rewrite links after files moved; returns how many notes and canvases changed. */
export async function relinkVault(was: FileSet, move: (p: string) => string): Promise<number> {
  if (!pref("autoUpdateLinks")) return 0;
  const root = vault()?.root;
  const now = fileSet();
  const before = lookup(was);
  const after = lookup({ ...now, aliases: new Map([...was.aliases].map(([name, p]) => [name, move(p)])) });
  const old = new Map([...was.notes, ...was.files].map((p) => [move(p), p]));
  const paths = [...now.notes, ...now.files.filter((p) => /\.canvas$/i.test(p))];
  await ensureLoadedMany(paths);
  if (vault()?.root !== root) return 0;
  let count = 0;
  batch(() => {
    for (const p of paths) {
      const src = contents[p];
      if (!src) continue;
      const next = (/\.canvas$/i.test(p) ? relinkCanvas : relinkText)(src, old.get(p) ?? p, p, before, after, move);
      if (next !== src) { setContent(p, next); count++; }
    }
  });
  if (count) toast(t("links-updated", { count }));
  return count;
}
