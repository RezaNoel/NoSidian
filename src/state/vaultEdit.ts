// Vault-wide edits the person starts: rename a tag or a property, convert old property names.
import { t } from "../i18n";
import { modernProps, renamePropIn, renameTagIn } from "../lib/vaultEdit";
import { announce } from "../a11y/announcer";
import { loadAllNotes } from "./corpus";
import { propOptions, propTypes } from "./propOptions";
import { propLooks } from "./propLooks";
import { askConfirm, askText, toast } from "./ui";
import { bumpIndex, contents, markdownPaths, setContent } from "./vault";

/** Work out a change for every note, then show how many notes it touches before writing. */
async function editAll(change: (src: string) => string, title: string, button: string): Promise<boolean> {
  await loadAllNotes();
  const list: [string, string][] = [];
  for (const path of markdownPaths()) {
    const src = contents[path];
    if (src === undefined) continue;
    const next = change(src);
    if (next !== src) list.push([path, next]);
  }
  if (!list.length) { toast(t("vault-edit-none")); return false; }
  const names = list.slice(0, 8).map(([p]) => p.replace(/\.md$/i, ""));
  if (list.length > 8) names.push("…");
  if (!(await askConfirm(title, t("vault-edit-count", { count: list.length }), button, false, names))) return false;
  // Notes may have changed while the question was open.
  for (const [path] of list) { const src = contents[path]; if (src !== undefined) setContent(path, change(src)); }
  bumpIndex(1200);
  const done = t("vault-edit-done", { count: list.length });
  toast(done);
  announce(done);
  return true;
}

export async function renameTag(tag: string): Promise<void> {
  const raw = await askText(t("tag-rename"), tag, t("action-rename"));
  const to = raw?.trim().replace(/^#/, "").replace(/\s+/g, "-").replace(/[^\p{L}\p{N}\p{M}_/-]/gu, "").replace(/^\/+|\/+$/g, "");
  if (!to || to === tag) return;
  await editAll((src) => renameTagIn(src, tag, to), t("tag-rename-title", { tag: `#${tag}`, name: `#${to}` }), t("action-rename"));
}

export async function renameProp(key: string): Promise<void> {
  const to = (await askText(t("prop-rename"), key, t("action-rename")))?.trim();
  if (!to || to === key) return;
  if (!(await editAll((src) => renamePropIn(src, key, to), t("prop-rename-title", { name: key, title: to }), t("action-rename")))) return;
  // Its type, options and icon go along.
  for (const doc of [propTypes, propOptions, propLooks]) (doc as typeof propTypes).update((m) => { if (m[key] !== undefined && m[to] === undefined) m[to] = m[key]; delete m[key]; });
}

export const convertOldProps = (): Promise<boolean> => editAll(modernProps, t("props-convert"), t("action-convert"));
