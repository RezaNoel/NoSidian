import { t, locale } from "../i18n"
import {enabledModules} from "./modules"
import {settings} from "./settings"
export const languageEnabled=()=>enabledModules(settings.experienceLevel,settings.moduleOverrides).has("language")
export const cardsEnabled=()=>enabledModules(settings.experienceLevel,settings.moduleOverrides).has("flashcards")
import {createSignal} from "solid-js"
import {vaultDoc} from "./persist"
import {backend} from "../backend"
import {day,type Cue,type Video} from "../core/videoStudy"
import type {Flashcard} from "../core/types"
export const defaults={lang:"en",meaning:"fa",speed:1,count:3,factor:1,fixed:0,pad:.2,after:false,follow:true,resume:true,auto:false,quick:true,cards:false,mode:"tap",size:18,small:15,side:false,width:60,goal:10}
export const practiceDefaults = () => ({ ...defaults, meaning: locale().split("-")[0] })
export const kinds=["lp-noun","lp-verb","lp-adjective","lp-preposition","lp-adverb","lp-conjunction","lp-phrase"] as const
export function profileFor(lang:string,path:string){
 const de=lang==="de",root=path.match(/^(.*?31 Deutsche)(?:\/|$)/)?.[1]
 return {folder:de?(root||"03 Language Learning/31 Deutsche")+"/300 Wortschatz":"Vocabulary/"+lang,dirs:de?["10 Nomen","20 Verb","30 Adjektiv","40 Präposition","50 Adverb","60 Konjunktion","70 Phrase"]:["Nouns","Verbs","Adjectives","Prepositions","Adverbs","Conjunctions","Phrases"],tag:"flashcards/videos/"+lang,numbered:false}
}
export type Profile=ReturnType<typeof profileFor>
export type Options=typeof defaults
export type Track={pos:number,shift:number,version:string,rows:Cue[],original:Cue[],options:Partial<Options>}
export const emptyTrack=():Track=>({pos:0,shift:0,version:"",rows:[],original:[],options:{}})
export type Clip=Cue & {video:Video,sentence:string,lang:string,meaning:string,url:string,created:number,version:string,example?:string,kind?:number,tags?:string,note?:string,card?:string,deck?:string}
export type Task=Clip & {reason:string,due:string,last?:string,done?:boolean}
export const study=vaultDoc("video-study",()=>({
 tracks:{} as Record<string,Track>,profiles:{} as Record<string,Profile>,prefs:practiceDefaults(),keys:{} as Record<string,string>,
 clips:[] as Clip[],queue:[] as Task[],session:[] as string[],
 /** Names of videos as YouTube gives them, by id. */
 titles:{} as Record<string,string>,
 /** Seconds listened and phrases saved, by day. */
 days:{} as Record<string,{s:number,p:number}>,
 /** Words marked as known, by language. */
 known:{} as Record<string,string[]>
}))
export const data=study.state
export const [choices,choose]=createSignal<Video[]>([])
export const [initialTab,tabAtOpen]=createSignal(0)
export function launch(v:Video[],tab=0){tabAtOpen(tab);choose(v)}
export function videoCards():Flashcard[]{
 return data.clips.filter(x=>x.card).map(c=>({
 id:c.card!,siblingKey:c.card!,kind:"basic",question:"🎧 "+t("lp-listen"),answer:c.text+(c.tr?' — '+c.tr:''),sourcePath:c.video.path,sourceName:t("lp-listen-practice"),lineNumber:1,endLineNumber:1,tags:[c.deck||"flashcards/videos",...(c.tags||"").split(/\s+/).filter(Boolean)].map(t=>t.replace(/^#/,'')),folder:c.video.path.split('/').slice(0,-1).join('/'),dependencies:[],lang:c.lang
 }))
}
export function moveStudy(move:(s:string)=>string){
 if(!data.clips.length&&!data.queue.length)return
 study.update(d=>{for(const x of [...d.clips,...d.queue]){x.video.path=move(x.video.path);if(x.note)x.note=move(x.note)}})
}

/** Count practice for the day. */
export function practiced(seconds:number,phrases=0){
 study.update(d=>{const k=day(),x=d.days[k]??={s:0,p:0};x.s+=seconds;x.p+=phrases})
}
const isPlainName=(v:Video)=>v.title===v.id||v.title.includes(v.id)
/** The name to show: the note's own, or the one YouTube gives when the note has none. */
export const titleOf=(v:Video)=>isPlainName(v)?data.titles[v.id]||v.title:v.title
const asked=new Set<string>()
export async function learnTitle(id:string):Promise<string>{
 if(data.titles[id])return data.titles[id]
 if(asked.has(id)||!navigator.onLine)return ""
 asked.add(id)
 const page=await backend.fetchPage("https://www.youtube.com/oembed?format=json&url="+encodeURIComponent("https://www.youtube.com/watch?v="+id))
 try{
  const title=String(JSON.parse(page?.html??"{}").title??"").trim()
  if(title)study.update(d=>{d.titles[id]=title})
  return title
 }catch{return ""}
}
/** Ask for the names of videos that have none, a few at a time. */
export async function learnTitles(list:Video[]){for(const v of list.filter(isPlainName).slice(0,20))await learnTitle(v.id)}
