// The quick note: a small sheet to write something down without leaving what
// is open. Text, links and files shared from other apps land in it too.
import { createSignal } from "solid-js";
import { t } from "../i18n";
import { quickName, sharedText } from "../core/quickNote";
import { addToNote } from "../lib/addText";
import { backend } from "../backend";
import { openDailyNote } from "./daily";
import { attachFolder, attachmentMarkdown, copyDroppedFiles } from "./dropFiles";
import { pref, setPref } from "./prefs";
import { startRecording } from "./recorder";
import { toast } from "./ui";
import { contents, createNote, ensureLoaded, freeName, openNote, refresh, setContent, tree } from "./vault";

/** A file waiting to be put in the note: picked here, or copied aside by Android's share menu. */
export interface QuickFile { name: string; file?: File; path?: string }
export interface Draft { text: string; files: QuickFile[]; shared: boolean }

const [draft, setDraft] = createSignal<Draft | null>(null);
export { draft };
export const closeQuickNote = () => {
  if (draft()?.files.some((f) => f.path)) dropShared();
  setDraft(null);
};
export const openQuickNote = (d: Partial<Draft> = {}) => setDraft({ text: "", files: [], shared: false, ...d });

/** Files Android copied aside are not needed any more. */
let dropShared = () => {};
export const onSharedDone = (fn: () => void) => { dropShared = fn; };

export function takeShared(s: { text?: string; subject?: string; files?: { name: string; path: string }[] }): void {
  openQuickNote({ text: sharedText({ text: s.text ?? "", subject: s.subject ?? "" }), files: s.files ?? [], shared: true });
}

/** The installed web app: ?share-text=... from the share menu, ?do=quick-note from the icon. */
export async function takeShareAddress(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const act = q.get("do");
  const share = q.has("share-text") || q.has("share-url") || q.has("share-title");
  if (!act && !share) return;
  history.replaceState(null, "", location.pathname + location.hash);
  if (share) takeShared({ subject: q.get("share-title") ?? "", text: [q.get("share-text"), q.get("share-url")].filter(Boolean).join(" ") });
  else if (act === "quick-note" || act === "voice-note" || act === "daily-note" || act === "search") (await import("./commands")).runCommand(act);
}

const folder = () => { const f = pref("newNoteFolder"); return f && f !== "." && tree.folders.includes(f) ? f : undefined; };
const stamp = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`; };

async function saveFiles(files: QuickFile[], near: string): Promise<string> {
  if (!files.length) return "";
  const to = attachFolder(near);
  const paths = files.filter((f) => f.path).map((f) => f.path!);
  const kept = paths.length ? await (await import("@tauri-apps/api/core")).invoke<string[]>("files_import", { sources: paths, folder: to }) : [];
  kept.push(...(await copyDroppedFiles(files.flatMap((f) => (f.file ? [f.file] : [])), to, true)));
  if (kept.length < files.length) throw new Error("files");
  await refresh();
  await (await import("../lib/attachments")).reloadAttachments();
  return attachmentMarkdown(kept, near);
}

/** Put the draft where `to` says ("new", "daily" or "note:<path>"). Returns the note it went to. */
export async function saveQuickNote(text: string, files: QuickFile[], to: string): Promise<string | null> {
  try {
    let path: string | null;
    if (to === "new") {
      const f = folder();
      const name = freeName(f, quickName(text) ?? `${t("quick-title")} ${stamp()}`, ".md");
      const media = await saveFiles(files, f ? `${f}/${name}.md` : `${name}.md`);
      path = await createNote(name, f, `${[text.trim(), media].filter(Boolean).join("\n\n")}\n`, false, true);
    } else {
      path = to === "daily" ? await openDailyNote(new Date(), false) : to.slice(5);
      if (!path || (to !== "daily" && !tree.notes.some((n) => n.path === path))) { toast(t("quick-note-gone"), true); return null; }
      const media = await saveFiles(files, path);
      await ensureLoaded(path);
      setContent(path, addToNote(contents[path] ?? (await backend.read(path)), [text.trim(), media].filter(Boolean).join("\n\n"), { where: "append" }));
    }
    if (!path) return null;
    setPref("quickTo", to);
    return path;
  } catch { toast(t("quick-failed"), true); return null; }
}

/** A new note with a recording that starts right away. */
export async function startVoiceNote(): Promise<void> {
  const path = await createNote(`${t("quick-voice")} ${stamp()}`, folder(), "", false, true);
  if (!path) return;
  openNote(path);
  await startRecording();
}
