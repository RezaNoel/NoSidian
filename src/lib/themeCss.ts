// CSS written for Obsidian, fitted to this app. The app's parts carry
// Obsidian's class names, so themes and snippets apply as they are; three
// things need care, and are done to the selectors here:
//  1. Every rule weighs more than the app's own rules, and all by the same
//     amount: among themselves they win and lose as they do in Obsidian.
//  2. Names whose part is built differently here get this app's name beside.
//  3. Obsidian's icons are not <button>s and here they are, so a rule for bare
//     buttons keeps to the ones that look like buttons.

/** Obsidian's name, and what it is here. `:where` keeps the weight of the name. */
const ALSO = new Map(Object.entries({
  "clickable-icon": ".icon-btn,.tb-btn",
  "view-action": ":where(.note-header)>.icon-btn",
  "view-actions": ":where(.view-header)>.icon-btn",
  "mod-cta": ":where(.btn).primary",
  "mod-warning": ":where(.btn).danger",
  "setting-item": ".setting",
  "setting-item-name": ".set-label,.toggle-text>strong",
  "setting-item-description": ".hint",
  "setting-item-heading": ".set-heading,.set-sub",
  "checkbox-container": ":where(input)[role=switch]",
  "is-enabled": ":where(input[role=switch]):checked",
  "internal-link": ".wikilink",
  "external-link": ":where(.markdown-body a)[href^=http]",
  "markdown-embed": ".note-embed",
  "markdown-embed-title": ".note-embed-title",
  "internal-embed": ".note-embed",
  "inline-title": ".note-title",
  "metadata-container": ".props",
  "cm-hashtag": ".cm-lp-tag",
  "list-bullet": ".cm-lp-bullet",
  "search-result-file-title": ":where(.search-hit-head)>.list-row",
  "search-result-file-match": ".line-match",
  "search-result-container": ".search-results",
  "backlink-pane": ":where([data-type=backlink])>.panel",
  "sidebar-toggle-button": ":where(.titlebar .tb-group)>.tb-btn:first-child",
  "titlebar-button": ".caption",
  "tooltip": ".app-tooltip",
}));
const NAME = /\.(-?[A-Za-z_][\w-]*)/g;
const WEIGHT = ":not(#\\#)";
const BUTTON = ":where(.btn,.mod-cta,.mod-warning,.ob-scope button)";

export function splitSelectors(s: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") i++;
    else if (c === '"' || c === "'") { const end = s.indexOf(c, i + 1); i = end < 0 ? s.length : end; }
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  return [...out, s.slice(from).trim()].filter(Boolean);
}

/** The text outside of strings and attribute tests, through `fn`. */
const outside = (s: string, fn: (x: string) => string): string => s.split(/(\[[^\]]*\])/).map((x, i) => (i % 2 ? x : fn(x))).join("");

/** Both names of a part. */
const alias = (sel: string): string => outside(sel, (x) => x.replace(NAME, (all, name: string) => (ALSO.has(name) ? `:is(${all},${ALSO.get(name)})` : all)));
const buttons = (sel: string): string => outside(sel, (x) => x.replace(/(^|[\s>+~(,])button(?![\w-])/g, (_, before: string) => `${before}button${BUTTON}`));

/** A selector that names no part of the window, such as `a`, `h1` or `body input`. */
const loose = (sel: string): boolean => {
  const rest = sel.replace(/^(?:html|body|:root)?(?:\.(?:theme-(?:dark|light)|mod-[\w-]+|is-[\w-]+)|:not\([^)]*\))*(?=[\s>])/, "");
  return rest !== "" && !/[.[#]/.test(rest) && !/^(html|body|:root)/.test(rest.trim());
};

const done = new Map<string, string>();
/** One selector list, fitted to this app. `nested` ones stand inside another rule and take its weight. */
export function fitSelector(list: string, nested = false): string {
  const key = nested ? `&${list}` : list, was = done.get(key);
  if (was !== undefined) return was;
  const out = splitSelectors(list).map((sel) => {
    const named = alias(buttons(sel));
    if (nested || loose(sel)) return named;
    const lead = /^(?:[A-Za-z][\w-]*|\*)?/.exec(named)![0];
    return `${lead}${WEIGHT}${named.slice(lead.length)}`;
  }).join(",");
  if (done.size > 40000) done.clear();
  done.set(key, out);
  return out;
}

const GROUP = /^@(media|supports|layer|container|scope|starting-style|document)\b/i;

/** A whole sheet of Obsidian CSS, fitted to this app. */
export function fitCss(css: string): string {
  const src = css.replace(/@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/g, ""), out: string[] = [];
  let i = 0;
  /** Reads one block. `rule` is true inside a style rule, where text up to a `;` is a declaration. */
  const block = (rule: boolean): void => {
    let from = i;
    while (i < src.length) {
      const c = src[i];
      if (c === "/" && src[i + 1] === "*") { const end = src.indexOf("*/", i + 2); const stop = end < 0 ? src.length : end + 2; if (!src.slice(from, i).trim()) { out.push(src.slice(from, stop)); from = stop; } i = stop; }
      else if (c === "\\") i += 2;
      else if (c === '"' || c === "'") { i++; while (i < src.length && src[i] !== c) { if (src[i] === "\\") i++; i++; } i++; }
      else if (c === "(") { i = closing(i); }
      else if (c === ";") { i++; out.push(src.slice(from, i)); from = i; }
      else if (c === "}") { out.push(src.slice(from, i)); return; }
      else if (c === "{") {
        const head = src.slice(from, i), name = head.replace(/\/\*[\s\S]*?\*\//g, "").trim();
        i++;
        if (name[0] === "@") {
          out.push(head, "{");
          if (GROUP.test(name)) block(rule);
          else { const start = i; skip(); out.push(src.slice(start, i)); }
        } else { out.push(fitSelector(name, rule), "{"); block(true); }
        out.push("}");
        i++;
        from = i;
      } else i++;
    }
    out.push(src.slice(from));
  };
  /** The place after the bracket that closes the one at `at`; an address may hold any sign. */
  const closing = (at: number): number => {
    if (/url$/i.test(src.slice(Math.max(0, at - 3), at)) && !/^\(\s*["']/.test(src.slice(at, at + 8))) { const end = src.indexOf(")", at); return end < 0 ? src.length : end + 1; }
    let depth = 0;
    for (let k = at; k < src.length; k++) {
      const c = src[k];
      if (c === "\\") k++;
      else if (c === '"' || c === "'") { k++; while (k < src.length && src[k] !== c) { if (src[k] === "\\") k++; k++; } }
      else if (c === "(") depth++;
      else if (c === ")" && !--depth) return k + 1;
      // A bracket that is never closed ends with its rule.
      else if (c === "{" || c === "}") return k;
    }
    return src.length;
  };
  const skip = (): void => {
    let depth = 0;
    for (; i < src.length; i++) {
      if (src[i] === "/" && src[i + 1] === "*") { const end = src.indexOf("*/", i + 2); i = end < 0 ? src.length : end + 1; }
      else if (src[i] === "{") depth++;
      else if (src[i] === "}" && !depth--) return;
    }
  };
  // A stray closing bracket at the top is skipped, as browsers do.
  while (i < src.length) { block(false); if (i < src.length) i++; }
  return out.join("");
}
