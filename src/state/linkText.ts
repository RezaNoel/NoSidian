// Links the app writes for the person, the way their settings ask for.
import { attachmentList } from "../lib/attachments";
import { linkPath, writeLink } from "../lib/linkText";
import { pref } from "./prefs";
import { tree } from "./vault";

/** Every file a link can name. */
export const linkableFiles = (): string[] => [...new Set([...tree.notes.map((n) => n.path), ...(tree.files ?? []).map((f) => f.path), ...attachmentList()])];

/** A link in the note `from` to a file or a place in it. */
export function linkTo(to: string, from: string, opts: { frag?: string; label?: string; embed?: boolean } = {}): string {
  return writeLink({ path: linkPath(to, from, pref("linkFormat"), linkableFiles()), wiki: pref("useWikilinks"), ...opts });
}
