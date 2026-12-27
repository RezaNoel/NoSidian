// The command line: `nosidian-cli append file=Note content="..."` asks the
// running app, which answers here from the open vault. The names and values
// follow Obsidian's own command line, so scripts written for it keep working.
// Its output and help are English in every language, for scripts to read.
import { backend } from "../backend";
import { addToNote } from "../lib/addText";
import { vaultOfPath } from "../lib/appUri";
import { checkLine, readLine, splitLine, table, type Line } from "../lib/cliText";
import { diffLines } from "../lib/diff";
import { resolveLink, stats } from "../lib/markdown";
import { COMMAND_IDS } from "../lib/obsidianConfig";
import { getFrontMatterInfo, parseYaml, stringifyYaml, type Any } from "../obsidian/base";
import { parseCache, type Cache } from "../obsidian/cache";
import { inTauri } from "./backend";
import { COMMANDS, commandLabel, formatCombo, keysFor } from "./commands";
import { installedPlugins, installPlugin, listPlugins, pluginErrors, pluginOn, removePlugin, runningPlugins, scanPlugins, switchPlugin } from "./communityPlugins";
import { basesOn } from "./baseFiles";
import { newInBase, queryBase, viewsOf } from "./cliBases";
import { dailyPath, openDailyNote } from "./daily";
import { flushAll } from "./flush";
import { dev, scanSnippets, setSnippetOn } from "./devtools";
import { applyTheme, installTheme, listThemes, removeTheme, scanThemes } from "./obsidianThemes";
import { everyTab, focusedPane, paneActive, paneIds, paneTabs } from "./panes";
import { newNoteFolder, zettelId } from "./pkm";
import { pref } from "./prefs";
import { allMatches, searchVault } from "./search";
import { openVaultAt } from "./session";
import { settings } from "./settings";
import { eachStar, toggleStarItem, type StarItem } from "./stars";
import { syncInfo, syncNow, syncPhase, syncPrefs, syncReady } from "./sync";
import { fillFromTemplate, insertTemplate, readTemplate, templateList } from "./templates";
import { closeTab, contents, createNote, ensureLoaded, ensureLoadedMany, markdownPaths, openNote, relocate, renameEntry, moveEntry, setContent, trashEntry, tree, vault } from "./vault";
import { openWebTab, webViewerOn } from "./webViewer";
import { isWebTab, toAddress, webTab } from "./webTabs";
import { profile } from "./workspace";
import { deleteWorkspace, loadWorkspace, saveWorkspace, workspaceNamed, workspaces, workspacesOn } from "./workspaces";

interface Cmd { about: string; use: string; run: (l: Line) => unknown }
const FILE = "file= path=";
const fail = (text: string): never => { throw new Error(text); };

// ---------- files ----------
const files = () => [...tree.notes.map((n) => ({ path: n.path, size: n.size, created: n.created, modified: n.modified })), ...(tree.files ?? []).map((f) => ({ path: f.path, size: f.size, created: f.created, modified: f.modified }))];
const named = (name: string) => files().find((f) => f.path === name || f.path === `${name}.md`)?.path ?? resolveLink(name, markdownPaths()) ?? files().find((f) => f.path.split("/").pop() === name)?.path;
const active = () => { const p = profile.activeTab; return p && files().some((f) => f.path === p) ? p : null; };
/** The file a command is about: by its path, by name as in a link, or the open one. */
function target(l: Line): string {
  if (l.params.path !== undefined) { const want = l.params.path.replace(/\\/g, "/").replace(/^\/+/, ""); return files().find((f) => f.path === want || f.path === `${want}.md`)?.path ?? fail(`File not found: ${l.params.path}`); }
  if (l.params.file !== undefined) return named(l.params.file) ?? fail(`File not found: ${l.params.file}`);
  return active() ?? fail("No open file. Name one with file=<name> or path=<path>.");
}
const chosen = (l: Line) => l.params.path !== undefined || l.params.file !== undefined || l.flags.has("active");
const note = (l: Line) => { const p = target(l); return /\.md$/i.test(p) ? p : fail(`Not a note: ${p}`); };
async function text(path: string): Promise<string> { await ensureLoaded(path); return contents[path] ?? (await backend.read(path)); }
const parse = (s: string): Cache => parseCache(s, (y) => { try { return parseYaml(y); } catch { return null; } });
async function caches(l?: Line): Promise<[string, Cache][]> {
  const list = l && chosen(l) ? [note(l)] : markdownPaths();
  await ensureLoadedMany(list);
  return list.map((p) => [p, parse(contents[p] ?? "")]);
}
const under = (folder: string | undefined) => { const f = (folder ?? "").replace(/^\/+|\/+$/g, ""); return (p: string) => !f || p.startsWith(`${f}/`); };
const way = (l: Line) => (l.flags.has("newtab") || l.params.paneType === "tab" ? "tab" : l.params.paneType === "split" ? "beside" : l.params.paneType === "window" ? "window" : undefined);
const count = (l: Line, n: number, rest: () => string) => (l.flags.has("total") ? String(n) : rest());

async function add(l: Line, path: string, where: "append" | "prepend"): Promise<string> {
  setContent(path, addToNote(await text(path), l.params.content, { where, heading: l.params.heading, spacing: l.flags.has("inline") ? "inline" : "newline" }));
  if (l.flags.has("open")) openNote(path, way(l));
  return `${where === "append" ? "Appended to" : "Prepended to"}: ${path}`;
}
async function make(path: string, body: string, l: Line): Promise<string> {
  const i = path.lastIndexOf("/");
  const made = (await createNote(path.slice(i + 1).replace(/\.md$/i, ""), i > 0 ? path.slice(0, i) : undefined, body, false, true)) ?? fail("The note could not be created.");
  if (l.flags.has("open") || l.flags.has("newtab")) openNote(made, way(l));
  return made;
}
async function daily(open = false): Promise<string> { return (await openDailyNote(new Date(), open)) ?? fail("The daily note could not be opened."); }

// ---------- bases, workspaces, web pages ----------
async function base(l: Line): Promise<{ path: string; src: string; view?: string }> {
  if (!basesOn()) fail("Bases are off in Settings.");
  const { path, file, view } = l.params;
  const p = path === undefined && file !== undefined ? files().find((f) => f.path === `${file}.base` || f.path.split("/").pop() === `${file}.base`)?.path ?? target(l) : target(l);
  if (!/\.base$/i.test(p)) fail(`Not a base: ${p}`);
  return { path: p, src: await text(p), view };
}
const saved = (name: string) => (workspacesOn() ? workspaceNamed(name)?.name ?? fail(`Workspace not found: ${name}`) : fail("Workspaces are off in Settings."));
const tabText = (p: string) => (isWebTab(p) ? webTab(p)?.url || p : p);

// ---------- links, tags, properties ----------
async function graph(): Promise<{ to: Map<string, Map<string, number>>; missing: Map<string, Map<string, number>> }> {
  const all = files().map((f) => f.path), notes = markdownPaths(), to = new Map<string, Map<string, number>>(), missing = new Map<string, Map<string, number>>();
  const seen = new Map<string, string | null>();
  for (const [from, c] of await caches()) {
    to.set(from, new Map());
    for (const x of [...(c.links ?? []), ...(c.embeds ?? []), ...(c.frontmatterLinks ?? [])]) {
      const name = x.link.split("#")[0].trim();
      if (!name || /^[a-z][a-z\d+.-]*:/i.test(name)) continue;
      if (!seen.has(name)) seen.set(name, resolveLink(name, notes) ?? all.find((p) => p === name || p.endsWith(`/${name}`)) ?? null);
      const dest = seen.get(name)!, group = dest ? to.get(from)! : (missing.get(name) ?? missing.set(name, new Map()).get(name)!), key = dest || from;
      group.set(key, (group.get(key) ?? 0) + 1);
    }
  }
  return { to, missing };
}
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/[,\s]+/) : []).filter(Boolean);
const tagsOf = (c: Cache) => [...(c.tags ?? []).map((x) => x.tag), ...list(c.frontmatter?.tags ?? c.frontmatter?.tag).map((x) => (x.startsWith("#") ? x : `#${x}`))];
function tally(items: string[], byCount: boolean): [string, number][] {
  const n = new Map<string, number>();
  for (const x of items) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => (byCount && b[1] - a[1]) || a[0].localeCompare(b[0]));
}
async function props(path: string, fn: (fm: Any) => void): Promise<void> {
  const src = await text(path), info = getFrontMatterInfo(src);
  const fm = (info.exists ? parseYaml(info.frontmatter) : null) ?? {};
  fn(fm);
  const rest = src.slice(info.contentStart);
  setContent(path, Object.keys(fm).length ? `---\n${stringifyYaml(fm)}---\n${rest}` : rest);
}
function valueOf(v: string, type: string | undefined, old: unknown): unknown {
  const kind = type ?? (Array.isArray(old) ? "list" : typeof old === "number" ? "number" : typeof old === "boolean" ? "checkbox" : "text");
  if (kind === "list") return v.split(",").map((x) => x.trim()).filter(Boolean);
  if (kind === "number") { const n = Number(v); return Number.isFinite(n) && v.trim() ? n : fail(`Not a number: ${v}`); }
  if (kind === "checkbox") return /^(true|yes|1|on)$/i.test(v);
  return v;
}

// ---------- tasks ----------
interface TaskAt { path: string; line: number; status: string; text: string }
const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s*)(.*)$/;
async function tasksIn(paths: string[]): Promise<TaskAt[]> {
  await ensureLoadedMany(paths);
  return paths.flatMap((path) => {
    const src = contents[path] ?? "", lines = src.split("\n");
    return (parse(src).listItems ?? []).filter((x) => x.task !== undefined).map((x) => { const line = x.position.start.line; return { path, line: line + 1, status: x.task!, text: lines[line].trim() }; });
  });
}

// ---------- versions ----------
const versions = async (path: string) => (await backend.historyList(path)).sort((a, b) => b.ts - a.ts);
async function version(path: string, n: string | undefined): Promise<string> { const v = (await versions(path))[Number(n ?? 1) - 1] ?? fail(`No version ${n ?? 1} of ${path}.`); return backend.historyRead(path, v.ts); }
const when = (ms: number) => { const d = new Date(ms), p = (x: number) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const showVersions = async (path: string) => (await versions(path)).map((v, i) => `${i + 1}\t${when(v.ts)}\t${v.size}`).join("\n") || "No versions yet.";

const community = (id: string) => scanPlugins().then((x) => x.find((p) => p.manifest.id === id) ?? fail(`Plugin not found: ${id}`));
async function turnOn(id: string): Promise<string> {
  await switchPlugin(await community(id), true);
  return runningPlugins().includes(id) ? `On: ${id}` : fail(pluginErrors()[id] ? `The plugin did not start: ${pluginErrors()[id]}` : "The plugin was not turned on.");
}
const snippet = async (name: string) => (await scanSnippets()).find((s) => s.name === name || s.name === `${name}.css`)?.name ?? fail(`Snippet not found: ${name}`);
const template = (name: string) => templateList().find((p) => p === name || p === `${name}.md` || p.split("/").pop() === `${name}.md`) ?? fail(`Template not found: ${name}`);
/** Commands of plugins are named as in Obsidian, without the mark this app puts before them. */
const idOf = (c: { id: string }) => c.id.replace(/^plugin:/, "");
const command = (id: string) => COMMANDS.find((c) => c.id === (COMMAND_IDS[id] ?? id) || c.id === `plugin:${id}`) ?? fail(`Command not found: ${id}`);
const sizeOf = (l: { size: number }[]) => l.reduce((n, f) => n + f.size, 0);
const starText = (x: StarItem) => x.title || x.query || `${x.path ?? ""}${x.subpath ?? ""}`;

export const CLI: Record<string, Cmd> = {
  help: { about: "List the commands, or show one", use: "*", run: (l) => help(l.words[0]) },
  version: { about: "Show the version of the app", use: "", run: () => __APP_VERSION__ },
  reload: { about: "Reload the window", use: "", run: () => { setTimeout(() => location.reload(), 300); return "Reloading."; } },

  bases: { about: "List the bases", use: "total", run: (l) => { const all = files().map((f) => f.path).filter((p) => /\.base$/i.test(p)).sort(); return count(l, all.length, () => all.join("\n")); } },
  "base:views": { about: "List the views of a base", use: `${FILE} format=`, run: async (l) => table(["name", "type"], viewsOf((await base(l)).src), l.params.format) },
  "base:query": { about: "Show the results of a base", use: `${FILE} view= format= total`, run: async (l) => { const b = await base(l), r = await queryBase(b.path, b.src, b.view, l.params.format); return count(l, r.count, () => r.text); } },
  "base:create": { about: "Make a note that fits a base", use: `${FILE} view= name= content= open newtab`, run: async (l) => { const b = await base(l), made = (await newInBase(b.path, b.src, b.view, l.params.name, l.params.content)) ?? fail("The note could not be created."); if (l.flags.has("open") || l.flags.has("newtab")) openNote(made, way(l)); return `Created: ${made}`; } },

  bookmarks: { about: "List what is starred", use: "total verbose format=", run: (l) => { const out: [string, string][] = []; eachStar((x) => { if (x.type !== "group") out.push([x.type, starText(x)]); }); return count(l, out.length, () => (l.flags.has("verbose") ? table(["type", "title"], out, l.params.format) : table(["title"], out.map((x) => [x[1]]), l.params.format))); } },
  bookmark: { about: "Star a file, folder or search", use: "file= subpath= folder= search= title=", run: (l) => {
    const p = l.params, title = p.title;
    const item: Omit<StarItem, "ctime"> = p.search ? { type: "search", query: p.search, title } : p.folder ? { type: "folder", path: p.folder, title } : { type: "file", path: target(l), subpath: p.subpath, title };
    return toggleStarItem(item) ? `Starred: ${starText(item as StarItem)}` : `No longer starred: ${starText(item as StarItem)}`;
  } },

  commands: { about: "List the commands of the app", use: "filter=", run: (l) => COMMANDS.filter((c) => idOf(c).startsWith(l.params.filter ?? "")).map((c) => `${idOf(c)}\t${commandLabel(c)}`).join("\n") },
  command: { about: "Run a command of the app", use: "id=!", run: async (l) => { const c = command(l.params.id); if (c.when && !c.when()) fail(`Not available right now: ${c.id}`); await c.run(); return `Done: ${c.id}`; } },
  hotkeys: { about: "List the shortcuts", use: "total format=", run: (l) => { const rows = COMMANDS.filter((c) => keysFor(c.id).length).map((c) => [idOf(c), keysFor(c.id).map((k) => formatCombo(k)).join(", ")]); return count(l, rows.length, () => table(["id", "keys"], rows, l.params.format)); } },
  hotkey: { about: "Show the shortcut of a command", use: "id=!", run: (l) => keysFor(command(l.params.id).id).map((k) => formatCombo(k)).join(", ") || "No shortcut." },

  daily: { about: "Open the daily note", use: "paneType=", run: async (l) => { const p = await daily(); openNote(p, way(l)); return p; } },
  "daily:path": { about: "Show where the daily note is", use: "", run: () => dailyPath(new Date()) },
  "daily:read": { about: "Read the daily note", use: "", run: async () => text(await daily()) },
  "daily:append": { about: "Add to the end of the daily note", use: "content=! heading= paneType= inline open", run: async (l) => add(l, await daily(), "append") },
  "daily:prepend": { about: "Add to the top of the daily note", use: "content=! heading= paneType= inline open", run: async (l) => add(l, await daily(), "prepend") },

  diff: { about: "List or compare versions of a note", use: `${FILE} from= to=`, run: async (l) => {
    const p = note(l);
    if (!l.params.from && !l.params.to) return showVersions(p);
    const a = await version(p, l.params.from), b = l.params.to ? await version(p, l.params.to) : await text(p);
    return diffLines(a, b).filter((r) => r.kind !== "same").flatMap((r) => [r.left !== null && r.kind !== "add" ? `-${r.ln ?? ""}\t${r.left}` : "", r.right !== null && r.kind !== "del" ? `+${r.rn ?? ""}\t${r.right}` : ""].filter(Boolean)).join("\n") || "No differences.";
  } },
  history: { about: "List the versions of a note", use: FILE, run: (l) => showVersions(note(l)) },
  "history:read": { about: "Read a version of a note", use: `${FILE} version=`, run: (l) => version(note(l), l.params.version) },
  "history:restore": { about: "Put a version of a note back", use: `${FILE} version=!`, run: async (l) => { const p = note(l), old = await version(p, l.params.version); await backend.historySnapshot(p, await text(p), pref("historyKeep")); setContent(p, old); return `Restored: ${p}`; } },

  file: { about: "Show details of a file", use: FILE, run: (l) => { const p = target(l), f = files().find((x) => x.path === p)!, name = p.split("/").pop()!, i = name.lastIndexOf("."); return [["path", p], ["name", i > 0 ? name.slice(0, i) : name], ["extension", i > 0 ? name.slice(i + 1) : ""], ["size", f.size], ["created", f.created], ["modified", f.modified]].map((r) => r.join("\t")).join("\n"); } },
  files: { about: "List the files", use: "folder= ext= total", run: (l) => { const ok = under(l.params.folder), ext = l.params.ext?.replace(/^\./, "").toLowerCase(), all = files().map((f) => f.path).filter((p) => ok(p) && (!ext || p.toLowerCase().endsWith(`.${ext}`))).sort(); return count(l, all.length, () => all.join("\n")); } },
  folder: { about: "Show details of a folder", use: "path=! info=", run: (l) => { const p = l.params.path.replace(/^\/+|\/+$/g, ""); if (p && !tree.folders.includes(p)) fail(`Folder not found: ${p}`); const inside = files().filter((f) => under(p)(f.path)), info: Record<string, unknown> = { path: p || "/", files: inside.length, folders: tree.folders.filter(under(p)).length, size: sizeOf(inside) }; return l.params.info ? String(info[l.params.info] ?? fail(`Unknown info: ${l.params.info}`)) : Object.entries(info).map((x) => x.join("\t")).join("\n"); } },
  folders: { about: "List the folders", use: "folder= total", run: (l) => { const all = tree.folders.filter(under(l.params.folder)); return count(l, all.length, () => [...all].sort().join("\n")); } },
  open: { about: "Open a file", use: `${FILE} newtab`, run: (l) => { const p = target(l); openNote(p, way(l)); return `Opened: ${p}`; } },
  create: { about: "Make a note", use: "name= path= content= template= overwrite open newtab", run: async (l) => {
    const p = l.params, want = (p.path ?? [newNoteFolder(), p.name ?? "Untitled"].filter(Boolean).join("/")).replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.md$/i, "");
    const folder = want.includes("/") ? want.slice(0, want.lastIndexOf("/")) : "", there = markdownPaths().find((x) => x.toLowerCase() === `${want}.md`.toLowerCase());
    let body = p.content ?? "";
    if (p.template) { const r = await fillFromTemplate(template(p.template), want.split("/").pop()!, folder, new Date()); if (!r) fail("The template was cancelled."); body = p.content ? addToNote(r!.text, p.content, { where: "append" }) : r!.text; }
    if (there && l.flags.has("overwrite")) { await backend.historySnapshot(there, await text(there), pref("historyKeep")).catch(() => null); setContent(there, body); if (l.flags.has("open") || l.flags.has("newtab")) openNote(there, way(l)); return `Overwrote: ${there}`; }
    return `Created: ${await make(`${want}.md`, body, l)}`;
  } },
  read: { about: "Read a file", use: FILE, run: async (l) => { const p = target(l); return /\.md$/i.test(p) ? text(p) : new TextDecoder().decode(await backend.fileRead(p)); } },
  append: { about: "Add to the end of a note", use: `${FILE} content=! heading= inline`, run: (l) => add(l, note(l), "append") },
  prepend: { about: "Add to the top of a note", use: `${FILE} content=! heading= inline`, run: (l) => add(l, note(l), "prepend") },
  move: { about: "Move a file, and update the links to it", use: `${FILE} to=!`, run: async (l) => {
    const p = target(l), to = l.params.to.replace(/\\/g, "/").replace(/^\/+/, ""), ext = /\.[^./]+$/.exec(p)?.[0] ?? "";
    if (to === "" || to.endsWith("/") || tree.folders.includes(to)) { const f = to.replace(/\/+$/, ""); await moveEntry(p, f); return `Moved: ${p} -> ${f ? `${f}/` : ""}${p.split("/").pop()}`; }
    const full = to.toLowerCase().endsWith(ext.toLowerCase()) ? to : to + ext;
    if (files().some((f) => f.path === full)) fail(`Already there: ${full}`);
    return (await relocate(p, full)) ? `Moved: ${p} -> ${full}` : fail("The file could not be moved.");
  } },
  rename: { about: "Rename a file, and update the links to it", use: `${FILE} name=!`, run: async (l) => { const p = target(l); const was = new Set(files().map((f) => f.path)); await renameEntry(p, l.params.name); const now = files().find((f) => !was.has(f.path))?.path; return now ? `Renamed: ${p} -> ${now}` : fail("The file could not be renamed."); } },
  delete: { about: "Delete a file", use: `${FILE} permanent`, run: async (l) => { const p = target(l); await trashEntry(p, l.flags.has("permanent") ? "permanent" : undefined); return files().some((f) => f.path === p) ? fail(`The file could not be deleted: ${p}`) : `Deleted: ${p}`; } },

  backlinks: { about: "List the notes that link to a file", use: `${FILE} counts total format=`, run: async (l) => { const p = target(l), rows = [...(await graph()).to].filter(([from, to]) => from !== p && to.has(p)).map(([from, to]) => [from, to.get(p)!] as [string, number]); return count(l, rows.length, () => (l.flags.has("counts") ? table(["file", "count"], rows, l.params.format) : table(["file"], rows.map((r) => [r[0]]), l.params.format))); } },
  links: { about: "List the links in a note", use: `${FILE} total`, run: async (l) => { const p = note(l), g = await graph(), all = [...g.to.get(p)!.keys(), ...[...g.missing].filter(([, m]) => m.has(p)).map(([n]) => `${n} (unresolved)`)]; return count(l, all.length, () => all.join("\n")); } },
  unresolved: { about: "List links to notes that do not exist", use: "total counts verbose format=", run: async (l) => { const rows = [...(await graph()).missing].sort((a, b) => a[0].localeCompare(b[0])).map(([n, m]) => [n, ...(l.flags.has("counts") ? [[...m.values()].reduce((x, y) => x + y, 0)] : []), ...(l.flags.has("verbose") ? [[...m.keys()].join(", ")] : [])]); return count(l, rows.length, () => table(["link", ...(l.flags.has("counts") ? ["count"] : []), ...(l.flags.has("verbose") ? ["sources"] : [])], rows, l.params.format)); } },
  orphans: { about: "List notes that nothing links to", use: "total", run: async (l) => { const g = await graph(), hit = new Set([...g.to].flatMap(([from, to]) => [...to.keys()].filter((x) => x !== from))), all = markdownPaths().filter((p) => !hit.has(p)); return count(l, all.length, () => all.join("\n")); } },
  deadends: { about: "List notes without links", use: "total", run: async (l) => { const all = (await caches()).filter(([, c]) => !c.links?.length && !c.embeds?.length && !c.frontmatterLinks?.length).map(([p]) => p); return count(l, all.length, () => all.join("\n")); } },

  outline: { about: "Show the headings of a note", use: `${FILE} format= total`, run: async (l) => { const hs = parse(await text(note(l))).headings ?? [], f = l.params.format ?? "tree"; return count(l, hs.length, () => (f === "json" ? JSON.stringify(hs.map((h) => ({ level: h.level, heading: h.heading, line: h.position.start.line + 1 })), null, 2) : hs.map((h) => (f === "md" ? `${"#".repeat(h.level)} ${h.heading}` : `${"  ".repeat(h.level - 1)}${h.heading}`)).join("\n"))); } },

  plugins: { about: "List the installed Obsidian plugins", use: "versions format=", run: async (l) => { const v = l.flags.has("versions"); return table(["id", "name", ...(v ? ["version"] : [])], (await scanPlugins()).map((p) => [p.manifest.id, p.manifest.name, ...(v ? [p.manifest.version] : [])]), l.params.format); } },
  "plugins:enabled": { about: "List the plugins that are on", use: "versions format=", run: async (l) => { const v = l.flags.has("versions"); return table(["id", "name", ...(v ? ["version"] : [])], (await scanPlugins()).filter((p) => pluginOn(p.manifest.id)).map((p) => [p.manifest.id, p.manifest.name, ...(v ? [p.manifest.version] : [])]), l.params.format); } },
  plugin: { about: "Show details of a plugin", use: "id=!", run: async (l) => { const { manifest: m } = await community(l.params.id); return [["id", m.id], ["name", m.name], ["version", m.version], ["author", m.author ?? ""], ["description", m.description ?? ""], ["enabled", pluginOn(m.id)]].map((r) => r.join("\t")).join("\n"); } },
  "plugin:enable": { about: "Turn a plugin on (the app asks first in a vault you have not trusted)", use: "id=!", run: async (l) => { return turnOn(l.params.id); } },
  "plugin:disable": { about: "Turn a plugin off", use: "id=!", run: async (l) => { await switchPlugin(await community(l.params.id), false); return `Off: ${l.params.id}`; } },
  "plugin:reload": { about: "Stop a plugin and start it again", use: "id=!", run: async (l) => { const p = await community(l.params.id); if (!pluginOn(l.params.id)) fail(`The plugin is off: ${l.params.id}`); await switchPlugin(p, false); return turnOn(l.params.id); } },
  "plugin:install": { about: "Install a plugin", use: "id=! enable", run: async (l) => { const x = (await listPlugins()).find((p) => p.id === l.params.id) ?? fail(`Plugin not found: ${l.params.id}`); if (!(await installPlugin(x.repo, x.id))) fail("The plugin could not be installed."); return `Installed: ${x.name}${l.flags.has("enable") ? `\n${await turnOn(x.id)}` : ""}`; } },
  "plugin:uninstall": { about: "Delete a plugin (the app asks first)", use: "id=!", run: async (l) => { const p = await community(l.params.id); if (!p.ours) fail("This plugin is in Obsidian's own folder, which the app only reads."); await removePlugin(p); return installedPlugins().some((x) => x.manifest.id === l.params.id) ? fail("The plugin was kept.") : `Deleted: ${l.params.id}`; } },

  aliases: { about: "List other names of notes", use: `${FILE} total verbose active`, run: async (l) => { const rows = (await caches(l)).flatMap(([p, c]) => { const a = c.frontmatter?.aliases ?? c.frontmatter?.alias; return (Array.isArray(a) ? a.map(String) : typeof a === "string" ? a.split(",").map((x) => x.trim()) : []).filter(Boolean).map((x) => [x, p]); }); return count(l, rows.length, () => rows.map((r) => (l.flags.has("verbose") ? r.join("\t") : r[0])).join("\n")); } },
  properties: { about: "List properties of a note or of the vault", use: `${FILE} name= sort= format= total counts active`, run: async (l) => {
    const all = await caches(l), f = l.params.format ?? "yaml";
    if (chosen(l)) { const fm = all[0][1].frontmatter ?? {}; return count(l, Object.keys(fm).length, () => (f === "json" ? JSON.stringify(fm, null, 2) : f === "tsv" ? Object.entries(fm).map(([k, v]) => `${k}\t${typeof v === "object" ? JSON.stringify(v) : v}`).join("\n") : Object.keys(fm).length ? stringifyYaml(fm).trimEnd() : "")); }
    let rows = tally(all.flatMap(([, c]) => Object.keys(c.frontmatter ?? {})), l.params.sort === "count");
    if (l.params.name) { rows = rows.filter((r) => r[0] === l.params.name); return String(rows[0]?.[1] ?? 0); }
    return count(l, rows.length, () => (l.flags.has("counts") ? table(["name", "count"], rows, f) : table(["name"], rows.map((r) => [r[0]]), f)));
  } },
  "property:set": { about: "Set a property of a note", use: `name=! value=! type= ${FILE}`, run: async (l) => { const p = note(l); await props(p, (fm) => { fm[l.params.name] = valueOf(l.params.value, l.params.type, fm[l.params.name]); }); return `Set ${l.params.name}: ${p}`; } },
  "property:remove": { about: "Remove a property from a note", use: `name=! ${FILE}`, run: async (l) => { const p = note(l); await props(p, (fm) => { if (!(l.params.name in fm)) fail(`No such property: ${l.params.name}`); delete fm[l.params.name]; }); return `Removed ${l.params.name}: ${p}`; } },
  "property:read": { about: "Read a property of a note", use: `name=! ${FILE}`, run: async (l) => { const v = parse(await text(note(l))).frontmatter?.[l.params.name]; return v === undefined ? fail(`No such property: ${l.params.name}`) : Array.isArray(v) ? v.map(String).join("\n") : typeof v === "object" ? JSON.stringify(v) : String(v); } },

  random: { about: "Open a random note", use: "folder= newtab", run: (l) => { const p = lot(l); openNote(p, way(l)); return `Opened: ${p}`; } },
  "random:read": { about: "Read a random note", use: "folder=", run: async (l) => { const p = lot(l); return `${p}\n\n${await text(p)}`; } },

  search: { about: "Search the vault for notes", use: "query=! path= limit= format= total case", run: async (l) => { const hits = await find(l); return count(l, hits.length, () => (l.params.format === "json" ? JSON.stringify(hits, null, 2) : hits.join("\n"))); } },
  "search:context": { about: "Search the vault for lines", use: "query=! path= limit= format= case", run: async (l) => { const rows: { file: string; line: number; text: string }[] = []; for (const p of await find(l)) for (const m of await allMatches(l.params.query, p, l.flags.has("case"))) rows.push({ file: p, line: m.line, text: m.text.trim() }); return l.params.format === "json" ? JSON.stringify(rows, null, 2) : rows.map((r) => `${r.file}:${r.line}: ${r.text}`).join("\n"); } },
  "search:open": { about: "Open the search panel", use: "query=", run: (l) => { window.dispatchEvent(new CustomEvent("nosidian:search", { detail: l.params.query ?? "" })); return "Opened."; } },

  sync: { about: "Sync now, or turn automatic sync on or off", use: "on off", run: async (l) => { if (l.flags.has("on") || l.flags.has("off")) { syncPrefs.update((s) => { s.auto = l.flags.has("on"); }); return `Automatic sync: ${l.flags.has("on") ? "on" : "off"}`; } if (!syncReady()) fail("Sync is not set up."); await syncNow(true); return syncPhase() === "error" ? fail("The sync did not finish.") : "Synced."; } },
  "sync:status": { about: "Show how sync is doing", use: "", run: () => (syncReady() ? [["with", syncInfo()?.config.provider ?? ""], ["status", syncPhase()], ["automatic", syncPrefs.state.auto], ["last", syncInfo()?.lastSyncMs ? when(syncInfo()!.lastSyncMs) : "never"]].map((r) => r.join("\t")).join("\n") : "Sync is not set up.") },

  tags: { about: "List the tags", use: `${FILE} sort= total counts format= active`, run: async (l) => { const rows = tally((await caches(l)).flatMap(([, c]) => tagsOf(c)), l.params.sort === "count"); return count(l, rows.length, () => (l.flags.has("counts") ? table(["tag", "count"], rows, l.params.format) : table(["tag"], rows.map((r) => [r[0]]), l.params.format))); } },
  tag: { about: "Show where a tag is used", use: "name=! total verbose", run: async (l) => { const want = `#${l.params.name.replace(/^#/, "").toLowerCase()}`, rows = (await caches()).map(([p, c]) => [p, tagsOf(c).filter((x) => x.toLowerCase() === want || x.toLowerCase().startsWith(`${want}/`)).length] as [string, number]).filter((r) => r[1]), n = rows.reduce((a, r) => a + r[1], 0); return count(l, n, () => [`${want}\t${n}`, ...(l.flags.has("verbose") ? rows.map((r) => r.join("\t")) : [])].join("\n")); } },

  tasks: { about: "List tasks", use: `${FILE} status= total done todo verbose format= active daily`, run: async (l) => {
    let all = await tasksIn(l.flags.has("daily") ? [await daily()] : chosen(l) ? [note(l)] : markdownPaths());
    if (l.flags.has("done")) all = all.filter((x) => /x/i.test(x.status));
    if (l.flags.has("todo")) all = all.filter((x) => x.status === " ");
    if (l.params.status !== undefined) all = all.filter((x) => x.status === l.params.status);
    return count(l, all.length, () => (l.params.format && l.params.format !== "text" ? table(["status", "text", "file", "line"], all.map((x) => [x.status, x.text, x.path, x.line]), l.params.format)
      : l.flags.has("verbose") ? [...new Set(all.map((x) => x.path))].map((p) => [p, ...all.filter((x) => x.path === p).map((x) => `  ${x.line}\t${x.text}`)].join("\n")).join("\n") : all.map((x) => x.text).join("\n")));
  } },
  task: { about: "Show or change a task", use: `ref= ${FILE} line= status= toggle daily done todo`, run: async (l) => {
    const ref = /^(.*):(\d+)$/.exec(l.params.ref ?? "");
    if (l.params.ref && !ref) fail("ref is <path:line>");
    const path = l.flags.has("daily") ? await daily() : note(ref ? { ...l, params: { path: ref[1] } } : l), line = Number(ref?.[2] ?? l.params.line ?? fail("Missing parameter: line=<line>"));
    const lines = (await text(path)).split("\n"), m = TASK.exec(lines[line - 1] ?? "") ?? fail(`No task at ${path}:${line}`);
    const next = l.params.status !== undefined ? [...l.params.status][0] ?? " " : l.flags.has("done") ? "x" : l.flags.has("todo") ? " " : l.flags.has("toggle") ? (/x/i.test(m[2]) ? " " : "x") : null;
    if (next !== null) { lines[line - 1] = `${m[1]}${next}${m[3]}${m[4]}`; setContent(path, lines.join("\n")); }
    return `${path}:${line}\t${lines[line - 1].trim()}`;
  } },

  templates: { about: "List the templates", use: "total", run: (l) => count(l, templateList().length, () => templateList().join("\n")) },
  "template:read": { about: "Read a template", use: "name=! title= resolve", run: async (l) => { const p = template(l.params.name); return l.flags.has("resolve") ? (await fillFromTemplate(p, l.params.title ?? "Untitled", "", new Date()))?.text ?? fail("The template was cancelled.") : readTemplate(p); } },
  "template:insert": { about: "Put a template in the open note", use: "name=!", run: async (l) => { const p = template(l.params.name); if (!active()) fail("No open note."); await insertTemplate(p); return `Inserted: ${p}`; } },

  themes: { about: "List the installed Obsidian themes", use: "versions", run: async (l) => (await scanThemes()).map((x) => (l.flags.has("versions") ? `${x.name}\t${x.version ?? ""}` : x.name)).join("\n") },
  theme: { about: "Show the theme that is on", use: "", run: () => pref("obsidianTheme") || settings.appearance.theme },
  "theme:set": { about: "Put an installed theme on (empty for none)", use: "name=!", run: async (l) => { if (l.params.name && !(await scanThemes()).some((x) => x.name === l.params.name)) fail(`Theme not found: ${l.params.name}`); await applyTheme(l.params.name); return l.params.name ? `Theme: ${l.params.name}` : "No Obsidian theme."; } },
  "theme:install": { about: "Install a theme and put it on", use: "name=! enable", run: async (l) => { const x = (await listThemes()).find((a) => a.name.toLowerCase() === l.params.name.toLowerCase()) ?? fail(`Theme not found: ${l.params.name}`); return (await installTheme(x)) ? `Installed: ${x.name}` : fail("The theme could not be installed."); } },
  "theme:uninstall": { about: "Delete a theme (the app asks first)", use: "name=!", run: async (l) => { const x = (await scanThemes()).find((a) => a.name === l.params.name) ?? fail(`Theme not found: ${l.params.name}`); if (!x.ours) fail("This theme is in Obsidian's own folder, which the app only reads."); await removeTheme(x); return (await scanThemes()).some((a) => a.name === x.name) ? fail("The theme was kept.") : `Deleted: ${x.name}`; } },
  snippets: { about: "List the CSS snippets", use: "", run: async () => (await scanSnippets()).map((s) => s.name).join("\n") },
  "snippets:enabled": { about: "List the CSS snippets that are on", use: "", run: async () => (await scanSnippets()).filter((s) => dev.state.snippetsOn?.[s.name]).map((s) => s.name).join("\n") },
  "snippet:enable": { about: "Turn a snippet on", use: "name=!", run: async (l) => { const s = await snippet(l.params.name); setSnippetOn(s, true); return `On: ${s}`; } },
  "snippet:disable": { about: "Turn a snippet off", use: "name=!", run: async (l) => { const s = await snippet(l.params.name); setSnippetOn(s, false); return `Off: ${s}`; } },

  unique: { about: "Make a note with a unique name", use: "name= content= paneType= open", run: async (l) => { const folder = newNoteFolder(), name = [zettelId(), l.params.name].filter(Boolean).join(" "); return `Created: ${await make(`${folder ? `${folder}/` : ""}${name}.md`, l.params.content ?? "", l)}`; } },

  vault: { about: "Show details of the vault", use: "info=", run: (l) => { const v = vault()!, all = files(), info: Record<string, unknown> = { name: v.meta.name, path: v.root, files: all.length, folders: tree.folders.length, size: sizeOf(all) }; return l.params.info ? String(info[l.params.info] ?? fail(`Unknown info: ${l.params.info}`)) : Object.entries(info).map((x) => x.join("\t")).join("\n"); } },
  vaults: { about: "List the vaults", use: "total verbose", run: (l) => count(l, settings.recentVaults.length, () => settings.recentVaults.map((v) => (l.flags.has("verbose") ? `${v.name}\t${v.path}` : v.name)).join("\n")) },
  "vault:open": { about: "Go to another vault", use: "name=!", run: async (l) => { await toVault(l.params.name); return `Vault: ${vault()?.meta.name}`; } },

  web: { about: "Open a web page in the web viewer", use: "url=! newtab", run: (l) => { if (!webViewerOn()) fail("The web viewer is off in Settings, or not in this version of the app."); const url = toAddress(l.params.url, "") || fail(`Not a web address: ${l.params.url}`); openWebTab(url); return `Opened: ${url}`; } },

  wordcount: { about: "Count the words of a note", use: `${FILE} words characters`, run: async (l) => { const s = stats(await text(note(l))); return l.flags.has("words") ? String(s.words) : l.flags.has("characters") ? String(s.chars) : `words\t${s.words}\ncharacters\t${s.chars}`; } },

  tabs: { about: "List the open tabs", use: "", run: () => everyTab().join("\n") },
  "tab:open": { about: "Open a file in a new tab", use: "file=!", run: (l) => { const p = target(l); openNote(p, "tab"); return `Opened: ${p}`; } },
  "tab:close": { about: "Close a tab", use: FILE, run: (l) => { const p = target(l); closeTab(p); return `Closed: ${p}`; } },
  workspace: { about: "Show the panes and their tabs", use: "", run: () => paneIds().map((id, i) => [`Pane ${i + 1}${id === focusedPane() ? " (in use)" : ""}`, ...paneTabs(id).map((p) => `  ${p === paneActive(id) ? "*" : "-"} ${tabText(p)}`)].join("\n")).join("\n") },
  workspaces: { about: "List the saved workspaces", use: "total", run: (l) => count(l, workspaces.state.list.length, () => workspaces.state.list.map((w) => w.name).join("\n")) },
  "workspace:save": { about: "Save the layout as a workspace (the one in use without a name)", use: "name=", run: (l) => { if (!workspacesOn()) fail("Workspaces are off in Settings."); const name = l.params.name?.trim() || workspaces.state.active || fail("Missing parameter: name=<name>"); saveWorkspace(name); return `Saved: ${name}`; } },
  "workspace:load": { about: "Go to a saved workspace", use: "name=!", run: async (l) => { const w = saved(l.params.name); await loadWorkspace(w); return `Workspace: ${w}`; } },
  "workspace:delete": { about: "Delete a saved workspace", use: "name=!", run: (l) => { const w = saved(l.params.name); deleteWorkspace(w); return `Deleted: ${w}`; } },
  recents: { about: "List the files opened lately", use: "total", run: (l) => count(l, profile.recent.length, () => profile.recent.map((r) => r.path).join("\n")) },
};

function lot(l: Line): string { const all = markdownPaths().filter(under(l.params.folder)); return all[Math.floor(Math.random() * all.length)] ?? fail("No notes there."); }
async function find(l: Line): Promise<string[]> {
  const hits = (await searchVault(l.params.query, { matchCase: l.flags.has("case"), limit: 1_000_000 })).map((h) => h.path).filter(under(l.params.path));
  return l.params.limit ? hits.slice(0, Number(l.params.limit)) : hits;
}
const usage = (c: Cmd) => (c.use === "*" ? "[command]" : c.use.split(/\s+/).filter(Boolean).map((x) => { const k = x.replace(/=!?$/, ""); return x.endsWith("=!") ? `${k}=<${k}>` : x.endsWith("=") ? `[${k}=<${k}>]` : `[${k}]`; }).join(" "));
function help(name?: string): string {
  if (name) { const c = CLI[name] ?? fail(`Unknown command: ${name}`); return `${name} ${usage(c)}\n\n${c.about}`; }
  const wide = Math.max(...Object.keys(CLI).map((k) => k.length));
  return `nosidian-cli [vault=<name>] <command> [name=<value>] [flag]\n\n${Object.entries(CLI).map(([k, c]) => `  ${k.padEnd(wide)}  ${c.about}`).join("\n")}\n\nA file is named with file=<name> as in a link, or path=<path>; without either, the open note is meant.\nIn content, \\n is a new line and \\t a tab. Add --copy to copy the answer.\nhelp <command> shows what a command takes.`;
}

async function toVault(want: string): Promise<void> {
  const open = vault();
  if (open && (open.root === want || open.meta.name.toLowerCase() === want.toLowerCase())) return;
  const v = settings.recentVaults.find((x) => x.path === want) ?? settings.recentVaults.find((x) => x.name.toLowerCase() === want.toLowerCase()) ?? fail(`Vault not found: ${want}`);
  if (!(await openVaultAt(v.path))) fail(`The vault could not be opened: ${want}`);
}

export interface Ask { args?: string[]; line?: string; cwd?: string }
export async function runCli(ask: Ask): Promise<{ out: string; code: number }> {
  try {
    const l = readLine(ask.line !== undefined ? splitLine(ask.line) : ask.args ?? []);
    const name = l.cmd || "help", c = CLI[name] ?? fail(`Unknown command: ${name}. Try: help`);
    const wrong = checkLine(l, c.use);
    if (wrong) return { out: `${wrong}\n\n${name} ${usage(c)}`, code: 2 };
    if (l.vault) await toVault(l.vault);
    else if (ask.cwd) { const at = vaultOfPath(`${ask.cwd}/x`, settings.recentVaults.map((v) => v.path)); if (at) await toVault(at.root); }
    if (!vault() && !["help", "version", "vaults", "vault:open"].includes(name)) fail("No vault is open.");
    const out = String((await c.run(l)) ?? "");
    // What was written is on disk, and found by a search, before the next command.
    await flushAll();
    return { out, code: 0 };
  } catch (e) { return { out: e instanceof Error ? e.message : String((e as { detail?: string })?.detail ?? e), code: 1 }; }
}

/** Command names with what they take, for completion in the terminal. */
export const cliNames = (): Record<string, string[]> => Object.fromEntries(Object.entries(CLI).map(([k, c]) => [k, c.use === "*" ? [] : c.use.split(/\s+/).filter(Boolean).map((x) => x.replace("!", ""))]));

const invoke = async <T>(cmd: string, args?: Record<string, unknown>) => (await import("@tauri-apps/api/core")).invoke<T>(cmd, args);
let listening: Promise<unknown> | null = null, up = false;
/** Answer the command line while it is turned on. */
export async function startCli(): Promise<void> {
  // Going to another vault leaves it running: the request that asked for that waits for its answer.
  if (!inTauri() || up) return;
  up = true;
  const { listen } = await import("@tauri-apps/api/event");
  listening ??= listen<{ id: number; body: string }>("cli-request", async ({ payload }) => {
    let ask: Ask & { names?: boolean } = {};
    try { ask = JSON.parse(payload.body) as typeof ask; } catch { /* answered as an empty line */ }
    const r = ask.names ? { out: JSON.stringify(cliNames()), code: 0 } : await runCli(ask);
    await invoke("cli_respond", { id: payload.id, body: JSON.stringify(r) }).catch(() => undefined);
  });
  await listening;
  await invoke("cli_start").catch((e: unknown) => { up = false; throw e; });
}
export const stopCli = (): Promise<void> => { up = false; return invoke("cli_stop"); };
