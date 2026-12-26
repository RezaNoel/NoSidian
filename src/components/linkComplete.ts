// Suggestions after `[[`: notes, their other names, files and notes that are
// linked but not made yet; `#` lists headings and `#^` blocks of a note,
// `[[##` and `[[^^` look through the whole vault.
import { insertCompletionText, pickedCompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { backend } from "../backend";
import { t } from "../i18n";
import { attachmentList } from "../lib/attachments";
import { blocksOf, idInsert, newBlockId, type Block } from "../lib/anchors";
import { fromTop, headingFrag, writeLink } from "../lib/linkText";
import { headings, noteTitle, resolveLink, type Heading } from "../lib/markdown";
import { noteAliases } from "../state/aliases";
import { linkTo } from "../state/linkText";
import { pref } from "../state/prefs";
import { isExcluded } from "../state/search";
import { contents, ensureLoaded, ensureLoadedMany, indexRev, markdownPaths, setContent, tree } from "../state/vault";

const folder = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : undefined);
/** Text as typed on either keyboard layout, for finding headings and blocks. */
const norm = (s: string) => s.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\u200c\u200d]/g, "");
const holds = (text: string, q: string[]) => { const x = norm(text); return q.every((w) => x.includes(w)); };
const MAX = 100;

let missing: { rev: number; names: Promise<string[]> } | undefined;
function missingNotes(): Promise<string[]> {
  const rev = indexRev();
  if (missing?.rev !== rev) missing = { rev, names: backend.unresolved().catch(() => []) };
  return missing.names;
}
let allHeads: { rev: number; list: Promise<{ path: string; heads: Heading[] }[]> } | undefined;
function vaultHeadings() {
  const rev = indexRev();
  if (allHeads?.rev !== rev) allHeads = { rev, list: backend.summaries().then((xs) => xs.map((x) => ({ path: x.path, heads: x.headings as Heading[] })), () => []) };
  return allHeads.list;
}

type Make = (embed: boolean) => string;

/** Put a finished link in place of the `[[...` being typed, with the `]]` the editor may have added. */
function put(view: EditorView, c: Completion, from: number, to: number, text: string, more?: { from: number; insert: string }): void {
  const rest = view.state.sliceDoc(to, view.state.doc.lineAt(to).to);
  let end = to + (rest.startsWith("]]") ? 2 : 0);
  // Inside a link that has a label already, the label stays.
  const label = /^\|([^[\]]*)\]\]/.exec(rest);
  if (label && /\]\]$/.test(text)) {
    text = `${text.slice(0, -2).split("|")[0]}|${label[1]}]]`;
    end = to + label[0].length;
  }
  if (!more) { view.dispatch(insertCompletionText(view.state, text, from, end), { annotations: pickedCompletion.of(c) }); return; }
  const changes = view.state.changes([{ from, to: end, insert: text }, { from: more.from, insert: more.insert }]);
  const at = from + text.length + (more.from <= from ? more.insert.length : 0);
  view.dispatch({ changes, selection: { anchor: at }, userEvent: "input.complete", annotations: pickedCompletion.of(c) });
}

export function linkSource(path: () => string) {
  return async (ctx: CompletionContext): Promise<CompletionResult | null> => {
    const m = ctx.matchBefore(/!?\[\[[^\][\n|]*$/);
    if (!m) return null;
    const embed = m.text.startsWith("!");
    const typed = m.text.slice(embed ? 3 : 2);
    const start = m.from + (embed ? 3 : 2);
    const me = path();
    /** An option that writes the whole link again. */
    const opt = (label: string, make: Make, rest: Partial<Completion> = {}): Completion => ({
      label, type: "text", ...rest,
      apply: (view, c, _from, to) => put(view, c, m.from, to, make(embed)),
    });
    const all = /^(##|\^\^)(.*)$/.exec(typed);
    const place = /^([^#^]*)#(.*)$/.exec(typed) ?? (/^\^[^^]*$/.test(typed) ? ["", "", typed] : null);

    if (all) {
      const q = norm(all[2]).split(/\s+/).filter(Boolean);
      const from = start + 2;
      if (all[1] === "##") {
        const out: Completion[] = [];
        for (const n of await vaultHeadings()) if (!isExcluded(n.path)) for (const h of n.heads) {
          if (out.length >= MAX) break;
          if (holds(h.text, q)) out.push(opt(h.text, (e) => linkTo(n.path, me, { frag: headingFrag(h.text), embed: e }), { detail: noteTitle(n.path) }));
        }
        return { from, options: out, filter: false };
      }
      if (!q.length) return { from, options: [], filter: false };
      const hits = await backend.search(all[2].replace(/["#:-]/g, " "), "relevance", 60).catch(() => []);
      const paths = hits.map((h) => h.path).filter((p) => !isExcluded(p));
      await ensureLoadedMany(paths);
      if (ctx.aborted) return null;
      const out: Completion[] = [];
      for (const p of paths) for (const b of blocksOf(p === me ? ctx.state.doc.toString() : contents[p] ?? "")) {
        if (out.length >= MAX) break;
        if (holds(b.text, q)) out.push(blockOption(p, b, noteTitle(p)));
      }
      return { from, options: out, filter: false };
    }

    if (place) {
      const [, name, frag] = place;
      const to = name.trim() ? resolveLink(fromTop(name.trim(), me), markdownPaths()) : me;
      if (!to) return null;
      if (to !== me) await ensureLoaded(to);
      const src = to === me ? ctx.state.doc.toString() : contents[to] ?? "";
      const own = to === me && !name.trim();
      if (frag.startsWith("^")) {
        return { from: start + typed.indexOf("^") + 1, options: blocksOf(src).filter((b) => !(own && b.text.includes(m.text))).map((b, i) => ({ ...blockOption(to, b, undefined, own), sortText: String(i).padStart(6, "0") })), validFor: /^[^\]\n|#^]*$/ };
      }
      const list = headings(src);
      return {
        from: start + typed.length - frag.split("#").pop()!.length,
        options: list.map((h, i) => {
          // A heading that is there twice is named with the one above it.
          const twice = list.filter((x) => x.slug === h.slug).length > 1;
          const up = twice ? list.slice(0, i).reverse().find((x) => x.level < h.level) : undefined;
          const at = [up?.text, h.text].filter((x): x is string => !!x).map(headingFrag).join("#");
          return opt(h.text, (e) => (own ? ownLink(at, e) : linkTo(to, me, { frag: at, embed: e })), { detail: `H${h.level}`, sortText: String(i).padStart(6, "0") });
        }),
        validFor: /^[^\]\n|#^]*$/,
      };
    }

    const notes = markdownPaths();
    const here = new Set(notes);
    const options = notes.map((p) => opt(noteTitle(p), (e) => linkTo(p, me, { embed: e }), { detail: folder(p), boost: isExcluded(p) ? -50 : 0 }));
    // Another name of a note: the link goes to the note and reads as that name.
    for (const n of noteAliases()) if (here.has(n.path)) for (const a of n.aliases) options.push(opt(a, (e) => linkTo(n.path, me, { label: a, embed: e }), { detail: noteTitle(n.path) }));
    const files = new Set([...attachmentList(), ...tree.notes.filter((n) => n.kind !== "markdown").map((n) => n.path)]);
    for (const f of files) options.push(opt(f.split("/").pop()!, (e) => linkTo(f, me, { embed: e }), { detail: folder(f), boost: embed ? 20 : -20 }));
    for (const name of await missingNotes()) options.push(opt(name, (e) => writeLink({ path: pref("useWikilinks") ? name : `${name}.md`, embed: e, wiki: pref("useWikilinks") }), { detail: t("link-not-created"), boost: -40 }));
    return { from: start, options, validFor: /^[^\]\n#^|]*$/ };

    function ownLink(frag: string, e: boolean) {
      return pref("useWikilinks") ? writeLink({ path: "", frag, embed: e, wiki: true }) : `[${frag.replace(/^\^/, "")}](#${frag.replace(/[\s()]/g, encodeURIComponent)})`;
    }

    function blockOption(to: string, b: Block, detail?: string, own = false): Completion {
      const text = b.text.length > 120 ? `${b.text.slice(0, 120)}…` : b.text;
      return {
        label: text || "…", type: "text", detail,
        apply: (view, c, _from, end) => {
          const id = b.id ?? newBlockId();
          const link = own ? ownLink(`^${id}`, embed) : linkTo(to, me, { frag: `^${id}`, embed });
          if (b.id) { put(view, c, m!.from, end, link); return; }
          if (to === me) {
            // The block may have moved or grown while the link was typed.
            const src = view.state.doc.toString();
            const now = blocksOf(src).find((x) => x.line === b.line);
            const at = now && idInsert(src, now, id);
            put(view, c, m!.from, end, link, at && (at.at <= m!.from || at.at >= end + 2) ? { from: at.at, insert: at.text } : undefined);
            return;
          }
          const src = contents[to] ?? "";
          const now = blocksOf(src).filter((x) => x.text === b.text).sort((x, y) => Math.abs(x.line - b.line) - Math.abs(y.line - b.line))[0];
          if (now) { const at = idInsert(src, now, id); setContent(to, src.slice(0, at.at) + at.text + src.slice(at.at)); }
          put(view, c, m!.from, end, link);
        },
      };
    }
  };
}
