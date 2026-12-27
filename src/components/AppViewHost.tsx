// Renders a full-page app view tab (dashboard, graph, flashcards...). Each
// view is loaded on first use to keep startup fast.
import { ErrorBoundary, Match, Show, Suspense, Switch, lazy, type JSX } from "solid-js";
import { noteTitle } from "../lib/markdown";
import { lastNote } from "../state/panes";
import { t } from "../i18n";
import { PluginPaneView } from "./PluginPane";
import { viewOf } from "../state/views";
import { closeTab } from "../state/vault";
import { setZenPage } from "../state/ui";
import { StartPage } from "./StartPage";
import { isChunkError, reloadForNewBuild } from "../web/chunks";

const Dashboard = lazy(() => import("./dashboard/Dashboard"));
const GraphView = lazy(() => import("./graph/GraphView"));
const LanguageStudio = lazy(() => import("./LanguageStudio"));
const Flashcards = lazy(() => import("./flashcards/Flashcards"));
const Projects = lazy(() => import("./projects/Projects"));
const MediaShelf = lazy(() => import("./media/MediaShelf"));
const People = lazy(() => import("./people/People"));
const Meditation = lazy(() => import("./wellbeing/Meditation"));
const Bookmarks = lazy(() => import("./Bookmarks"));
const SiteStudio = lazy(() => import("./site/SiteStudio"));
const Mood = lazy(() => import("./wellbeing/Mood"));
const Habits = lazy(() => import("./wellbeing/Habits"));
const WebView = lazy(() => import("./web/WebView"));
const ConflictView = lazy(() => import("./ConflictView"));
const OutlinePanel = lazy(() => import("./OutlinePanel").then((m) => ({ default: m.OutlinePanel })));
const LinksPanel = lazy(() => import("./LinksPanel").then((m) => ({ default: m.LinksPanel })));

/** A panel as a pane of its own, about the note used last in the other panes. */
function LinkedView(props: { fill?: boolean; children: (path: string) => JSX.Element }) {
  return (
    <div class="linked-view" classList={{ fill: props.fill }}>
      <Show when={lastNote()} keyed fallback={<p class="empty">{t("empty-title")}</p>}>
        {(path) => <><h1 class="linked-title" dir="auto">{noteTitle(path)}</h1>{props.children(path)}</>}
      </Show>
    </div>
  );
}
/** Old saved "app:zen" tabs close and open the Zen page instead. */
function ZenRedirect(props: { path: string }) {
  queueMicrotask(() => { closeTab(props.path); setZenPage(true); });
  return null;
}

/** A view that failed to load (usually an app update in the browser version): offer a reload. */
function ViewLoadError(props: { err: unknown; retry: () => void }) {
  console.error(props.err);
  const stale = isChunkError(props.err);
  if (stale) reloadForNewBuild();
  return (
    <div class="empty view-error">
      <p>{t(stale ? "view-update-ready" : "view-load-failed")}</p>
      <div class="row">
        <button class="btn primary" onClick={() => (stale ? location.reload() : props.retry())}>{t(stale ? "view-reload" : "retry")}</button>
      </div>
    </div>
  );
}

export function AppViewHost(props: { path: string }) {
  return (
    <div class="app-view view-content" data-view={viewOf(props.path)}>
      <ErrorBoundary fallback={(err, retry) => <ViewLoadError err={err} retry={retry} />}>
      <Suspense fallback={<p class="empty">{t("loading")}</p>}>
        <Switch>
          <Match when={viewOf(props.path).startsWith("plugin:")}><PluginPaneView type={props.path.slice(11)} /></Match>
          <Match when={viewOf(props.path) === "start"}><StartPage /></Match>
          <Match when={viewOf(props.path) === "dashboard"}><Dashboard /></Match>
          <Match when={viewOf(props.path) === "graph"}><GraphView /></Match>
          <Match when={viewOf(props.path) === "flashcards"}><Flashcards /></Match>
          <Match when={viewOf(props.path) === "language"}><LanguageStudio /></Match>
          <Match when={viewOf(props.path) === "projects"}><Projects /></Match>
          <Match when={viewOf(props.path) === "media"}><MediaShelf /></Match>
          <Match when={viewOf(props.path) === "people"}><People /></Match>
          <Match when={viewOf(props.path) === "meditation"}><Meditation /></Match>
          <Match when={viewOf(props.path) === "mood"}><Mood /></Match>
          <Match when={viewOf(props.path) === "habits"}><Habits /></Match>
          <Match when={viewOf(props.path) === "bookmarks"}><Bookmarks /></Match>
          <Match when={viewOf(props.path) === "site"}><SiteStudio /></Match>
          <Match when={viewOf(props.path) === "web"}><WebView path={props.path} /></Match>
          <Match when={viewOf(props.path) === "conflicts"}><ConflictView /></Match>
          <Match when={viewOf(props.path) === "linked-outline"}><LinkedView>{(p) => <OutlinePanel path={p} />}</LinkedView></Match>
          <Match when={viewOf(props.path) === "linked-graph"}><LinkedView fill>{(p) => <GraphView path={p} />}</LinkedView></Match>
          <Match when={viewOf(props.path) === "linked-links"}><LinkedView>{(p) => <LinksPanel path={p} />}</LinkedView></Match>
          <Match when={viewOf(props.path) === "zen"}><ZenRedirect path={props.path} /></Match>
        </Switch>
      </Suspense>
      </ErrorBoundary>
    </div>
  );
}
