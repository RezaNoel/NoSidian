// Property types and the options a list or tags property can pick from.
// Options are the ones the person set for a property name plus every value
// that property already has in any note of the vault, so a value typed once
// can be picked from then on (in notes and in the template questions).
import { parseProps, type Prop } from "../lib/frontmatter";
import { vaultDoc } from "./persist";
import { contents, markdownPaths } from "./vault";

export type PropType = "text" | "number" | "checkbox" | "date" | "datetime" | "list" | "tags" | "link" | "links" | "url" | "image";

/** Property types chosen by the person, by property name, for the whole vault. */
export const propTypes = vaultDoc<Record<string, PropType>>("prop-types", () => ({}));

/** Options set by the person, by property name, in their order. */
export const propOptions = vaultDoc<Record<string, string[]>>("prop-options", () => ({}));

const IMG = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
export const linkOf = (v: string) => v.replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();

/** The type a value most likely has, when none was chosen. */
export function guessType(p: Prop): PropType {
  if (Array.isArray(p.value)) return p.key === "tags" || p.key === "tag" ? "tags" : p.value.length && p.value.every((x) => /^\[\[.+\]\]$/.test(x.trim())) ? "links" : "list";
  const v = p.value.trim();
  if (/^(true|false)$/i.test(v)) return "checkbox";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return "date";
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(v)) return "datetime";
  if (/^-?\d+(\.\d+)?$/.test(v)) return "number";
  if (/^\[\[.+\]\]$/.test(v)) return IMG.test(linkOf(v)) ? "image" : "link";
  if (/^https?:\/\//i.test(v)) return IMG.test(v) ? "image" : "url";
  return "text";
}
export const typeOf = (p: Prop): PropType => propTypes.state[p.key] ?? guessType(p);

/** True for a property whose value is picked from options. */
export const isPickType = (ty: PropType) => ty === "list" || ty === "tags";

const clean = (v: string, tags: boolean) => (tags ? v.trim().replace(/^#/, "") : v.trim());

/** Every value property `key` has in the notes that are loaded, most used first. */
export function usedValues(key: string, tags = false): string[] {
  const count = new Map<string, number>();
  const needle = `${key}:`;
  for (const path of markdownPaths()) {
    const text = contents[path];
    if (!text || !text.startsWith("---") || !text.includes(needle)) continue;
    for (const p of parseProps(text)) {
      if (p.key !== key || p.complex) continue;
      const vals = Array.isArray(p.value) ? p.value : p.value.split(",");
      for (const raw of vals) {
        const v = clean(raw, tags);
        if (v && !/\{\{/.test(v)) count.set(v, (count.get(v) ?? 0) + 1);
      }
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v);
}

/** The options of property `key`: the ones set for it first, then values used in notes. Loads every note once. */
export async function optionsFor(key: string, tags = false): Promise<string[]> {
  const { loadAllNotes } = await import("./corpus");
  await loadAllNotes();
  const set = (propOptions.state[key] ?? []).map((v) => clean(v, tags)).filter(Boolean);
  const seen = new Set(set.map((v) => v.toLocaleLowerCase()));
  return [...set, ...usedValues(key, tags).filter((v) => !seen.has(v.toLocaleLowerCase()))];
}

export function setOptions(key: string, list: string[]): void {
  const next = [...new Set(list.map((v) => v.trim()).filter(Boolean))];
  propOptions.update((m) => {
    if (next.length) m[key] = next;
    else delete m[key];
  });
}
