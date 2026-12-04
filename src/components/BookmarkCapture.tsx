// Quick capture for bookmarks: paste a link (saved at once) or type an idea,
// with #tags. Shared by the Bookmarks page and its dashboard widget.
import { createSignal } from "solid-js";
import { Bookmark as BookmarkIcon, Plus } from "lucide-solid";
import { t } from "../i18n";
import { urlsIn } from "../core/bookmarks";
import { saveLink, saveText, setDetailsOpen } from "../state/bookmarks";
import { toast } from "../state/ui";

const [openPath, setOpen] = createSignal<string | null>(null);
export { openPath };
export const setOpenPath = (path: string | null) => { setDetailsOpen(path); setOpen(path); };
/** Show one bookmark's details (used by the dashboard widget too). */
export const openBookmark = (path: string) => setOpenPath(path);

/** `#tags` typed in a capture become tags; the rest is the text. */
function splitTags(input: string): { text: string; tags: string[] } {
  const tags: string[] = [];
  const text = input.replace(/(^|\s)#([\p{L}\p{N}_/-]+)/gu, (_, sp: string, tag: string) => { tags.push(tag); return sp; }).replace(/[ \t]{2,}/g, " ").trim();
  return { text, tags: [...new Set(tags)] };
}

/** Save what was typed or pasted: every link in it, or else the text as an idea. */
export async function capture(input: string): Promise<number> {
  const { text, tags } = splitTags(input);
  const links = urlsIn(text);
  if (links.length) {
    const rest = links.reduce((s, u) => s.replace(u, ""), text).trim();
    for (const u of links) await saveLink(u, { tags, notes: links.length === 1 ? rest : "" });
    return links.length;
  }
  if (!text) return 0;
  await saveText(text, tags);
  return 1;
}

export function CaptureBar(props: { compact?: boolean }) {
  const [value, setValue] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const go = async () => {
    if (!value().trim() || busy()) return;
    setBusy(true);
    const n = await capture(value());
    setBusy(false);
    if (n) { setValue(""); toast(t("bm-saved", { count: n })); }
  };
  return (
    <form class="bm-capture" classList={{ compact: props.compact }} onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <BookmarkIcon aria-hidden="true" />
      <input class="input" dir="auto" value={value()} placeholder={t("bm-capture-placeholder")} aria-label={t("bm-capture-placeholder")}
        onInput={(e) => setValue(e.currentTarget.value)}
        onPaste={(e) => {
          // Pasting a lone link saves it right away.
          const text = e.clipboardData?.getData("text") ?? "";
          if (!value().trim() && /^https?:\/\/\S+$/i.test(text.trim())) { e.preventDefault(); setValue(text.trim()); queueMicrotask(() => void go()); }
        }} />
      <button class="btn primary" type="submit" disabled={!value().trim() || busy()}><Plus />{t("bm-save")}</button>
    </form>
  );
}

