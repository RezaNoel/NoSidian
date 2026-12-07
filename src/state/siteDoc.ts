// The personal site's settings (`.nosidian/site.json`). Kept apart from the
// builder so menus can read them without loading the site code.
import { createMemo, createRoot } from "solid-js";
import { normalizeSite, type SiteConfig } from "../core/site/config";
import { setProp } from "../lib/frontmatter";
import { vaultDoc } from "./persist";
import { contents, ensureLoadedMany, setContent, vault } from "./vault";

const doc = vaultDoc<SiteConfig>("site", () => ({ ...normalizeSite({}), title: "" }));

const config = createRoot(() => createMemo(() => normalizeSite(JSON.parse(JSON.stringify(doc.state)), vault()?.meta.name)));

export const siteConfig = config;
export const siteReady = doc.ready;

export function updateSite(fn: (c: SiteConfig) => void): void {
  const next = JSON.parse(JSON.stringify(config())) as SiteConfig;
  fn(next);
  doc.replace(normalizeSite(next, vault()?.meta.name));
}

export function replaceSite(next: SiteConfig): void {
  doc.replace(normalizeSite(next, vault()?.meta.name));
}

const ON = /^(true|yes|on|1)$/i;
/** Is the note marked for the site? `null` while its text is not loaded yet. */
export function isMarked(path: string): boolean | null {
  const src = contents[path];
  if (src === undefined) return null;
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(src);
  const line = m ? /^publish\s*:\s*["']?([^"'\r\n]*)/m.exec(m[1]) : null;
  return !!line && ON.test(line[1].trim());
}

/** Mark a note for the site (or take it off) with `publish:` in its properties. */
export async function setPublished(path: string, on: boolean): Promise<void> {
  await ensureLoadedMany([path]);
  setContent(path, setProp(contents[path] ?? "", "publish", on ? "true" : "false"));
}
