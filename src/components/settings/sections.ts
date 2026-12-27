// How settings are laid out: the categories in the side list, the sections
// each one holds, and the subheadings inside a section.
//
// A section (TabId) is a group of related entries in entries.tsx. A category
// is one item in the side list. Sections with many options get their own
// category; small sections that share a topic sit together in one category,
// each under its own heading.
//
// To add settings:
// - A new section: add its id to TabId in entries.tsx, its `stab-<id>` label
//   to every locale, then either give it its own category below or add it to
//   the `sections` of the category whose topic it shares.
// - Subheadings inside a section: add a group to SECTION_GROUPS, listing the
//   first message key of each entry it holds (or set `group` on the entry).
import { Blocks, Cloud, CalendarDays, Code2, FileText, FolderTree, GraduationCap, Keyboard, Palette, PersonStanding, User } from "lucide-solid";
import type { MessageKey } from "../../i18n";
import type { TabId } from "./entries";

export type CategoryId =
  | "appearance" | "editor" | "files" | "sync" | "hotkeys" | "features" | "dates" | "you" | "access" | "advanced" | "learn";

export interface Category {
  id: CategoryId;
  icon: typeof User;
  label: MessageKey;
  /** In display order. A heading is shown for each section only when there are two or more. */
  sections: { id: TabId; heading: MessageKey }[];
}

/** Ordered by how often people open them: looks and writing first, rare and technical last. */
export const CATEGORIES: Category[] = [
  { id: "appearance", icon: Palette, label: "stab-appearance", sections: [{ id: "appearance", heading: "stab-appearance" }, { id: "bars", heading: "stab-bars" }] },
  { id: "editor", icon: FileText, label: "stab-editor", sections: [{ id: "editor", heading: "stab-editor" }] },
  {
    id: "files", icon: FolderTree, label: "scat-files", sections: [
      { id: "files", heading: "stab-files" },
      { id: "templates", heading: "stab-templates" },
      { id: "organize", heading: "stab-organize" },
      { id: "vault", heading: "stab-vault" },
    ],
  },
  { id: "sync", icon: Cloud, label: "stab-sync", sections: [{ id: "sync", heading: "stab-sync" }] },
  { id: "hotkeys", icon: Keyboard, label: "stab-hotkeys", sections: [{ id: "hotkeys", heading: "stab-hotkeys" }] },
  {
    id: "features", icon: Blocks, label: "stab-features", sections: [
      { id: "features", heading: "sgrp-modules" },
      { id: "community", heading: "stab-community" },
      { id: "companion", heading: "stab-companion" },
    ],
  },
  {
    id: "dates", icon: CalendarDays, label: "stab-calendar", sections: [
      { id: "daily", heading: "stab-daily" },
      { id: "calendar", heading: "sgrp-calendar" },
    ],
  },
  { id: "you", icon: User, label: "stab-you", sections: [{ id: "you", heading: "stab-you" }] },
  { id: "access", icon: PersonStanding, label: "stab-access", sections: [{ id: "access", heading: "stab-access" }] },
  {
    id: "advanced", icon: Code2, label: "stab-advanced", sections: [
      { id: "advanced", heading: "sgrp-developer" },
      { id: "ai", heading: "stab-ai" },
    ],
  },
  { id: "learn", icon: GraduationCap, label: "stab-learn", sections: [{ id: "learn", heading: "stab-learn" }] },
];

export interface Group { heading: MessageKey; keys: MessageKey[] }

/** Subheadings inside the larger sections. Entries are matched by their first message key. */
export const SECTION_GROUPS: Partial<Record<TabId, Group[]>> = {
  appearance: [
    { heading: "sgrp-theme", keys: ["field-theme", "ob-theme", "field-accent"] },
    { heading: "sgrp-text", keys: ["field-ui-font", "type-style", "field-ui-font-size"] },
    { heading: "sgrp-layout", keys: ["field-radius", "field-density", "focus-profile", "start-buttons", "shell-status-bar-label", "banner-title"] },
    { heading: "sgrp-effects", keys: ["field-low-power", "field-glass-blur", "field-glass-opacity", "field-ambient-mesh", "music-overlay-setting"] },
  ],
  editor: [
    { heading: "sgrp-view", keys: ["editor-default-mode", "pref-live-preview", "pref-scroll-sync", "pref-fold-headings", "pref-format-bar", "pref-show-properties", "pref-props-reader", "editor-line-numbers"] },
    { heading: "sgrp-text", keys: ["editor-typeface", "editor-font-size", "pref-wheel-zoom", "pref-code-font", "editor-line-height", "editor-readable", "pref-direction"] },
    { heading: "sgrp-typing", keys: ["editor-autopair", "editor-spellcheck", "spell-langs", "pref-paste-html", "editor-strict-breaks", "editor-tab-size", "pref-indent-tabs", "pref-indent-guides", "pref-vim"] },
    { heading: "sgrp-embeds", keys: ["pref-youtube-style", "pref-link-style", "pref-link-format", "pref-wikilinks", "pref-update-links"] },
    { heading: "sgrp-selection", keys: ["selcard-settings"] },
  ],
  you: [
    { heading: "sgrp-profile", keys: ["personal-name", "personal-birthday", "personal-dates", "field-language"] },
    { heading: "sgrp-startup", keys: ["pref-keep-tabs", "startup-screen", "personal-startup-sound", "personal-greet"] },
    { heading: "sgrp-sounds", keys: ["pref-ui-sounds", "update-check-title"] },
  ],
};

const SECTION_CATEGORY = new Map<string, Category>(CATEGORIES.flatMap((c) => c.sections.map((s) => [s.id, c] as const)));

/** The category that holds a section (or the category with that id). */
export function categoryOf(id: TabId | CategoryId): Category {
  return SECTION_CATEGORY.get(id) ?? CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
}
