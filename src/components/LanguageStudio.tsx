import { For, Show, createMemo, createSignal } from "solid-js"
import { Brain, Headphones, Play, Settings, ArrowRight, Plus } from "lucide-solid"
import { dir, t } from "../i18n"
import { cardsEnabled, data, languageEnabled, launch, study } from "../state/videoStudy"
import { openView } from "../state/views"
import { createNote } from "../state/vault"
import { corpus } from "../state/corpus"
import { stamp, videos, videoBody, type Video } from "../core/videoStudy"
import { VideoSettings, practiceAt } from "./VideoStudy"
import { startStudy } from "./flashcards/study-state"

async function settingsTab(tab: "features" | "learn") {
  const { openSettings } = await import("./settings/SettingsWindow")
  openSettings(tab)
}

export default function LanguageStudio() {
  const [page, setPage] = createSignal("lp-videos")
  const [lastPage, setLastPage] = createSignal("lp-videos")
  function toggleSettings() {
    if (page() === "lp-options") return setPage(lastPage())
    setLastPage(page())
    setPage("lp-options")
  }
  const [url, setUrl] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
  const [query, setQuery] = createSignal("")
  const needle = createMemo(() => query().trim().toLocaleLowerCase())
  const matches = (...values: string[]) => !needle() || values.some(value => (value || "").toLocaleLowerCase().includes(needle()))
  const library = createMemo(() => {
    const found = new Map<string, Video>()
    for (const n of corpus()) {
      if (!n.content.includes("vid")) continue
      for (const v of videos(n.content, n.path)) found.set(v.id, v)
    }
    for (const c of [...data.queue, ...data.clips]) {
      if (!found.has(c.video.id)) found.set(c.video.id, c.video)
    }
    return Array.from(found.values()).sort((a,b) =>
      (data.tracks[b.id]?.pos || 0) - (data.tracks[a.id]?.pos || 0))
  })
  const due = () => data.queue.filter(q => !q.done).sort((a,b)=>a.due.localeCompare(b.due))
  const deck = () => data.clips.find(c => c.card)?.deck
  async function add() {
    const video = videoBody(url().trim().split(/\s/)[0])
    if (busy()) return
    setError("")
    if (!video) return setError(t("lp-invalid-url"))
    const existing = library().find(v => v.id === video.id)
    if (existing) return launch([existing])
    setBusy(true)
    try {
      const path = await createNote("YouTube "+video.id, undefined, "```vid\nhttps://www.youtube.com/watch?v="+video.id+"\n```\n", false, true)
      if (!path) return setError(t("lp-write"))
      setUrl("")
      launch([{ ...video, path, title: "YouTube · "+video.id }])
    } catch { setError(t("lp-save-error")) } finally { setBusy(false) }
  }
  return <main class="language-hub" dir={dir()}>
    <Show when={languageEnabled()} fallback={<p>{t("lp-enable")} <button class="btn" onClick={()=>void settingsTab("features")}>{t("stab-features")}</button></p>}>
      <header><Headphones/><h1>{t("view-language")}</h1>
        <button class="btn ghost" onClick={()=>void settingsTab("learn")}>{t("learn-open-guide")}</button>
        <Show when={cardsEnabled()}><button class="btn" onClick={()=>void openView("flashcards")}><Brain/>{t("view-flashcards")}</button></Show>
        <button class="btn ghost" aria-label={t("lp-preferences")} aria-pressed={page()==="lp-options"} title={t("lp-preferences")} onClick={toggleSettings}><Settings/></button>
      </header>
      <Show when={page()!=="lp-options"} fallback={<><button class="btn ghost" onClick={toggleSettings}><ArrowRight/>{t("lp-return")}</button><VideoSettings/></>}>
        <nav><For each={["lp-videos","lp-phrases","lp-practice-queue"] as const}>{(label,i)=>
          <button class="btn" aria-pressed={page()===label} onClick={()=>{setPage(label);setQuery("")}}>{t(label)} <bdi>{[library().length,data.clips.length,due().length][i()]}</bdi></button>
        }</For></nav>
        <Show when={query() || library().length || data.clips.length || due().length}>
          <input class="input language-search" type="search" dir="auto" placeholder={t("lp-find")} aria-label={t("lp-find")} value={query()} onInput={e=>setQuery(e.currentTarget.value)}/>
        </Show>
        <Show when={page()==="lp-videos"}>
          <Show when={!query().trim()}>
            <h2>{t("lp-welcome")}</h2>
            <p>{t("lp-intro")}</p>
            <form onSubmit={e=>{e.preventDefault();void add()}}>
              <input class="input" dir="ltr" type="text" inputmode="url" required placeholder="https://youtu.be/…" aria-label={t("lp-url")} value={url()} onInput={e=>{setUrl(e.currentTarget.value);setError("")}}/>
              <button type="submit" class="btn primary" disabled={busy() || !url().trim()}><Plus/>{t("lp-begin")}</button>
            </form>
            <Show when={error()}><p role="alert">{error()}</p></Show>
          </Show>
          <For each={library().filter(v=>matches(v.title,v.path))} fallback={<Show when={query().trim()}><p role="status">{t("lp-no-results")}</p></Show>}>{v=><button class="language-item" onClick={()=>launch([v])}>
            <Play/><span><strong dir="auto">{v.title}</strong><small dir="ltr">{v.path}</small></span>
            <bdi>{data.tracks[v.id]?.pos && (data.tracks[v.id]?.options?.resume ?? data.prefs.resume)?t("lp-resume-at")+" "+stamp(data.tracks[v.id].pos):t("lp-start")}</bdi>
          </button>}</For>
        </Show>
        <Show when={page()==="lp-phrases"}>
          <Show when={cardsEnabled()&&deck()}><button class="btn primary" onClick={()=>{startStudy("#"+deck()!.replace(/^#/,""));void openView("flashcards")}}>{t("lp-listening-review")}</button></Show>
          <For each={data.clips.filter(c=>matches(c.text,c.tr||"",c.video.title,c.sentence))} fallback={<p>{query().trim()?t("lp-no-results"):t("lp-save-hint")}</p>}>{c=>
            <article class="language-item"><button class="btn" onClick={()=>practiceAt(c.video,c.a)}>{stamp(c.a)}</button>
            <span><strong dir="auto">{c.text}</strong><small dir="auto">{c.tr||c.video.title}</small></span>
            <Show when={cardsEnabled()}><Show when={c.card} fallback={<button class="btn" onClick={()=>study.update(d=>{
              const clip=d.clips.find(x=>x.id===c.id)
              if(clip&&!clip.card){clip.card="listen-"+clip.id;clip.deck=data.profiles[c.lang]?.tag||"flashcards/videos/"+c.lang}
            })}>{t("lp-make-card")}</button>}><button class="btn" onClick={()=>{startStudy("#"+(c.deck||"flashcards/videos").replace(/^#/,""));void openView("flashcards")}}><Brain/>{t("lp-review")}</button></Show></Show></article>
          }</For>
        </Show>
        <Show when={page()==="lp-practice-queue"}>
          <For each={due().filter(q=>matches(q.text,q.tr||"",q.video.title))} fallback={<p>{query().trim()?t("lp-no-results"):t("lp-queue-hint")}</p>}>{q=>
            <button class="language-item" onClick={()=>practiceAt(q.video,q.a,2)}><Play/><span><strong dir="auto">{q.text||q.video.title}</strong><small dir="auto">{q.video.title} · {stamp(q.a)}</small></span><bdi>{q.due}</bdi></button>
          }</For>
        </Show>
      </Show>
    </Show>
  </main>
}
