import { For, Show, createMemo, createSignal } from "solid-js"
import { Brain, Headphones, Play, Settings, ArrowRight, Plus } from "lucide-solid"
import { t } from "../i18n"
import { cardsEnabled, data, languageEnabled, launch, study } from "../state/videoStudy"
import { openView } from "../state/views"
import { createNote } from "../state/vault"
import { corpus } from "../state/corpus"
import { stamp, videos, videoBody, type Video } from "../core/videoStudy"
import { VideoSettings, practiceAt } from "./VideoStudy"
import { startStudy } from "./flashcards/study-state"

export default function LanguageStudio() {
  const [page, setPage] = createSignal("ویدیوها")
  const [url, setUrl] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal("")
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
    if (!video) return setError("لینک یک ویدیوی یوتیوب را وارد کنید.")
    const existing = library().find(v => v.id === video.id)
    if (existing) return launch([existing])
    setBusy(true)
    try {
      const path = await createNote("YouTube "+video.id, undefined, "```vid\nhttps://www.youtube.com/watch?v="+video.id+"\n```\n", false, true)
      if (!path) return setError("ساخت یادداشت انجام نشد. دسترسی نوشتن را بررسی کنید.")
      setUrl("")
      launch([{ ...video, path, title: "YouTube · "+video.id }])
    } catch { setError("ذخیره انجام نشد. دوباره تلاش کنید.") } finally { setBusy(false) }
  }
  return <main class="language-hub" dir="rtl">
    <Show when={languageEnabled()} fallback={<p>تمرین زبان را از بخش ویژگی‌ها فعال کنید.</p>}>
      <header><Headphones/><h1>{t("view-language")}</h1>
        <Show when={cardsEnabled()}><button class="btn" onClick={()=>void openView("flashcards")}><Brain/>{t("view-flashcards")}</button></Show>
        <button class="btn ghost" aria-label="تنظیمات تمرین زبان" aria-pressed={page()==="تنظیمات"} onClick={()=>setPage(page()==="تنظیمات"?"ویدیوها":"تنظیمات")}><Settings/></button>
      </header>
      <Show when={page()!=="تنظیمات"} fallback={<><button class="btn ghost" onClick={()=>setPage("ویدیوها")}><ArrowRight/>بازگشت به تمرین</button><VideoSettings/></>}>
        <nav><For each={["ویدیوها","عبارت‌ها","صف تمرین"]}>{(label,i)=>
          <button class="btn" aria-pressed={page()===label} onClick={()=>setPage(label)}>{label} <bdi>{[library().length,data.clips.length,due().length][i()]}</bdi></button>
        }</For></nav>
        <Show when={page()==="ویدیوها"}>
          <h2>با یک ویدیو شروع کنید</h2>
          <p>از یادداشت‌های زیر انتخاب کنید یا لینک یوتیوب را برای ساخت یادداشت تازه وارد کنید.</p>
          <form onSubmit={e=>{e.preventDefault();void add()}}>
            <input class="input" dir="ltr" type="url" required placeholder="https://youtu.be/…" aria-label="لینک یوتیوب" value={url()} onInput={e=>{setUrl(e.currentTarget.value);setError("")}}/>
            <button type="submit" class="btn primary" disabled={busy()}><Plus/>شروع تمرین</button>
          </form>
          <Show when={error()}><p role="alert">{error()}</p></Show>
          <For each={library()}>{v=><button class="language-item" onClick={()=>launch([v])}>
            <Play/><span><strong dir="auto">{v.title}</strong><small dir="ltr">{v.path}</small></span>
            <bdi>{data.tracks[v.id]?.pos?stamp(data.tracks[v.id].pos):"شروع"}</bdi>
          </button>}</For>
        </Show>
        <Show when={page()==="عبارت‌ها"}>
          <Show when={cardsEnabled()&&deck()}><button class="btn primary" onClick={()=>{startStudy("#"+deck()!.replace(/^#/,""));void openView("flashcards")}}>مرور شنیداری</button></Show>
          <For each={data.clips} fallback={<p>در متن ویدیو عبارتی را انتخاب کنید و «ذخیره» را بزنید.</p>}>{c=>
            <article class="language-item"><button class="btn" onClick={()=>practiceAt(c.video,c.a)}>{stamp(c.a)}</button>
            <span><strong dir="auto">{c.text}</strong><small dir="auto">{c.tr||c.video.title}</small></span>
            <Show when={cardsEnabled()}><Show when={c.card} fallback={<button class="btn" onClick={()=>study.update(d=>{
              const clip=d.clips.find(x=>x.id===c.id)
              if(clip&&!clip.card){clip.card="listen-"+clip.id;clip.deck=data.profiles[c.lang]?.tag||"flashcards/videos/"+c.lang}
            })}>ساخت کارت</button>}><button class="btn" onClick={()=>{startStudy("#"+(c.deck||"flashcards/videos").replace(/^#/,""));void openView("flashcards")}}><Brain/>مرور</button></Show></Show></article>
          }</For>
        </Show>
        <Show when={page()==="صف تمرین"}>
          <For each={due()} fallback={<p>برای تمرین دوباره، کنار جمله روی + بزنید.</p>}>{q=>
            <button class="language-item" onClick={()=>practiceAt(q.video,q.a,2)}><Play/><span><strong dir="auto">{q.text||q.video.title}</strong><small dir="auto">{q.video.title} · {stamp(q.a)}</small></span><bdi>{q.due}</bdi></button>
          }</For>
        </Show>
      </Show>
    </Show>
  </main>
}
