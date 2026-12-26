// Starred notes, headings, blocks, folders, searches and graphs, in groups.
import { For, Match, Show, Switch, createSignal } from "solid-js";
import { ChevronRight, FileText, Folder, FolderPlus, Hash, Pencil, Search, StarOff, Waypoints } from "lucide-solid";
import { openMenu, type MenuItem } from "./ContextMenu";
import { hoverRow, leaveRow } from "./HoverPreview";
import { revealInFiles } from "./FileTree";
import { openFromPanel } from "./listParts";
import { t } from "../i18n";
import { findAnchor } from "../lib/anchors";
import { noteTitle } from "../lib/markdown";
import { askText, toast } from "../state/ui";
import { addGroup, moveStar, removeStar, starKey, starTree, updateStar, type StarItem } from "../state/stars";
import { activePath, contents, ensureLoaded, tree } from "../state/vault";
import { openView } from "../state/views";
import { revealLine } from "./Editor";

const [closed, setClosed] = createSignal<ReadonlySet<string>>(new Set<string>());
const [dragged, setDragged] = createSignal<StarItem | null>(null);
const [over, setOver] = createSignal<{ key: string; where: "before" | "after" | "inside" } | null>(null);

function label(x: StarItem): string {
  if (x.title) return x.title;
  if (x.type === "search") return x.query ?? "";
  if (x.type === "graph") return t("view-graph");
  if (x.type === "folder") return x.path?.split("/").pop() ?? "";
  return x.subpath ? x.subpath.replace(/^#\^?/, "") : noteTitle(x.path ?? "");
}

async function openStar(x: StarItem): Promise<void> {
  if (x.type === "search") { window.dispatchEvent(new CustomEvent("nosidian:search", { detail: x.query })); return; }
  if (x.type === "folder") { revealInFiles(x.path!); return; }
  if (x.type === "graph") {
    const { graphPrefs } = await import("../state/graphPrefs");
    if (x.options) graphPrefs.update((g) => { Object.assign(g, JSON.parse(JSON.stringify(x.options))); });
    void openView("graph");
    return;
  }
  if (!tree.notes.some((n) => n.path === x.path) && !tree.files?.some((f) => f.path === x.path)) { toast(t("star-missing", { name: x.path ?? "" }), true); return; }
  openFromPanel(x.path!);
  if (!x.subpath) return;
  await ensureLoaded(x.path!);
  const at = findAnchor(contents[x.path!] ?? "", x.subpath.slice(1));
  if (at) revealLine(x.path!, at.line);
}

async function newGroup(): Promise<void> {
  const name = (await askText(t("star-new-group"), "", t("action-create")))?.trim();
  if (name) addGroup(name);
}

function starMenu(e: MouseEvent, x: StarItem): void {
  const groups = starTree().filter((g) => g.type === "group" && g !== x);
  openMenu(e, [
    { label: t("action-rename"), icon: <Pencil />, run: async () => {
      const name = await askText(t("action-rename"), label(x), t("action-rename"));
      if (name !== null) updateStar(starKey(x), (s) => { s.title = name.trim() || undefined; });
    } },
    ...groups.map((g, i): MenuItem => ({ label: t("star-move-to", { name: label(g) }), icon: <Folder />, sep: i === 0, run: () => moveStar(x, g, "inside") })),
    { label: t("star-new-group"), icon: <FolderPlus />, sep: !groups.length, run: () => void newGroup() },
    { label: x.type === "group" ? t("star-ungroup") : t("action-unstar"), icon: <StarOff />, danger: true, sep: true, run: () => removeStar(x) },
  ]);
}

function StarRow(props: { item: StarItem; depth: number }) {
  const x = props.item, key = starKey(x);
  const open = () => !closed().has(key);
  const flip = () => { const s = new Set(closed()); if (!s.delete(key)) s.add(key); setClosed(s); };
  const placeAt = (e: DragEvent): "before" | "after" | "inside" => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return x.type === "group" && y > 0.25 && (y < 0.75 || open()) ? "inside" : y < 0.5 ? "before" : "after";
  };
  return (
    <li>
      <button
        class="list-row inline star-row"
        classList={{ active: !!x.path && !x.subpath && activePath() === x.path }}
        style={{ "padding-inline-start": `${10 + props.depth * 16}px` }}
        data-drop={over()?.key === key ? over()!.where : undefined}
        aria-expanded={x.type === "group" ? open() : undefined}
        draggable={true}
        onDragStart={(e) => { setDragged(x); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", label(x)); }}
        onDragEnd={() => { setDragged(null); setOver(null); }}
        onDragOver={(e) => { if (!dragged() || dragged() === x) return; e.preventDefault(); e.stopPropagation(); setOver({ key, where: placeAt(e) }); }}
        onDragLeave={() => over()?.key === key && setOver(null)}
        onDrop={(e) => { const d = dragged(); if (!d) return; e.preventDefault(); e.stopPropagation(); moveStar(d, x, placeAt(e)); setOver(null); setDragged(null); }}
        onClick={() => (x.type === "group" ? flip() : void openStar(x))}
        onContextMenu={(e) => starMenu(e, x)}
        onMouseMove={(e) => x.type === "file" && hoverRow(e, x.path!)}
        onMouseLeave={leaveRow}
      >
        <Switch fallback={<FileText aria-hidden="true" />}>
          <Match when={x.type === "group"}><ChevronRight class="tag-caret flip-rtl" classList={{ open: open() }} aria-hidden="true" /></Match>
          <Match when={x.type === "folder"}><Folder aria-hidden="true" /></Match>
          <Match when={x.type === "search"}><Search aria-hidden="true" /></Match>
          <Match when={x.type === "graph"}><Waypoints aria-hidden="true" /></Match>
          <Match when={x.subpath}><Hash aria-hidden="true" /></Match>
        </Switch>
        <span class="list-title" dir="auto" title={x.path ? x.path + (x.subpath ?? "") : label(x)}>{label(x)}</span>
        <Show when={x.type === "group"}><span class="count">{x.items?.length ?? 0}</span></Show>
      </button>
      <Show when={x.type === "group" && open() && x.items?.length}>
        <ul class="star-group"><For each={x.items}>{(y) => <StarRow item={y} depth={props.depth + 1} />}</For></ul>
      </Show>
    </li>
  );
}

export function StarredPanel() {
  return (
    <div class="panel" onDragOver={(e) => dragged() && e.preventDefault()} onDrop={(e) => { const d = dragged(); if (d) { e.preventDefault(); moveStar(d, null, "after"); setDragged(null); } }}>
      <div class="panel-head">
        <h2 class="section-title">{t("tab-starred")}</h2>
        <button class="icon-btn sm" title={t("star-new-group")} aria-label={t("star-new-group")} onClick={() => void newGroup()}><FolderPlus /></button>
      </div>
      <Show when={starTree().length} fallback={<p class="empty">{t("no-starred")}</p>}>
        <ul class="list"><For each={starTree()}>{(x) => <StarRow item={x} depth={0} />}</For></ul>
      </Show>
    </div>
  );
}
