// Quick notes: what is written in a hurry, or shared from another app.

export interface Shared { text: string; subject: string }

/** What another app shared, as Markdown: a page becomes a link with its title. */
export function sharedText({ text, subject }: Shared): string {
  const body = text.trim(), title = subject.trim().replace(/\s+/g, " ");
  const url = /(^|\s)(https?:\/\/\S+)$/.exec(body);
  if (!url) return title && !body.startsWith(title) ? [title, body].filter(Boolean).join("\n\n") : body;
  const said = body.slice(0, body.length - url[2].length).trim().replace(/^["“«](.*)["”»]$/s, "$1");
  const name = (title || (said.includes("\n") ? "" : said)).replace(/[[\]]/g, "");
  const link = name ? `[${name}](${url[2]})` : url[2];
  return said && said !== title && said !== name ? `${said}\n\n${link}` : link;
}

/** A file name from the first words of a note, or null when there are none. */
export function quickName(text: string): string | null {
  const line = text.split("\n").map((l) => l.replace(/^[\s#>*+-]+(\[.\]\s*)?/, "").trim()).find(Boolean) ?? "";
  const plain = line.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/!?\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, a: string, b?: string) => b ?? a)
    .replace(/https?:\/\/(www\.)?/g, "").replace(/[*_`~=]/g, "").replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "");
  if (!plain) return null;
  if (plain.length <= 60) return plain;
  const cut = plain.slice(0, 60);
  return cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : 60).trim();
}
