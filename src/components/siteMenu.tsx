// "Add to site" items for the right-click menus of notes and folders. They
// show only while the personal site is on, and match how it picks notes:
// marked notes get add/remove, folder mode lets a folder become the site.
import { Globe } from "lucide-solid";
import type { MenuItem } from "./ContextMenu";
import { t } from "../i18n";
import { enabledModules } from "../state/modules";
import { settings } from "../state/settings";
import { isMarked, setPublished, siteConfig, updateSite } from "../state/siteDoc";
import { ensureLoadedMany } from "../state/vault";
import { toast } from "../state/ui";

const siteOn = () => enabledModules(settings.experienceLevel, settings.moduleOverrides).has("personal-site");

export function siteMenuItems(path: string, kind: "markdown" | "folder" | string): MenuItem[] {
  if (!siteOn()) return [];
  const sel = siteConfig().selection;
  if (kind === "markdown" && /\.md$/i.test(path) && sel.mode === "marked") {
    const on = isMarked(path);
    if (on === null) void ensureLoadedMany([path]);
    return [{
      label: on ? t("site-note-unpublish") : t("site-note-publish"), icon: <Globe />, sep: true,
      run: async () => {
        await ensureLoadedMany([path]);
        const now = isMarked(path) ?? false;
        // The label was a guess while the note was not loaded: adding twice is a no-op.
        const next = on === null ? true : !now;
        if (now === next) { toast(t("site-note-already")); return; }
        await setPublished(path, next);
        toast(next ? t("site-note-on") : t("site-note-off"));
      },
    }];
  }
  if (kind === "folder" && sel.mode === "folder") {
    const current = sel.folder.replace(/^\/+|\/+$/g, "") === path;
    return [{
      label: current ? t("site-folder-is-site") : t("site-folder-use"), icon: <Globe />, sep: true, mark: current,
      run: () => { if (!current) { updateSite((c) => { c.selection.folder = path; }); toast(t("site-folder-set")); } },
    }];
  }
  return [];
}
