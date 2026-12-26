// The parts of an Obsidian theme that fit this app: variables, fonts,
// animations, and the rules for the text of notes.
const ROOT = /^(?::root|html|body)?(?:\.(?:theme-(?:dark|light)|is-mobile|is-phone|is-desktop|mod-\w+|css-settings-manager|obsidian-app|[\w-]+)|:not\([^)]*\)|:is\([^)]*\)|\[[^\]]*])*$/;
const NOTE = /\.(markdown-rendered|markdown-preview-view|markdown-preview-section|markdown-source-view|markdown-embed|callout|cm-|HyperMD|hljs|token|internal-link|external-link|block-language|task-list-item|dataview|frontmatter|tag\b|mermaid|math)/;

export function splitSelectors(s: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(" || s[i] === "[") depth++;
    else if (s[i] === ")" || s[i] === "]") depth--;
    else if (s[i] === "," && !depth) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  return [...out, s.slice(from).trim()].filter(Boolean);
}
/** Rules that stand on the page itself, such as `body`, `.theme-dark` or `body.my-option`. */
export const isRoot = (sel: string): boolean => ROOT.test(sel) && !/^\.(?!theme-|mod-|is-|css-)/.test(sel) && !NOTE.test(sel);
export const isNote = (sel: string): boolean => NOTE.test(sel);

function walk(rules: CSSRuleList, out: string[]): void {
  for (const r of rules) {
    if (r instanceof CSSStyleRule) {
      const all = splitSelectors(r.selectorText);
      const root = all.filter(isRoot), note = all.filter((x) => isNote(x) && !isRoot(x));
      if (root.length) {
        const vars: string[] = [];
        for (let i = 0; i < r.style.length; i++) { const k = r.style[i]; if (k.startsWith("--")) vars.push(`${k}:${r.style.getPropertyValue(k)}${r.style.getPropertyPriority(k) ? "!important" : ""}`); }
        // One class more, so that the theme wins over the colours it starts from.
        if (vars.length) out.push(`${root.map((x) => (x === ":root" || x === "html" ? "body.ob-theme" : /^(body|html|:root)/.test(x) ? x.replace(/^(body|html|:root)/, "body.ob-theme") : `body.ob-theme${x}`)).join(",")}{${vars.join(";")}}`);
      }
      if (note.length && r.style.cssText) out.push(`${note.join(",")}{${r.style.cssText}}`);
      if (r.cssRules?.length && note.length) { const inner: string[] = []; for (const x of r.cssRules) inner.push(x.cssText); out.push(`${note.join(",")}{${inner.join("")}}`); }
    } else if (r instanceof CSSMediaRule) { const inner: string[] = []; walk(r.cssRules, inner); if (inner.length) out.push(`@media ${r.conditionText}{${inner.join("\n")}}`); }
    else if (r instanceof CSSSupportsRule) { const inner: string[] = []; walk(r.cssRules, inner); if (inner.length) out.push(`@supports ${r.conditionText}{${inner.join("\n")}}`); }
    else if (r instanceof CSSFontFaceRule || r instanceof CSSKeyframesRule) out.push(r.cssText);
  }
}

export function sortTheme(css: string): string {
  // What the Style Settings plugin reads.
  const options = css.match(/\/\*\s*@settings[\s\S]*?\*\//g) ?? [];
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css.replace(/@import[^;]+;/g, ""));
  const out: string[] = [];
  walk(sheet.cssRules, out);
  return [...options, ...out].join("\n");
}
