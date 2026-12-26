// HTML from the clipboard, web pages and exports of other apps as Markdown.

/** Web pages and office documents on the clipboard, as Markdown; null when the HTML adds nothing to the plain text. */
export async function htmlToMarkdown(html: string): Promise<string | null> {
  if (!/<(a|b|strong|i|em|h[1-6]|ul|ol|li|table|pre|code|blockquote|img|s|del|hr|mark)\b/i.test(html)) return null;
  const [{ default: Turndown }, gfm, { default: purify }] = await Promise.all([import("turndown"), import("@truto/turndown-plugin-gfm"), import("dompurify")]);
  const td = new Turndown({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", hr: "---", emDelimiter: "*" });
  td.use(gfm.gfm);
  td.remove(["style", "script", "title", "meta", "link"] as never);
  td.addRule("mark", { filter: ["mark"], replacement: (c) => (c.trim() ? `==${c.trim()}==` : "") });
  // One tilde is not a strikethrough in notes.
  td.addRule("strike", { filter: ["s", "del", "strike"] as never, replacement: (c) => (c.trim() ? `~~${c.trim()}~~` : "") });
  // One space after a list mark, as everywhere else in the app.
  td.addRule("item", {
    filter: "li",
    replacement: (content, node) => {
      const parent = node.parentNode as HTMLElement | null;
      const index = parent ? [...parent.children].indexOf(node as HTMLElement) : 0;
      const mark = parent?.nodeName === "OL" ? `${Number(parent.getAttribute("start") ?? 1) + index}. ` : "- ";
      const text = content.replace(/^\n+|\n+$/g, "").replace(/\n/g, `\n${" ".repeat(4)}`);
      return `${mark}${text}${node.nextSibling ? "\n" : ""}`;
    },
  });
  // Google Docs wraps everything in a <b> that is not bold.
  const clean = purify.sanitize(html.replace(/<b\b[^>]*font-weight:\s*normal[^>]*>/gi, "<span>"), { WHOLE_DOCUMENT: false });
  const md = td.turndown(clean).replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return md || null;
}
