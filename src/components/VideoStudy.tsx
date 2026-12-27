import { dir, t, locale } from "../i18n"
import {createSignal,createMemo,createEffect,For,Show,onMount,onCleanup,untrack} from "solid-js"
import {Headphones,Plus,Repeat,Maximize,Settings,ChevronLeft,ChevronRight,Minimize,Bookmark,Pause,Play,PenLine,ListOrdered} from "lucide-solid"
import {cardsEnabled,data,study,defaults,practiceDefaults,emptyTrack,profileFor,kinds,titleOf,learnTitle,practiced,choices,choose,launch,initialTab,type Options,type Profile,type Clip,type Task} from "../state/videoStudy"
import {stamp,day,subtitles,identity,link,cueFinder,uid,checkDictation,wordList,plainText,type Heard,type Video,type Cue} from "../core/videoStudy"
import {activePath,contents,markdownPaths,createNote,openNote} from "../state/vault"
import {loadAllNotes} from "../state/corpus"
import {comboOf,COMMANDS,keyFor} from "../state/commands"
import {startStudy} from "./flashcards/study-state"
import {openView} from "../state/views"
import {backend} from "../backend"
import {transport} from "./VideoPlayer"
import "./videoStudy.css"

const languageNames = new Map<string, Intl.DisplayNames>()
function names() {
 const code = locale()
 if (!languageNames.has(code)) languageNames.set(code, new Intl.DisplayNames([code], { type: "language" }))
 return languageNames.get(code)!
}
export const languageName=(l:string)=>names().of(l)||l
const langs=["ar", "de", "en", "es", "fa", "fr", "hi", "hy", "it", "ja", "ko", "nl", "pt", "ru", "sv", "tr", "zh"]
const labels: Record<string, import("../i18n").MessageKey> = {
  "متوجه نشدم": "lp-unclear",
  "تلفظ": "lp-pronunciation",
  "عبارت کاربردی": "lp-useful",
  "مرور دوباره": "lp-again",
  "پخش": "lp-play",
  "قبلی": "lp-previous",
  "بعدی": "lp-next",
  "تکرار": "lp-repeat",
  "حلقه": "lp-loop",
  "ذخیره": "lp-save",
  "صف": "lp-queue",
  "ترجمه": "lp-translation",
}
const reasons=["متوجه نشدم","تلفظ","عبارت کاربردی","مرور دوباره"]
// Existing vaults store shortcut and queue identifiers in Persian. Translate only the labels.
const keys:Record<string,string>={"پخش":"Space","قبلی":"Alt+Left","بعدی":"Alt+Right","تکرار":"R","حلقه":"L","ذخیره":"S","صف":"Q","ترجمه":"T"}
const conflict=(key:string)=>COMMANDS.some(c=>keyFor(c.id)===key)
const binding=(label:string)=>{const k=data.keys[label]??keys[label];return k&&!conflict(k)?k:""}
const copy=<T,>(v:T):T=>JSON.parse(JSON.stringify(v))
function Languages(p:{o:Options,set:(v:Partial<Options>)=>void}){
 return <span class="vs-line" dir="ltr"><For each={["lang","meaning"] as const}>{k=><><Show when={k==="meaning"}>→</Show><select aria-label={k==="lang"?t("lp-target"):t("lp-meaning-language")} value={p.o[k]} onChange={e=>p.set({[k]:e.currentTarget.value})}><For each={langs}>{l=><option value={l}>{names().of(l) || l}</option>}</For></select></>}</For></span>
}
export function VideoSettings(p:{video?:Video}){
 const [notice,msg]=createSignal("")
 const o=()=>({...data.prefs,...(p.video?data.tracks[p.video.id]?.options:{})})
 const set=(v:Partial<Options>)=>study.update(d=>Object.assign(p.video?d.tracks[p.video.id].options:d.prefs,v))
 const profile=()=>data.profiles[o().lang]||profileFor(o().lang,p.video?.path||"")
 const change=(fn:(x:Profile)=>void)=>{const lang=o().lang,pf=copy(profile());fn(pf);study.update(d=>{d.profiles[lang]=pf})}
 return <div class="vs-settings" dir={dir()}>
 <h3>{t("lp-settings")} {p.video?t("lp-this-video"):t("lp-all-videos")}</h3>
 <div class="vs-line"><Languages o={o()} set={set}/><button class="btn" onClick={()=>study.update(d=>{if(p.video)d.tracks[p.video.id].options={};else d.prefs=practiceDefaults()})}>{t("lp-reset")} {p.video?t("lp-this-video"):t("lp-general")}</button>
 </div>
 <div class="vs-grid"><For each={Object.entries({resume:"lp-resume",auto:"lp-autoplay",follow:"lp-follow",after:"lp-after",quick:"lp-quick",cards:"lp-auto-card",side:"lp-left"} as const)}>{([k,l])=><label><input type="checkbox" checked={!!o()[k as keyof Options]} onChange={e=>set({[k]:e.currentTarget.checked})}/>{t(l)}</label>}</For>
 <For each={Object.entries({speed:["lp-speed",.25,2,.25],count:["lp-repeat-zero",0,5,1],size:["lp-size",14,40,1],small:["lp-translation",12,36,1],pad:["lp-padding",0,5,.1],factor:["lp-factor",.5,2,.1],fixed:["lp-pause",0,60,.5],goal:["lp-goal",0,240,5]} as const).filter(([k])=>k!=="goal"||!p.video)}>{([k,[title,min,max,step]])=><label>{t(title)}<input type="number" min={min} max={max} step={step} value={Number(o()[k as keyof Options])} onChange={e=>{if(e.currentTarget.validity.valid)set({[k]:+e.currentTarget.value})}}/></label>}</For></div>
 <h4>{t("lp-profile")} {o().lang}</h4>
 <label>{t("lp-vocab")}<input dir="ltr" value={profile().folder} onChange={e=>change(x=>x.folder=e.currentTarget.value)}/></label>
 <label>{t("lp-card-tag")}<input dir="ltr" value={profile().tag} onChange={e=>change(x=>x.tag=e.currentTarget.value)}/></label>
 <label><input type="checkbox" checked={profile().numbered} onChange={e=>change(x=>x.numbered=e.currentTarget.checked)}/>{t("lp-numbered")}</label>
 <div class="vs-grid"><For each={kinds}>{(k,i)=><label>{t(k)}<input dir="ltr" value={profile().dirs[i()]} onChange={e=>change(x=>x.dirs[i()]=e.currentTarget.value)}/></label>}</For></div>
 <details><summary>{t("lp-shortcuts")}</summary><div class="vs-grid"><For each={Object.keys(keys)}>{l=><label>{t(labels[l])}<input dir="ltr" readOnly value={binding(l)} onKeyDown={e=>{
 if(["Tab","Escape"].includes(e.key))return
 e.preventDefault();e.stopPropagation();const k=comboOf(e)
 if(!k)return
 if(conflict(k)||Object.keys(keys).some(a=>a!==l&&binding(a)===k))return msg(t("lp-conflict"))
 study.update(d=>{d.keys[l]=k==="Backspace"?"":k});msg("")
 }}/></label>}</For></div></details><p role="status">{notice()}</p></div>
}

export function ListenCard(p:{clip:Clip,shown:boolean,skip:()=>void}){
 const player=transport(),[hint,setHint]=createSignal(false),[rate,speed]=createSignal(1)
 const c=p.clip
 const [requested,request]=createSignal(false)
 createEffect(()=>{if(player.ready()&&requested())untrack(()=>player.start(c,defaults,false,1))})
 return <div class="vs-listen" dir={dir()}>
 <Show when={requested()}><player.Player id={c.video.id} rate={rate()}/></Show>
 <div class="vs-line"><button class="btn primary" onClick={()=>requested()?player.start(c,defaults,false,1):request(true)}>{t("lp-listen")}</button>
 <button class="btn" disabled={!player.ready()} onClick={()=>player.start(c)}>{t("lp-repeat")}</button>
 <select aria-label={t("lp-speed")} value={rate()} onChange={e=>speed(+e.currentTarget.value)}><For each={player.rates()}>{r=><option value={r}>{r}×</option>}</For></select>
 <button class="btn" onClick={p.skip}>{t("lp-skip")}</button></div>
 <Show when={p.shown} fallback={<button class="btn" onClick={()=>setHint(true)}>{hint()?c.text[0]+" …":t("lp-hint")}</button>}>
 <p dir="auto">{c.sentence.split(c.text)[0]}<mark>{c.text}</mark>{c.sentence.split(c.text).slice(1).join(c.text)}</p><p dir="auto">{c.tr} {c.example}</p>
 <button class="btn" onClick={()=>void backend.openUrl(link(c.video.id,c.a))}>{t("lp-original-time")}</button><Show when={c.note}><button class="btn" onClick={()=>{if(c.note)openNote(c.note)}}>{t("lp-word")}</button></Show></Show></div>
}

export function VideoStudy(){
 return <Show when={choices().length}><StudyDialog/></Show>
}
function StudyDialog(){
 let dialog!:HTMLDialogElement
 const [large,expand]=createSignal(false)
 const [tab,setTab]=createSignal(initialTab())
 onCleanup(()=>{pendingSeek=undefined;resumeTask=""})
 const path=activePath()
 createEffect(()=>{if(activePath()!==path)choose([])})
 onMount(()=>dialog.showModal())
 onCleanup(()=>dialog.close())
 return <dialog class="vstudy" classList={{large:large()}} dir={dir()} ref={dialog} onCancel={e=>{e.preventDefault();if(large())expand(false);else choose([])}}>
 <Show when={choices().length===1?choices()[0]:null} keyed fallback={<div class="vs-settings"><h3>{t("lp-choose")}</h3><For each={choices()}>{v=><button class="btn" onClick={()=>choose([v])}>{v.title} · {v.id}</button>}</For><button class="btn" onClick={()=>choose([])}>{t("lp-back")}</button></div>}>
 {v=><Studio v={v} tab={tab()} setTab={setTab} large={large()} expand={()=>expand(!large())}/>}</Show></dialog>
}

function Studio(p:{v:Video,tab:number,setTab:(t:number)=>void,large:boolean,expand:()=>void}){
 const v=p.v,id=v.id,player=transport()
 const track=()=>data.tracks[id]
 if(!track())study.update(d=>{d.tracks[id]=emptyTrack();if(v.path.includes("31 Deutsche"))d.tracks[id].options={lang:"de"}})
 const patch=(a:Partial<ReturnType<typeof emptyTrack>>)=>study.update(d=>Object.assign(d.tracks[id],a))
 const o=createMemo(()=>({...data.prefs,...track().options}))
 const set=(a:Partial<Options>)=>patch({options:{...oOverrides(),...a}})
 const oOverrides=()=>track().options
 const profile=(lang=o().lang)=>data.profiles[lang]||profileFor(lang,v.path)
 const rows=()=>track().rows
 const finder=createMemo(()=>cueFinder(rows()))
 const idx=createMemo(()=>finder()(player.time()-track().shift))
 const shifted=(c:Cue)=>({...c,a:Math.max(0,c.a+track().shift),b:Math.max(.1,c.b+track().shift)})
 const [manual,range]=createSignal<Cue>({id:uid(),a:0,b:5,text:""})
 const current=()=>idx()>=0?shifted(rows()[idx()]):manual()
 const [selected,select]=createSignal<(Cue&{sentence:string})>()
 const [panel,show]=createSignal(""),[editing,edit]=createSignal<Clip>(),[draft,revise]=createSignal<Cue>()
 const [follow,following]=createSignal(o().follow),[collapsed,collapse]=createSignal(window.innerHeight<550&&window.innerWidth<820)
 const [notice,msg]=createSignal(""),[undo,revert]=createSignal<()=>void>()
 const [query,search]=createSignal(""),[hit,focusHit]=createSignal(0),[filter,filterBy]=createSignal("")
 const [raw,paste]=createSignal(""),[plain,lines]=createSignal<string[]>([])
 const [lang,byLang]=createSignal(""),[reason,byReason]=createSignal(""),[due,byDue]=createSignal(""),[film,byFilm]=createSignal(""),[old,oldest]=createSignal(false)
 let root!:HTMLDivElement,list:HTMLDivElement|undefined,toastTimer=0
 function info(s:string,fn?:()=>void){msg(s);revert(()=>fn);clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>msg(""),5000)}
 const start=o().resume?track().pos:0
 function remember(){if(player.ready()&&Math.abs(track().pos-player.time())>.3)patch({pos:player.time()})}
 const timer=setInterval(()=>{remember();if(player.playing())practiced(4)},4000)
 onCleanup(()=>{clearInterval(timer);clearTimeout(toastTimer);remember();player.stop()})
 onMount(()=>{root.focus();void loadAllNotes();void learnTitle(id)})
 // Dictation: hear a line, write it, see which words were heard.
 const [write,setWrite]=createSignal(-1),[written,setWritten]=createSignal(""),[heard,setHeard]=createSignal<Heard[]>()
 const [scores,score]=createSignal({right:0,all:0})
 function hear(i=write(),rate=1){const c=rows()[i];if(!c)return;player.setSpeed(o().speed*rate);player.start(shifted(c),{...o(),after:false},false,1)}
 function dictate(i:number){if(!rows()[i])return;show("write");setWrite(i);setWritten("");setHeard(undefined);hear(i)}
 function check(){
 const c=rows()[write()];if(!c||heard())return
 const result=checkDictation(c.text,written(),o().lang)
 setHeard(result);score(s=>({right:s.right+result.filter(x=>x.ok).length,all:s.all+result.length}))
 }
 createEffect(()=>{if(panel()!=="write"&&write()>=0){setWrite(-1);player.setSpeed(o().speed);player.stop()}})
 // The words this video says most.
 const known=createMemo(()=>new Set(data.known[o().lang]??[]))
 const words=createMemo(()=>panel()==="words"?wordList(rows(),o().lang,known()):[])
 const savedText=createMemo(()=>new Set(data.clips.filter(c=>c.lang===o().lang).map(c=>plainText(c.text))))
 const know=(word:string,on=true)=>{const l=o().lang,key=plainText(word);study.update(d=>{const list=(d.known[l]??=[]).filter(x=>x!==key);if(on)list.push(key);d.known[l]=list})}
 const matches=createMemo(()=>query().trim()?rows().flatMap((r,i)=>(r.text+" "+(r.tr||"")).toLowerCase().includes(query().trim().toLowerCase())?[i]:[]):[])
 function scroll(i:number){const el=list?.children[i] as HTMLElement|undefined;if(el&&list)list.scrollTop=el.offsetTop-list.clientHeight/2+el.offsetHeight/2}
 createEffect(()=>{const i=idx();if(follow()&&p.tab===0&&i>=0&&!panel()&&!selected())queueMicrotask(()=>scroll(i))})
 createEffect(()=>following(o().follow))
 function navigate(d:number){const i=idx()<0?rows().filter(r=>r.a+track().shift<player.time()).length+(d<0?-1:0):idx()+d;const c=rows()[i];if(c){player.seek(shifted(c).a);following(true)}}
 function changeRows(next:Cue[],fresh=false){
 const prev=copy(track());next.sort((x,y)=>x.a-y.a)
 patch({rows:next,version:uid(),...(fresh?{original:copy(next)}:{})})
 show("");info(t("lp-updated"),()=>patch(prev))
 }
 function ingest(text:string,second=false){
 if(text.length>5000000)return info(t("lp-large"))
 const cues=subtitles(text)
 if(!cues.length){
 if(second||text.includes("-->")||!text.trim()||text.startsWith("WEBVTT"))return info(t("lp-invalid-time"))
 const queue=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 lines(queue.slice(1));range({...manual(),text:queue[0]});show("manual");return
 }
 if(second){const find=cueFinder(cues);changeRows(rows().map(c=>({...c,tr:cues[find((c.a+c.b)/2)]?.text||c.tr})))}
 else changeRows(cues,true)
 paste("")
 }
 async function read(file?:File,second=false){if(file)try{ingest(await file.text(),second)}catch{info(t("lp-read-error"))}}
 function clip(c:Cue,full=c.text):Clip{
 return {...copy(c),id:uid(),sentence:full,video:copy(v),lang:o().lang,meaning:o().meaning,url:link(id,c.a),created:Date.now(),version:track().version}
 }
 const tasks=()=>data.queue
 const pending=()=>tasks().filter(x=>!x.done)
 const queued=(c:Cue,video=id)=>pending().some(q=>q.video.id===video&&q.a===c.a&&q.b===c.b)
 function enqueue(c=current(),tomorrow=false){
 if(queued(c))return info(t("lp-queued"))
 const q:Task={...clip(c),due:day(+tomorrow),reason:""}
 study.update(d=>d.queue.push(q));info(tomorrow?t("lp-tomorrow-added"):t("lp-added"),()=>study.update(d=>{d.queue=d.queue.filter(x=>x.id!==q.id)}))
 }
 function save(input?:Clip,card=false,form=false){
 const s=selected(),x=input||clip(s||current(),s?.sentence)
 if(!x.text.trim()){show("manual");return}
 const prev=data.clips.find(y=>identity(y.video.id,y)===identity(x.video.id,x))
 const item=copy(prev||x)
 if(!prev){
 const related=data.clips.find(y=>y.lang===x.lang&&y.text.toLowerCase()===x.text.toLowerCase())
 item.note=related?.note
 }
 if(cardsEnabled()&&(card||o().cards)){item.card="listen-"+item.id;item.deck=profile(item.lang).tag}
 if(form||(!o().quick&&!card&&!input)||prev&&!card){edit(item);show("word");if(prev)info(t("lp-already"));return}
 commit(item);select()
 }
 function commit(x:Clip){
 if(!x.text.trim()||x.a<0||x.b<=x.a)return info(t("lp-check-time"))
 const old=data.clips.find(c=>c.id===x.id),before=old&&copy(old)
 if(data.clips.some(y=>y.id!==x.id&&identity(y.video.id,y)===identity(x.video.id,x)))return info(t("lp-duplicate"))
 if(!old)practiced(0,1)
 study.update(d=>{const i=d.clips.findIndex(c=>c.id===x.id);const item={...copy(x),url:link(x.video.id,x.a)};if(i<0)d.clips.unshift(item);else d.clips[i]=item})
 info(t("lp-saved"),()=>study.update(d=>{const i=d.clips.findIndex(c=>c.id===x.id);if(i>=0){if(before)d.clips[i]=before;else d.clips.splice(i,1)}}))
 show("");select()
 }
 function pick(){
 const sel=window.getSelection()
 if(!sel||sel.isCollapsed||!list)return
 const range=sel.getRangeAt(0)
 const index=(n:Node)=>Number((n instanceof Element?n:n.parentElement)?.closest<HTMLElement>("[data-cue]")?.dataset.cue)
 const a=index(range.startContainer),b=index(range.endContainer)
 if(!list.contains(range.startContainer)||!list.contains(range.endContainer)||!rows()[a]||!rows()[b])return
 const text=rows().slice(a,b+1).map((_,j)=>{
 const el=list!.querySelector('[data-cue="'+(j+a)+'"]')!
 const sub=range.cloneRange();if(j)sub.setStart(el,0);if(j+a!==b)sub.setEnd(el,el.childNodes.length);return sub.toString()
 }).join(" ").trim()
 if(text)select({...shifted(rows()[a]),b:shifted(rows()[b]).b,text,sentence:rows().slice(a,b+1).map(c=>c.text).join(" "),tr:undefined})
 }
 const queue=createMemo(()=>{
 const out=tasks().filter(q=>(!lang()||q.lang===lang())&&(!film()||q.video.id===film())&&(!reason()||q.reason===reason())&&(due()==="done"?q.done:!q.done&&(!due()||q.due<=due())))
 return old()?out.sort((a,b)=>a.created-b.created):out
 })
 const active=createMemo(()=>tasks().find(q=>q.id===data.session[0]))
 const [run,begin]=createSignal(resumeTask===id);resumeTask=''
 function playTask(q:Task){
 if(q.video.id!==id){resumeTask=q.video.id;choose([copy(q.video)]);return}
 player.start(q,{...o(),pad:0},false,1)
 }
 createEffect(()=>{const q=active();if(run()&&q&&player.ready()&&p.tab===2)untrack(()=>playTask(q))})
 function session(resume=false){
 player.stop()
 if(!resume)study.update(d=>{d.session=queue().filter(q=>!q.done).map(q=>q.id)})
 begin(true);if(active()?.video.id!==id&&active())playTask(active()!)
 }
 function finish(date=""){
 player.stop();study.update(d=>{const q=d.queue.find(t=>t.id===d.session[0]);d.session.shift();if(q){q.last=day();q.done=!date;if(date)q.due=date}})
 }
 function remove(q:Task){
 const i=tasks().indexOf(q),prev=copy(q),session=[...data.session]
 study.update(d=>{d.queue.splice(i,1);d.session=d.session.filter(x=>x!==q.id)})
 info(t("lp-removed"),()=>study.update(d=>{d.queue.splice(i,0,prev);d.session=session}))
 }
 function hot(e:KeyboardEvent){
 if(e.key==="Escape"){
 if(panel())show("");else if(selected())select();else if(player.status())player.stop();else return
 e.preventDefault();root.focus();return
 }
 if(e.isComposing||(e.target as Element).closest("input,textarea,select,[contenteditable],iframe")||panel())return
 if(e.key===" "&&(e.target as Element).closest("button"))return
 const acts:Record<string,()=>void>={"پخش":player.toggle,"قبلی":()=>navigate(-1),"بعدی":()=>navigate(1),"تکرار":()=>player.start(current(),o(),false,1),"حلقه":()=>player.status()?player.stop():player.start(current(),o(),false,0),"ذخیره":()=>save(),"صف":()=>enqueue(),"ترجمه":()=>set({mode:o().mode==="both"?"target":"both"})}
 const label=Object.keys(acts).find(l=>binding(l)===comboOf(e))
 if(label){e.preventDefault();e.stopPropagation();if(!e.repeat)acts[label]()}
 }
 const [drag,dragging]=createSignal(false)
 const profileName=()=>profile(editing()?.lang)
 const folder=()=>profileName().folder+"/"+profileName().dirs[editing()?.kind??6]
 const [name,rename]=createSignal("")
 createEffect(()=>{const c=editing();if(!c)return
 const path=folder()+"/"
 const n=markdownPaths().filter(x=>x.startsWith(path)).reduce((n,x)=>Math.max(n,parseInt(x.slice(path.length))||0),((c.kind??6)+1)*1000)+1
 rename((profileName().numbered?n+" - ":"")+c.text.replace(/[\\/:*?"<>|]/g," ").trim())
 })
 const vocabulary=createMemo(()=>{
 const x=editing();if(!x)return []
 const q=x.text.toLowerCase().trim()
 return markdownPaths().filter(path=>path.startsWith(profileName().folder+"/")).map(path=>{
 const title=path.split("/").pop()!.replace(/\.md$/i,"").replace(/^\d+\s*-\s*/,"").toLowerCase()
 const body=(contents[path]||"").toLowerCase()
 return {path,rank:title===q?0:title.replace(/^(der|die|das) /,"")===q?1:title.includes(q)?2:body.includes(q)?3:4}
 }).filter(x=>x.rank<4).sort((a,b)=>a.rank-b.rank).slice(0,8)
 })
 function update(a:Partial<Clip>){edit({...editing()!,...a})}
 const [busy,working]=createSignal(false)
 async function makeWord(){
 const c=editing()!,dir=folder(),stem=name().trim()
 if(!stem||busy()||/[\\/:*?"<>|]/.test(stem)||dir.split("/").some(x=>!x||/^\.+$/.test(x)))return info(t("lp-invalid-name"))
 working(true)
 try{
 const safe=(s:string)=>s.replace(/[\r\n]/g," ").replace(/([\\`*_{}\[\]<>#|:])/g,"\\$1")
 const path=await createNote(stem,dir,"# "+safe(c.text)+"\n\n"+safe(c.tr||"")+"\n\n> "+safe(c.sentence)+"\n\n[▶ "+stamp(c.a)+"]("+c.url+") · [["+c.video.path.replace(/\.md$/i,"")+"]]\n",false)
 if(path)commit({...c,note:path});else info(t("lp-create-error"))
 }finally{working(false)}
 }

 function times(c:Cue,fn:(r:Cue)=>void){
 return <div class="vs-line" dir="ltr"><For each={["a","b"] as const}>{k=><label>{k.toUpperCase()} <input aria-label={k==="a"?t("lp-start"):t("lp-end")} type="number" min="0" step=".1" value={c[k]} onChange={e=>fn({...c,[k]:+e.currentTarget.value})}/><button class="btn" onClick={()=>fn({...c,[k]:+player.time().toFixed(2)})}>{t("lp-now")}</button></label>}</For></div>
 }
 const [split,cut]=createSignal(1)

 function jump(x:Clip){
 if(x.video.id!==id){choose([copy(x.video)]);pendingSeek=x.a}
 else player.seek(x.a)
 }
 createEffect(()=>{if(player.ready()&&pendingSeek!==undefined){const t=pendingSeek;pendingSeek=undefined;player.seek(t)}})
 const [peek,peekAt]=createSignal("")
 return <div class="vs-root" ref={root} tabIndex={-1} onKeyDown={hot}>
 <header class="vs-line"><button class="btn" onClick={()=>choose([])}><ChevronRight/>{t("lp-back")}</button><strong dir="auto">{titleOf(v)}</strong>
 <Languages o={o()} set={set}/><button class="btn" aria-label={t("lp-options")} onClick={()=>show("settings")}><Settings/></button><button class="btn" aria-label={t("lp-focus")} onClick={p.expand}>{p.large?<Minimize/>:<Maximize/>}</button></header>
 <div class="vs-body" classList={{swap:o().side}} style={{"--width":o().width+"%"}}>
 <section class="vs-player">
 <div hidden={collapsed()}><player.Player id={id} start={start} auto={o().auto} rate={o().speed}/></div>
 <div class="vs-line vs-controls">
 <button class="btn" aria-label={t("lp-previous-line")} onClick={()=>navigate(-1)}><ChevronLeft/></button>
 <button class="btn primary" aria-label={t("lp-toggle")} onClick={player.toggle}>{player.playing()?<Pause/>:<Play/>}<bdi>{stamp(player.time())}</bdi></button>
 <button class="btn" aria-label={t("lp-next-line")} onClick={()=>navigate(1)}><ChevronRight/></button>
 <button class="btn" onClick={()=>player.start(current(),o())}><Repeat/>{t("lp-repeat")}</button>
 <select aria-label={t("lp-count")} value={o().count} onChange={e=>set({count:+e.currentTarget.value})}><For each={[1,2,3,5,0]}>{n=><option value={n}>{n||"∞"}</option>}</For></select>
 <select aria-label={t("lp-speed")} value={o().speed} onChange={e=>set({speed:+e.currentTarget.value})}><For each={player.rates()}>{n=><option value={n}>{n}×</option>}</For></select>
 <button class="btn" title={t("lp-shadow")} onClick={()=>player.start(current(),o(),true)}><Headphones/>{t("lp-speak")}</button>
 <Show when={rows().length}><button class="btn" title={t("lp-dictation-hint")} onClick={()=>dictate(Math.max(0,idx()))}><PenLine/>{t("lp-dictation")}</button>
 <button class="btn" title={t("lp-words-hint")} onClick={()=>show("words")}><ListOrdered/>{t("lp-words")}</button></Show>
 <button class="btn" onClick={()=>enqueue()}><Plus/>{t("lp-practice-queue")}</button>
 <button class="btn primary" onClick={()=>save()}><Bookmark/>{t("lp-save")}</button>
 <details class="vs-more"><summary class="btn" title={t("lp-more")} aria-label={t("lp-more")}>•••</summary><div onClick={e=>{if((e.target as Element).closest("button"))e.currentTarget.parentElement?.removeAttribute("open")}}>
 <button class="btn" onClick={()=>enqueue(current(),true)}>{t("lp-tomorrow")}</button>
 <button class="btn" onClick={()=>{if(idx()>=0)range(current());show("manual")}}>{t("lp-range")}</button>
 <button class="btn" onClick={()=>collapse(!collapsed())}>{collapsed()?t("lp-show"):t("lp-hide")}</button>
 <button class="btn" onClick={()=>player.seek(0)}>{t("lp-restart")}</button></div></details>
 </div>
 <Show when={player.status()}><div class="vs-line" role="status">{player.status()}<button class="btn" onClick={player.stop}>{t("lp-stop")}</button><button class="btn" onClick={()=>player.start(current(),o(),false,1)}>{t("lp-replay")}</button></div></Show>
 </section>
 <button class="vs-divider" aria-label={t("lp-width")} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);dragging(true)}} onPointerUp={()=>dragging(false)} onLostPointerCapture={()=>dragging(false)} onPointerMove={e=>{
 if(!drag())return
 const r=root.getBoundingClientRect(),x=(e.clientX-r.left)/r.width
 set({width:Math.max(38,Math.min(70,(o().side?1-x:x)*100))})
 }} onKeyDown={e=>{if(["ArrowLeft","ArrowRight"].includes(e.key))set({width:Math.min(70,Math.max(38,o().width+(e.key==="ArrowRight"?2:-2)))})}}/>
 <section class="vs-side">
 <nav class="vs-line"><For each={["lp-transcript","lp-saved-items","lp-practice-queue"] as const}>{(tabKey,i)=><button class="btn" aria-pressed={p.tab===i()} onClick={()=>{p.setTab(i());select();if(i()===2)player.stop();else begin(false)}}>{t(tabKey)} {i()===2?pending().length:""}</button>}</For></nav>
 <Show when={p.tab===0}>
 <Show when={rows().length} fallback={<div class="vs-scroll vs-empty"><Headphones/><h3>{t("lp-add-text")}</h3><p>{t("lp-add-hint")}</p>
 <label>{t("lp-file")}<input type="file" accept=".srt,.vtt,.txt" onChange={e=>void read(e.currentTarget.files?.[0])}/></label>
 <button class="btn primary" onClick={()=>show("import")}>{t("lp-paste")}</button> <button class="btn" onClick={()=>show("manual")}>{t("lp-manual")}</button></div>}>
 <div class="vs-line"><input class="vs-search" type="search" placeholder={t("lp-search")} aria-label={t("lp-search")} dir="auto" value={query()} onInput={e=>{search(e.currentTarget.value);focusHit(0);if(query()){following(false);scroll(matches()[0])}}}/>
 <Show when={query()}>{matches().length} {t("lp-results")} <For each={[-1,1]}>{d=><button class="btn" disabled={!matches().length} onClick={()=>{focusHit((hit()+d+matches().length)%matches().length);scroll(matches()[hit()])}}>{d<0?"↑":"↓"}</button>}</For><button class="btn" disabled={!matches().length} onClick={()=>player.seek(shifted(rows()[matches()[hit()]]).a)}>{t("lp-play")}</button></Show>
 <select aria-label={t("lp-display")} value={o().mode} onChange={e=>set({mode:e.currentTarget.value})}><option value="tap">{t("lp-tap")}</option><option value="target">{t("lp-source")}</option><option value="both">{t("lp-both")}</option><option value="hide">{t("lp-audio")}</option></select>
 <button class="btn" onClick={()=>show("import")}>{t("lp-subtitles")}</button></div>
 <details class="vs-offset"><summary>{t("lp-sync")}</summary><div class="vs-line"><label>{t("lp-offset")} <input type="number" step=".1" value={track().shift} onInput={e=>patch({shift:+e.currentTarget.value})}/></label><button class="btn" onClick={()=>patch({shift:0})}>{t("lp-zero")}</button></div></details><div class="vs-line">
 <Show when={!follow()}><button class="btn" onClick={()=>{following(true);scroll(idx())}}>{t("lp-current")}</button></Show></div>
 <div class="vs-scroll" ref={list} onWheel={()=>following(false)} onTouchMove={()=>following(false)} onPointerDown={e=>{if(e.target===list)following(false)}} onMouseUp={pick} onTouchEnd={()=>setTimeout(pick,50)} onKeyUp={pick}>
 <For each={rows()}>{(r,i)=><article classList={{live:i()===idx(),found:matches()[hit()]===i()}}>
 <div class="vs-line"><button class="btn" dir="ltr" onClick={()=>player.seek(shifted(r).a)}>{stamp(shifted(r).a)}</button>
 <button class="btn" aria-label={t("lp-repeat-range")} onClick={()=>player.start(shifted(r),o())}><Repeat/></button>
 <button class="btn" aria-label={t("lp-enqueue")} onClick={()=>enqueue(shifted(r))}><Plus/></button>
 <button class="btn" aria-label={t("lp-edit-line")} onClick={()=>{revise(copy(r));cut(Math.max(1,Math.floor(r.text.length/2)));show("edit")}}>…</button>
 <Show when={o().mode==="tap"}><button class="btn" onClick={()=>peekAt(peek()===r.id?"":r.id)}>{t("lp-meaning")}</button></Show></div>
 <Show when={o().mode!=="hide"}><p dir="auto" data-cue={i()} tabIndex={0} role="button" style={{"font-size":o().size+"px"}} onClick={()=>{if(window.getSelection()?.isCollapsed)select({...shifted(r),sentence:r.text})}} onKeyDown={e=>{if(e.key==="Enter")select({...shifted(r),sentence:r.text})}}>{r.text}</p></Show>
 <Show when={o().mode==="both"||o().mode==="tap"&&peek()===r.id}><p dir="auto" style={{"font-size":o().small+"px"}}>{r.tr||t("lp-edit-hint")}</p></Show>
 </article>}</For></div></Show></Show>
 <Show when={p.tab===1}><Show when={cardsEnabled()&&data.clips.some(c=>c.card&&c.video.id===id)}><button class="btn" onClick={()=>{player.stop();choose([]);startStudy("#"+(data.clips.find(c=>c.card&&c.video.id===id)?.deck||profile().tag).replace(/^#/,""));void openView("flashcards")}}>{t("lp-listening-review")}</button></Show><select aria-label={t("lp-filter")} onChange={e=>filterBy(e.currentTarget.value)}><For each={["lp-all","lp-no-meaning","lp-no-card","lp-in-queue"] as const}>{(s,i)=><option value={i()}>{t(s)}</option>}</For></select>
 <div class="vs-scroll"><For each={data.clips.filter(c=>c.video.id===id&&[true,!c.tr,!c.card,queued(c)][+filter()])} fallback={<p>{t("lp-empty-saved")}</p>}>{c=><article>
 <strong dir="auto">{c.text}</strong><p dir="auto">{c.tr}</p>
 <div class="vs-line"><button class="btn" onClick={()=>jump(c)}>{stamp(c.a)}</button><button class="btn" onClick={()=>{edit(copy(c));show("word")}}>{t("lp-edit")}</button><button class="btn" disabled={!!c.card||!cardsEnabled()} onClick={()=>save(c,true)}>{c.card?t("lp-has-card"):t("lp-make-card")}</button><button class="btn" onClick={()=>enqueue(c)}>+ {t("lp-queue")}</button></div></article>}</For></div></Show>
 <Show when={p.tab===2}><div class="vs-scroll">
 <div class="vs-line">
 <select aria-label={t("lp-queue-language")} value={lang()} onChange={e=>byLang(e.currentTarget.value)}><option value="">{t("lp-languages")}</option><For each={[...new Set(tasks().map(q=>q.lang))]}>{l=><option value={l}>{names().of(l) || l}</option>}</For></select>
 <select aria-label={t("lp-video")} value={film()} onChange={e=>byFilm(e.currentTarget.value)}><option value="">{t("lp-videos-all")}</option><For each={[...new Set(tasks().map(q=>q.video.id))]}>{l=><option value={l}>{tasks().find(q=>q.video.id===l)?.video.title}</option>}</For></select>
 <select aria-label={t("lp-reason")} value={reason()} onChange={e=>byReason(e.currentTarget.value)}><option value="">{t("lp-reasons")}</option><For each={reasons}>{l=><option value={l}>{t(labels[l])}</option>}</For></select>
 <select aria-label={t("lp-due")} value={due()} onChange={e=>byDue(e.currentTarget.value)}><option value="">{t("lp-pending")}</option><option value={day()}>{t("lp-today")}</option><option value={day(1)}>{t("lp-by-tomorrow")}</option><option value="done">{t("lp-finished")}</option></select>
 <label><input type="checkbox" checked={old()} onChange={()=>oldest(!old())}/>{t("lp-oldest")}</label>
 <button class="btn primary" onClick={()=>session()}>{t("lp-begin")}</button></div>
 <Show when={active()}>{q=><article class="live"><strong>{q().video.title} · {stamp(q().a)}</strong>
 <div class="vs-line"><button class="btn" onClick={()=>{if(run())playTask(q());else session(true)}}>{t("lp-continue")}</button><button class="btn" onClick={()=>finish()}>{t("lp-understood")}</button><button class="btn" onClick={()=>finish(day(1))}>{t("lp-later")}</button><input aria-label={t("lp-next-date")} type="date" min={day()} onChange={e=>{if(e.currentTarget.value)finish(e.currentTarget.value)}}/></div></article>}</Show>
 <For each={queue()} fallback={<p>{t("lp-empty-queue")}</p>}>{q=><article><strong dir="auto">{q.video.title}</strong><p dir="auto">{q.text}</p>
 <small>{q.done?t("lp-done"):t("lp-due")+" "+q.due} · {t("lp-last")} {q.last||"—"}</small>
 <div class="vs-line"><button class="btn" onClick={()=>jump(q)}>{stamp(q.a)}</button>
 <select aria-label={t("lp-practice-reason")} value={q.reason} onChange={e=>{const val=e.currentTarget.value;study.update(d=>{d.queue.find(t=>q.id===t.id)!.reason=val})}}><option value="">{t("lp-optional")}</option><For each={reasons}>{l=><option value={l}>{t(labels[l])}</option>}</For></select>
 <button class="btn" disabled={!cardsEnabled()} onClick={()=>save({...q,id:uid()},true)}>{t("lp-card")}</button>
 <button class="btn" disabled={old()} onClick={()=>{const i=tasks().indexOf(q);if(i>0)study.update(d=>d.queue.splice(i-1,0,...d.queue.splice(i,1)))}}>↑</button>
 <button class="btn" onClick={()=>remove(q)}>{t("lp-delete")}</button></div></article>}</For></div></Show>
 </section></div>
 <Show when={selected()}>{s=><footer class="vs-line"><strong dir="auto">{s().text}</strong>
 <button class="btn primary" onClick={()=>save()}>{t("lp-save")}</button><button class="btn" onClick={()=>save(undefined,false,true)}>{t("lp-meaning")}</button><button class="btn" onClick={()=>save(undefined,false,true)}>{t("lp-link")}</button><button class="btn" onClick={()=>save(undefined,true)}>{t("lp-make-card")}</button><button class="btn" onClick={()=>select()}>{t("lp-close")}</button></footer>}</Show>

 <Show when={panel()}><div class="vs-sheet"><div class="vs-line"><button class="btn" onClick={()=>{show("");root.focus()}}>{t("lp-close")}</button></div>
 <Show when={panel()==="settings"}><VideoSettings video={v}/></Show>
 <Show when={panel()==="write"&&rows()[write()]}>{c=><form class="vs-write" onSubmit={e=>{e.preventDefault();if(heard())dictate(write()+1);else check()}}>
 <h3>{t("lp-dictation")} <bdi>{write()+1} / {rows().length}</bdi></h3><p>{t("lp-dictation-hint")}</p>
 <div class="vs-line"><button type="button" class="btn" onClick={()=>hear()}><Headphones/>{t("lp-listen")}</button><button type="button" class="btn" onClick={()=>hear(write(),.75)}>{t("lp-slower")}</button></div>
 <textarea rows={3} dir="auto" lang={o().lang} spellcheck={false} autocapitalize="off" autocomplete="off" aria-label={t("lp-write-heard")} placeholder={t("lp-write-heard")} readOnly={!!heard()} value={written()} ref={el=>queueMicrotask(()=>el.focus())} onInput={e=>setWritten(e.currentTarget.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/>
 <Show when={heard()} fallback={<div class="vs-line"><button class="btn primary">{t("lp-check")}</button><button type="button" class="btn" onClick={check}>{t("lp-show-answer")}</button></div>}>{h=><>
 <p class="vs-heard" dir="auto" role="status"><For each={h()}>{w=><><span classList={{missed:!w.ok}}>{w.word}<Show when={!w.ok}><span class="sr-only"> ({t("lp-missed")})</span></Show></span> </>}</For></p>
 <Show when={c().tr}><p dir="auto">{c().tr}</p></Show>
 <p><bdi>{h().filter(x=>x.ok).length} / {h().length}</bdi> {t("lp-words-right")} · {t("lp-in-all")} <bdi>{scores().right} / {scores().all}</bdi></p>
 <div class="vs-line"><button class="btn primary" disabled={write()+1>=rows().length}>{t("lp-next-line")}</button><button type="button" class="btn" onClick={()=>dictate(write())}>{t("lp-try-again")}</button><button type="button" class="btn" onClick={()=>enqueue(shifted(c()))}><Plus/>{t("lp-queue")}</button></div></>}</Show></form>}</Show>
 <Show when={panel()==="words"}><h3>{t("lp-words")} <bdi>{words().length}</bdi></h3><p>{t("lp-words-hint")}</p>
 <ul class="vs-words"><For each={words().slice(0,150)} fallback={<li>{t("lp-words-none")}</li>}>{w=><li>
 <strong dir="auto" lang={o().lang}>{w.word}</strong><small>{w.count}×</small>
 <button class="btn" aria-label={t("lp-listen")+": "+w.word} title={t("lp-listen")} onClick={()=>player.start(shifted(rows()[w.cue]),o(),false,1)}><Headphones/></button>
 <button class="btn" disabled={savedText().has(plainText(w.word))} onClick={()=>{const r=rows()[w.cue];save({...clip({...shifted(r),text:w.word,tr:undefined},r.text)},false,true)}}>{savedText().has(plainText(w.word))?t("lp-saved"):t("lp-save")}</button>
 <button class="btn" onClick={()=>{know(w.word);info(t("lp-known"),()=>know(w.word,false))}}>{t("lp-know")}</button></li>}</For></ul></Show>
 <Show when={panel()==="import"}><h3>{t("lp-import-title")}</h3>
 <label>{t("lp-source-sub")}<input type="file" accept=".srt,.vtt,.txt" onChange={e=>void read(e.currentTarget.files?.[0])}/></label>
 <label>{t("lp-timed")}<input type="file" accept=".srt,.vtt" onChange={e=>void read(e.currentTarget.files?.[0],true)}/></label>
 <textarea rows={6} dir="auto" aria-label={t("lp-sub-text")} placeholder={t("lp-lines")} value={raw()} onInput={e=>paste(e.currentTarget.value)}/>
 <div class="vs-line"><button class="btn primary" onClick={()=>ingest(raw())}>{t("lp-import")}</button><button class="btn" disabled={!track().original.length} onClick={()=>changeRows(copy(track().original))}>{t("lp-original")}</button></div></Show>
 <Show when={panel()==="manual"}><h3>{t("lp-manual-title")} {stamp(player.time())}</h3>
 {times(manual(),range)}<textarea dir="auto" placeholder={t("lp-sentence")} value={manual().text} onInput={e=>range({...manual(),text:e.currentTarget.value})}/>
 <div class="vs-line"><button class="btn primary" onClick={player.toggle}>{t("lp-play-pause")}</button>
 <button class="btn" disabled={manual().b<=manual().a} onClick={()=>player.start(manual(),o())}>{t("lp-repeat")}</button>
 <button class="btn" disabled={manual().b<=manual().a} onClick={()=>player.start(manual(),o(),true)}>{t("lp-pronunciation")}</button>
 <button class="btn" disabled={manual().b<=manual().a} onClick={()=>enqueue(manual())}>+ {t("lp-queue")}</button>
 <button class="btn" disabled={manual().b<=manual().a||!manual().text.trim()} onClick={()=>{show("");save(clip(manual()))}}>{t("lp-save-phrase")}</button>
 <button class="btn primary" disabled={manual().b<=manual().a||!manual().text.trim()} onClick={()=>{
 changeRows([...copy(rows()),{...manual(),id:uid(),a:manual().a-track().shift,b:manual().b-track().shift}])
 const a=manual().b;range({id:uid(),a,b:a+5,text:plain()[0]||""});if(plain().length){lines(plain().slice(1));show("manual")}
 }}>{t("lp-append")}</button></div></Show>
 <Show when={panel()==="edit"&&draft()}>{c=>{
 const index=()=>rows().findIndex(x=>x.id===c().id)
 function apply(action:string){
 const x=c(),all=copy(rows()),i=index()
 if(x.b<=x.a||!x.text.trim())return info(t("lp-check-range"))
 if(action==="merge"){const y=all[i+1];all.splice(i,2,{...x,b:Math.max(y.b,x.b),text:x.text+" "+y.text,tr:[x.tr,y.tr].filter(Boolean).join(" ")})}
 else if(action==="split"){const b=x.a+(x.b-x.a)*split()/x.text.length;all.splice(i,1,{...x,b,text:x.text.slice(0,split())},{...x,id:uid(),a:b,text:x.text.slice(split()),tr:""})}
 else all[i]=x
 changeRows(all)
 }
 return <><h3>{t("lp-edit-line")}</h3>{times(c(),revise)}
 <textarea dir="auto" value={c().text} onInput={e=>revise({...c(),text:e.currentTarget.value})}/>
 <textarea dir="auto" placeholder={t("lp-translation")} value={c().tr||""} onInput={e=>revise({...c(),tr:e.currentTarget.value})}/>
 <label>{t("lp-split-point")}<input type="range" min="1" max={c().text.length-1} value={split()} onInput={e=>cut(+e.currentTarget.value)}/></label>
 <p dir="auto">{c().text.slice(0,split())} | {c().text.slice(split())}</p>
 <div class="vs-line"><button class="btn primary" onClick={()=>apply("")}>{t("lp-apply")}</button><button class="btn" disabled={index()+1>=rows().length} onClick={()=>apply("merge")}>{t("lp-merge")}</button><button class="btn" disabled={split()>=c().text.length} onClick={()=>apply("split")}>{t("lp-split")}</button></div></>
 }}</Show>
 <Show when={panel()==="word"&&editing()}>{x=><>
 <h3>{t("lp-vocabulary")}</h3><p dir="auto">{x().sentence}</p>
 <label>{t("lp-phrase")}<input dir="auto" value={x().text} onInput={e=>update({text:e.currentTarget.value})}/></label>
 <label>{t("lp-meaning")}<input dir="auto" value={x().tr||""} onInput={e=>update({tr:e.currentTarget.value})}/></label>
 <div class="vs-line"><button class="btn primary" onClick={()=>commit(x())}>{t("lp-save-phrase")}</button>
 <button disabled={!cardsEnabled()} class="btn" onClick={()=>commit({...x(),card:"listen-"+x().id,deck:profileName().tag})}>{t("lp-save-card")}</button></div>
 {times(x(),update)}
 <label>{t("lp-example")}<input dir="auto" value={x().example||""} onChange={e=>update({example:e.currentTarget.value})}/></label>
 <label>{t("lp-tags")}<input dir="auto" value={x().tags||""} onChange={e=>update({tags:e.currentTarget.value})}/></label>
 <label>{t("lp-kind")}<select value={x().kind??6} onChange={e=>update({kind:+e.currentTarget.value})}><For each={kinds}>{(k,i)=><option value={i()}>{t(k)}</option>}</For></select></label>
 <Show when={x().note}><button class="btn" disabled={!markdownPaths().includes(x().note!)} onClick={()=>{const path=x().note!;choose([]);openNote(path)}}>{markdownPaths().includes(x().note!)?"[["+x().note+"]]":t("lp-broken")}</button><button class="btn" onClick={()=>update({note:undefined})}>{t("lp-unlink")}</button></Show>
 <h4>{t("lp-existing")}</h4>
 <For each={vocabulary()}>{r=><article><button class="btn" onClick={()=>commit({...x(),note:r.path})}>{r.path.split("/").pop()}</button><p dir="auto">{contents[r.path]?.slice(0,160)}</p></article>}</For>
 <label>{t("lp-new-name")}<input dir="auto" value={name()} onInput={e=>rename(e.currentTarget.value)}/></label><p dir="ltr">{folder()}/{name()}.md</p>
 <button class="btn" disabled={busy()} onClick={()=>void makeWord()}>{t("lp-create")}</button>
 <h4>{t("lp-examples")}</h4><For each={data.clips.filter(c=>c.lang===x().lang&&c.text.toLowerCase()===x().text.toLowerCase())}>{c=><article><button class="btn" onClick={()=>{show("");jump(c)}}>{stamp(c.a)} · {c.video.title}</button><p dir="auto">{c.sentence} · {c.tr}</p></article>}</For></>}</Show>
 </div></Show>
 <Show when={notice()}><div class="vs-toast" role="status">{notice()} <Show when={undo()}><button class="btn" onClick={()=>{undo()?.();msg("")}}>{t("lp-undo")}</button></Show></div></Show>
 <Show when={study.failed()}><div role="alert">{t("lp-access")}<button class="btn" onClick={()=>void study.retry()}>{t("lp-retry")}</button></div></Show>
 </div>
}
export function practiceAt(video:Video,time:number,tab=0){
 pendingSeek=time
 launch([copy(video)],tab)
}
let pendingSeek:number|undefined,resumeTask=''

