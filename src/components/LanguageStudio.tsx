import { For, Show, createEffect, createMemo, createSignal, onMount } from "solid-js"
import { Brain, FileText, Flame, Headphones, Play, Search, Settings, ArrowRight, Plus, Trash2 } from "lucide-solid"
import { dir, t } from "../i18n"
import { cardsEnabled, data, languageEnabled, launch, learnTitle, learnTitles, practiceDefaults, study, titleOf } from "../state/videoStudy"
import { openView } from "../state/views"
import { createNote } from "../state/vault"
import { openWebLink } from "../state/webViewer"
import { toast } from "../state/ui"
import { corpus, loadAllNotes } from "../state/corpus"
import { day, plainText, said, searchText, stamp, streak, videos, videoBody, type Video } from "../core/videoStudy"
import { languageName, VideoSettings, practiceAt } from "./VideoStudy"
import { startStudy } from "./flashcards/study-state"

async function settingsTab(tab: "features" | "learn") {
  const { openSettings } = await import("./settings/SettingsWindow")
  openSettings(tab)
}

/** A line with the searched words marked. */
function Marked(p: { text: string; find: string }) {
  const parts = () => {
    const at = p.text.toLocaleLowerCase().indexOf(p.find.trim().toLocaleLowerCase()), n = p.find.trim().length
    return at < 0 || !n ? [p.text, "", ""] : [p.text.slice(0, at), p.text.slice(at, at + n), p.text.slice(at + n)]
  }
  return <>{parts()[0]}<Show when={parts()[1]}><mark>{parts()[1]}</mark></Show>{parts()[2]}</>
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
  const [lang, setLang] = createSignal("")
  const [order, setOrder] = createSignal("recent")
  const needle = createMemo(() => plainText(query()))
  const matches = (...values: string[]) => !needle() || values.some(value => plainText(value || "").includes(needle()))
  const langOf = (id: string) => data.tracks[id]?.options.lang ?? data.prefs.lang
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
  onMount(() => void loadAllNotes())
  createEffect(() => void learnTitles(library()))
  const langs = createMemo(() => [...new Set(library().map(v => langOf(v.id)))].sort())
  const saves = createMemo(() => data.clips.reduce((n, c) => n.set(c.video.id, (n.get(c.video.id) ?? 0) + 1), new Map<string, number>()))
  const shown = createMemo(() => {
    const list = library().filter(v => (!lang() || langOf(v.id) === lang()) && matches(titleOf(v), v.path))
    if (order() === "title") list.sort((a, b) => titleOf(a).localeCompare(titleOf(b)))
    if (order() === "saved") list.sort((a, b) => (saves().get(b.id) ?? 0) - (saves().get(a.id) ?? 0))
    return list
  })
  /** The lines of every video, made once, when the first search starts. */
  const lines = createMemo(() => needle().length > 1 ? library().map(v => ({ v, text: searchText(data.tracks[v.id]?.rows ?? []) })) : [])
  const spoken = createMemo(() => {
    let left = 60
    return lines().filter(x => !lang() || langOf(x.v.id) === lang()).flatMap(({ v, text }) => {
      const found = left > 0 ? said(text, query(), Math.min(left, 12)) : []
      left -= found.length
      return found.length ? [{ v, rows: found.map(i => data.tracks[v.id].rows[i]) }] : []
    })
  })
  const saidPhrases = createMemo(() => needle() ? data.clips.filter(c => (!lang() || c.lang === lang()) && matches(c.text, c.tr || "", c.sentence)) : [])
  const heardPart = (id: string) => {
    const rows = data.tracks[id]?.rows, end = rows?.length ? rows[rows.length - 1].b : 0
    return end ? Math.min(100, Math.round((data.tracks[id].pos / end) * 100)) : 0
  }
  const goal = () => data.prefs.goal ?? practiceDefaults().goal
  const minutes = () => Math.floor((data.days[day()]?.s ?? 0) / 60)
  const days = () => streak(data.days, day)
  function forget(id: string) {
    study.update(d => { d.clips = d.clips.filter(c => c.id !== id) })
    toast(t("lp-removed"))
  }
  async function phrasesNote() {
    const list = data.clips.filter(c => !lang() || c.lang === lang())
    const clean = (s: string) => s.replace(/\s+/g, " ").trim()
    const body = [...new Set(list.map(c => c.video.id))].map(id => {
      const mine = list.filter(c => c.video.id === id)
      return `## ${clean(titleOf(mine[0].video))}\n\n${mine.map(c => `- **${clean(c.text)}**${c.tr ? `: ${clean(c.tr)}` : ""} ([${stamp(c.a)}](${c.url}))`).join("\n")}\n`
    }).join("\n")
    if (await createNote(`${t("lp-phrases")} ${day()}`, undefined, body) === null) toast(t("lp-write"), true)
  }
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
      const title = await learnTitle(video.id)
      const name = title.replace(/[\\/:*?"<>|#^\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "YouTube "+video.id
      const path = await createNote(name, undefined, "```vid\nhttps://www.youtube.com/watch?v="+video.id+(title ? "\nTitle: "+title : "")+"\n```\n", false, true)
      if (!path) return setError(t("lp-write"))
      setUrl("")
      launch([{ ...video, path, title: title || "YouTube · "+video.id }])
    } catch { setError(t("lp-save-error")) } finally { setBusy(false) }
  }
  function VideoRow(p: { v: Video }) {
    const v = p.v, track = () => data.tracks[v.id]
    return <button class="language-item video" onClick={()=>launch([v])}>
      <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" loading="lazy" onError={e=>{e.currentTarget.style.visibility="hidden"}}/>
      <span><strong dir="auto">{titleOf(v)}</strong>
        <small>{languageName(langOf(v.id))}<Show when={saves().get(v.id)}>{n=><> · {t("lp-n-saved", { n: n() })}</>}</Show><Show when={!track()?.rows.length}> · {t("lp-no-text")}</Show></small>
        <Show when={heardPart(v.id)}>{n=><progress max="100" value={n()} aria-label={t("lp-heard-part")}/>}</Show></span>
      <bdi>{track()?.pos && (track()?.options?.resume ?? data.prefs.resume)?t("lp-resume-at")+" "+stamp(track()!.pos):t("lp-start")}</bdi>
    </button>
  }
  return <main class="language-hub" dir={dir()}>
    <Show when={languageEnabled()} fallback={<p>{t("lp-enable")} <button class="btn" onClick={()=>void settingsTab("features")}>{t("stab-features")}</button></p>}>
      <header><Headphones/><h1>{t("view-language")}</h1>
        <button class="btn ghost" onClick={()=>void settingsTab("learn")}>{t("learn-open-guide")}</button>
        <Show when={cardsEnabled()}><button class="btn" onClick={()=>void openView("flashcards")}><Brain/>{t("view-flashcards")}</button></Show>
        <button class="btn ghost" aria-label={t("lp-preferences")} aria-pressed={page()==="lp-options"} title={t("lp-preferences")} onClick={toggleSettings}><Settings/></button>
      </header>
      <Show when={page()!=="lp-options"} fallback={<><button class="btn ghost" onClick={toggleSettings}><ArrowRight/>{t("lp-return")}</button><VideoSettings/></>}>
        <div class="language-today">
          <Show when={goal()}><progress max={goal()} value={Math.min(minutes(), goal())} aria-label={t("lp-goal")}/></Show>
          <span>{t("lp-today-minutes", { minutes: minutes(), goal: goal() })}</span>
          <span>{t("lp-today-phrases", { n: data.days[day()]?.p ?? 0 })}</span>
          <Show when={days() > 1}><span><Flame aria-hidden="true"/>{t("lp-streak", { n: days() })}</span></Show>
        </div>
        <Show when={query() || library().length || data.clips.length || due().length}>
          <div class="language-tools">
            <label class="language-search"><Search aria-hidden="true"/><input class="input" type="search" dir="auto" placeholder={t("lp-find-said")} aria-label={t("lp-find-said")} value={query()} onInput={e=>setQuery(e.currentTarget.value)}/></label>
            <Show when={langs().length > 1}><select class="input" aria-label={t("lp-target")} value={lang()} onChange={e=>setLang(e.currentTarget.value)}><option value="">{t("lp-languages")}</option><For each={langs()}>{l=><option value={l}>{languageName(l)}</option>}</For></select></Show>
          </div>
        </Show>
        <Show when={needle()} fallback={<nav><For each={["lp-videos","lp-phrases","lp-practice-queue"] as const}>{(label,i)=>
          <button class="btn" aria-pressed={page()===label} onClick={()=>setPage(label)}>{t(label)} <bdi>{[library().length,data.clips.length,due().length][i()]}</bdi></button>
        }</For></nav>}>
          <div class="language-found" aria-live="polite">
            <Show when={!shown().length && !spoken().length && !saidPhrases().length}><p>{t("lp-no-results")}</p></Show>
            <Show when={spoken().length}><h2>{t("lp-said-in")}</h2></Show>
            <For each={spoken()}>{x=><section><h3 dir="auto">{titleOf(x.v)}</h3>
              <For each={x.rows}>{r=>{
                const at=()=>Math.max(0,r.a+(data.tracks[x.v.id]?.shift??0))
                return <button class="language-item" onClick={()=>practiceAt(x.v,at())}><Play/><span><strong class="said" dir="auto"><Marked text={r.text} find={query()}/></strong><Show when={r.tr}><small dir="auto">{r.tr}</small></Show></span><bdi>{stamp(at())}</bdi></button>
              }}</For></section>}</For>
            <Show when={saidPhrases().length}><h2>{t("lp-phrases")}</h2></Show>
            <For each={saidPhrases()}>{c=><button class="language-item" onClick={()=>practiceAt(c.video,c.a)}><Play/><span><strong dir="auto"><Marked text={c.text} find={query()}/></strong><small dir="auto">{c.tr||titleOf(c.video)}</small></span><bdi>{stamp(c.a)}</bdi></button>}</For>
            <Show when={shown().length}><h2>{t("lp-videos")}</h2></Show>
            <For each={shown()}>{v=><VideoRow v={v}/>}</For>
            <button class="btn" onClick={()=>void openWebLink("https://www.youtube.com/results?search_query="+encodeURIComponent(query().trim()))}><Search/>{t("lp-search-youtube", { text: query().trim() })}</button>
          </div>
        </Show>
        <Show when={!needle()}><Show when={page()==="lp-videos"}>
            <Show when={!library().length}><h2>{t("lp-welcome")}</h2></Show>
            <p>{t("lp-intro")}</p>
            <form onSubmit={e=>{e.preventDefault();void add()}}>
              <input class="input" dir="ltr" type="text" inputmode="url" required placeholder="https://youtu.be/…" aria-label={t("lp-url")} value={url()} onInput={e=>{setUrl(e.currentTarget.value);setError("")}}/>
              <button type="submit" class="btn primary" disabled={busy() || !url().trim()}><Plus/>{t("lp-begin")}</button>
            </form>
            <Show when={error()}><p role="alert">{error()}</p></Show>
          <Show when={library().length > 3}><select class="input language-order" aria-label={t("lp-order")} value={order()} onChange={e=>setOrder(e.currentTarget.value)}><option value="recent">{t("lp-order-far")}</option><option value="title">{t("lp-order-title")}</option><option value="saved">{t("lp-order-saved")}</option></select></Show>
          <For each={shown()}>{v=><VideoRow v={v}/>}</For>
        </Show>
        <Show when={page()==="lp-phrases"}>
          <Show when={cardsEnabled()&&deck()}><button class="btn primary" onClick={()=>{startStudy("#"+deck()!.replace(/^#/,""));void openView("flashcards")}}>{t("lp-listening-review")}</button></Show>
          <Show when={data.clips.length}><button class="btn" title={t("lp-phrases-note-hint")} onClick={()=>void phrasesNote()}><FileText/>{t("lp-phrases-note")}</button></Show>
          <For each={data.clips.filter(c=>!lang()||c.lang===lang())} fallback={<p>{t("lp-save-hint")}</p>}>{c=>
            <article class="language-item"><button class="btn" onClick={()=>practiceAt(c.video,c.a)}>{stamp(c.a)}</button>
            <span><strong dir="auto">{c.text}</strong><small dir="auto">{c.tr||titleOf(c.video)}</small></span>
            <Show when={cardsEnabled()}><Show when={c.card} fallback={<button class="btn" onClick={()=>study.update(d=>{
              const clip=d.clips.find(x=>x.id===c.id)
              if(clip&&!clip.card){clip.card="listen-"+clip.id;clip.deck=data.profiles[c.lang]?.tag||"flashcards/videos/"+c.lang}
            })}>{t("lp-make-card")}</button>}><button class="btn" onClick={()=>{startStudy("#"+(c.deck||"flashcards/videos").replace(/^#/,""));void openView("flashcards")}}><Brain/>{t("lp-review")}</button></Show></Show><button class="btn ghost" aria-label={t("lp-delete")} title={t("lp-delete")} onClick={()=>forget(c.id)}><Trash2/></button></article>
          }</For>
        </Show>
        <Show when={page()==="lp-practice-queue"}>
          <For each={due().filter(q=>!lang()||q.lang===lang())} fallback={<p>{t("lp-queue-hint")}</p>}>{q=>
            <button class="language-item" onClick={()=>practiceAt(q.video,q.a,2)}><Play/><span><strong dir="auto">{q.text||titleOf(q.video)}</strong><small dir="auto">{titleOf(q.video)} · {stamp(q.a)}</small></span><bdi>{q.due}</bdi></button>
          }</For>
        </Show></Show>
      </Show>
    </Show>
  </main>
}
