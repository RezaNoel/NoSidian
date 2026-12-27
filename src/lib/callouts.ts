// Callout types: the built-in ones, their other names, and types made in a CSS
// snippet (`.callout[data-callout="recipe"] { --callout-color: ...; --callout-icon: lucide-... }`).

/** Known callout types. */
export const CALLOUTS = ["note", "abstract", "info", "todo", "tip", "important", "success", "question", "warning", "failure", "danger", "bug", "example", "quote"] as const;
const ALIAS: Record<string, string> = {
  summary: "abstract", tldr: "abstract", hint: "tip", check: "success", done: "success",
  help: "question", faq: "question", caution: "warning", attention: "warning", fail: "failure", missing: "failure",
  error: "danger", cite: "quote",
};

/** The type a `[!name]` shows as; a name that is not built in stays itself, so a snippet can style it. */
export function calloutType(name: string): string {
  const raw = name.trim().toLowerCase();
  return ALIAS[raw] ?? raw;
}

/** `my-type` reads "My type". */
export const calloutName = (name: string): string => { const s = name.replace(/[-_]+/g, " ").trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

export interface CalloutLook { color: string; icon: string }

let probe: HTMLElement | null = null;
let looks = new Map<string, CalloutLook>();
let looked = 0;

/** The colour and icon the page's styles give a type, read from an element nobody sees. Kept for a moment only, since snippets can be switched. */
export function calloutLook(type: string): CalloutLook {
  if (performance.now() - looked > 2000) { looks = new Map(); looked = performance.now(); }
  const hit = looks.get(type);
  if (hit) return hit;
  if (!probe?.isConnected) {
    probe = document.createElement("div");
    probe.hidden = true;
    document.body.append(probe);
  }
  probe.className = `callout callout-${type}`;
  probe.dataset.callout = type;
  const s = getComputedStyle(probe);
  const look = { color: s.getPropertyValue("--callout-color").trim(), icon: s.getPropertyValue("--callout-icon").trim() };
  looks.set(type, look);
  return look;
}

const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** An icon as a CSS picture: a Lucide name (`lucide-chef-hat`) or an `<svg>` in quotes; null when it is a picture already. */
export async function iconPicture(icon: string): Promise<string | null> {
  const text = icon.replace(/^(["'])([\s\S]*)\1$/, "$2").replace(/\\(["'])/g, "$1").trim();
  if (!text || /^(url|none|var)\b/i.test(text)) return null;
  if (/^<svg\b/i.test(text)) return svgUrl(/\sxmlns=/.test(text) ? text : text.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"'));
  const { icons } = await import("lucide");
  const name = text.replace(/^lucide-/, "").split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  const node = (icons as Record<string, [string, Record<string, string | number | undefined>][]>)[name];
  if (!node) return null;
  const parts = node.map(([tag, at]) => `<${tag} ${Object.entries(at).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${parts}</svg>`);
}

/** The colour a snippet gives: `#c0392b`, `rgb(...)` or the older `192, 57, 43`. */
export const cssColor = (v: string): string => (/^\d{1,3}\s*,/.test(v) ? `rgb(${v})` : v);

/** Draw the colours and icons that snippets give the callouts under `root`. */
export function drawCalloutIcons(root: HTMLElement): void {
  for (const el of root.querySelectorAll<HTMLElement>("[data-callout]")) {
    const { color, icon } = calloutLook(el.dataset.callout ?? "");
    if (color) el.style.setProperty("--c", cssColor(color));
    void iconPicture(icon).then((pic) => { if (pic) el.style.setProperty("--callout-icon", pic); });
  }
}
