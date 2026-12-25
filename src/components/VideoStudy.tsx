import {createSignal,createMemo,createEffect,For,Show,onMount,onCleanup,untrack} from "solid-js"
import {Headphones,Plus,Repeat,Maximize,Settings,ChevronLeft,ChevronRight,Minimize,Bookmark,Pause,Play} from "lucide-solid"
import {cardsEnabled,data,study,defaults,emptyTrack,profileFor,kinds,choices,choose,launch,initialTab,type Options,type Profile,type Clip,type Task} from "../state/videoStudy"
import {stamp,day,subtitles,identity,link,cueFinder,uid,type Video,type Cue} from "../core/videoStudy"
import {activePath,contents,markdownPaths,createNote,openNote} from "../state/vault"
import {loadAllNotes} from "../state/corpus"
import {comboOf,COMMANDS,keyFor} from "../state/commands"
import {startStudy} from "./flashcards/study-state"
import {openView} from "../state/views"
import {backend} from "../backend"
import {transport} from "./VideoPlayer"
import "./videoStudy.css"

const langs=["de","fa","en","hy","pt","fr","es","it","ar","tr","ru","ja","zh","ko","nl","sv"]
const reasons=["متوجه نشدم","تلفظ","عبارت کاربردی","مرور دوباره"]
const keys:Record<string,string>={"پخش":"Space","قبلی":"Alt+Left","بعدی":"Alt+Right","تکرار":"R","حلقه":"L","ذخیره":"S","صف":"Q","ترجمه":"T"}
const conflict=(key:string)=>COMMANDS.some(c=>keyFor(c.id)===key)
const binding=(label:string)=>{const k=data.keys[label]??keys[label];return k&&!conflict(k)?k:""}
const copy=<T,>(v:T):T=>JSON.parse(JSON.stringify(v))
function Languages(p:{o:Options,set:(v:Partial<Options>)=>void}){
 return <span class="vs-line" dir="ltr"><For each={["lang","meaning"] as const}>{k=><><Show when={k==="meaning"}>→</Show><select aria-label={k==="lang"?"زبان مقصد":"زبان معنی"} value={p.o[k]} onChange={e=>p.set({[k]:e.currentTarget.value})}><For each={langs}>{l=><option value={l}>{l}</option>}</For></select></>}</For></span>
}
export function VideoSettings(p:{video?:Video}){
 const [notice,msg]=createSignal("")
 const o=()=>({...data.prefs,...(p.video?data.tracks[p.video.id]?.options:{})})
 const set=(v:Partial<Options>)=>study.update(d=>Object.assign(p.video?d.tracks[p.video.id].options:d.prefs,v))
 const profile=()=>data.profiles[o().lang]||profileFor(o().lang,p.video?.path||"")
 const change=(fn:(x:Profile)=>void)=>{const lang=o().lang,pf=copy(profile());fn(pf);study.update(d=>{d.profiles[lang]=pf})}
 return <div class="vs-settings" dir="rtl">
 <h3>تنظیمات تمرین زبان · {p.video?"همین ویدیو":"همهٔ ویدیوها"}</h3>
 <div class="vs-line"><Languages o={o()} set={set}/><button class="btn" onClick={()=>study.update(d=>{if(p.video)d.tracks[p.video.id].options={};else d.prefs={...defaults}})}>بازنشانی {p.video?"همین ویدیو":"عمومی"}</button>
 </div>
 <div class="vs-grid"><For each={Object.entries({resume:"ادامه از آخرین موقعیت",auto:"پخش خودکار",follow:"دنبال‌کردن جمله",after:"ادامه بعد از تمرین",quick:"ذخیره سریع",cards:"کارت خودکار",side:"متن سمت چپ"})}>{([k,l])=><label><input type="checkbox" checked={!!o()[k as keyof Options]} onChange={e=>set({[k]:e.currentTarget.checked})}/>{l}</label>}</For>
 <For each={Object.entries({speed:["سرعت",.25,2,.25],count:["تکرار (۰ پیوسته)",0,5,1],size:["اندازه متن",14,40,1],small:["ترجمه",12,36,1],pad:["حاشیه (ثانیه)",0,5,.1],factor:["ضریب فرصت صحبت",.5,2,.1],fixed:["مکث ثابت (۰ خودکار)",0,60,.5]} as const)}>{([k,[title,min,max,step]])=><label>{title}<input type="number" min={min} max={max} step={step} value={Number(o()[k as keyof Options])} onChange={e=>{if(e.currentTarget.validity.valid)set({[k]:+e.currentTarget.value})}}/></label>}</For></div>
 <h4>پروفایل زبان · {o().lang}</h4>
 <label>بانک واژگان<input dir="ltr" value={profile().folder} onChange={e=>change(x=>x.folder=e.currentTarget.value)}/></label>
 <label>تگ کارت<input dir="ltr" value={profile().tag} onChange={e=>change(x=>x.tag=e.currentTarget.value)}/></label>
 <label><input type="checkbox" checked={profile().numbered} onChange={e=>change(x=>x.numbered=e.currentTarget.checked)}/>نام‌گذاری شماره‌دار</label>
 <div class="vs-grid"><For each={kinds}>{(k,i)=><label>{k}<input dir="ltr" value={profile().dirs[i()]} onChange={e=>change(x=>x.dirs[i()]=e.currentTarget.value)}/></label>}</For></div>
 <details><summary>میان‌برهای عمومی</summary><div class="vs-grid"><For each={Object.keys(keys)}>{l=><label>{l}<input dir="ltr" readOnly value={binding(l)} onKeyDown={e=>{
 if(["Tab","Escape"].includes(e.key))return
 e.preventDefault();e.stopPropagation();const k=comboOf(e)
 if(!k)return
 if(conflict(k)||Object.keys(keys).some(a=>a!==l&&binding(a)===k))return msg("میان‌بر تکراری است")
 study.update(d=>{d.keys[l]=k==="Backspace"?"":k});msg("")
 }}/></label>}</For></div></details><p role="status">{notice()}</p></div>
}

export function ListenCard(p:{clip:Clip,shown:boolean,skip:()=>void}){
 const player=transport(),[hint,setHint]=createSignal(false),[rate,speed]=createSignal(1)
 const c=p.clip
 const [requested,request]=createSignal(false)
 createEffect(()=>{if(player.ready()&&requested())untrack(()=>player.start(c,defaults,false,1))})
 return <div class="vs-listen" dir="rtl">
 <Show when={requested()}><player.Player id={c.video.id} rate={rate()}/></Show>
 <div class="vs-line"><button class="btn primary" onClick={()=>requested()?player.start(c,defaults,false,1):request(true)}>گوش بده</button>
 <button class="btn" disabled={!player.ready()} onClick={()=>player.start(c)}>تکرار</button>
 <select aria-label="سرعت" value={rate()} onChange={e=>speed(+e.currentTarget.value)}><For each={player.rates()}>{r=><option value={r}>{r}×</option>}</For></select>
 <button class="btn" onClick={p.skip}>رد شدن</button></div>
 <Show when={p.shown} fallback={<button class="btn" onClick={()=>setHint(true)}>{hint()?c.text[0]+" …":"راهنمای حرف اول"}</button>}>
 <p dir="auto">{c.sentence.split(c.text)[0]}<mark>{c.text}</mark>{c.sentence.split(c.text).slice(1).join(c.text)}</p><p dir="auto">{c.tr} {c.example}</p>
 <button class="btn" onClick={()=>void backend.openUrl(link(c.video.id,c.a))}>لحظهٔ اصلی</button><Show when={c.note}><button class="btn" onClick={()=>{if(c.note)openNote(c.note)}}>واژه</button></Show></Show></div>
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
 return <dialog class="vstudy" classList={{large:large()}} dir="rtl" ref={dialog} onCancel={e=>{e.preventDefault();if(large())expand(false);else choose([])}}>
 <Show when={choices().length===1?choices()[0]:null} keyed fallback={<div class="vs-settings"><h3>انتخاب ویدیو</h3><For each={choices()}>{v=><button class="btn" onClick={()=>choose([v])}>{v.title} · {v.id}</button>}</For><button class="btn" onClick={()=>choose([])}>بازگشت</button></div>}>
 {v=><Studio v={v} tab={tab()} setTab={setTab} large={large()} expand={()=>expand(!large())}/>}</Show></dialog>
}

function Studio(p:{v:Video,tab:number,setTab:(t:number)=>void,large:boolean,expand:()=>void}){
 const v=p.v,id=v.id,player=transport()
 const track=()=>data.tracks[id]
 if(!track())study.update(d=>{d.tracks[id]=emptyTrack();if(v.path.includes("31 Deutsche"))d.tracks[id].options={lang:"de",meaning:"fa"}})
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
 const timer=setInterval(remember,4000)
 onCleanup(()=>{clearInterval(timer);clearTimeout(toastTimer);remember();player.stop()})
 onMount(()=>{root.focus();void loadAllNotes()})
 const matches=createMemo(()=>query().trim()?rows().flatMap((r,i)=>(r.text+" "+(r.tr||"")).toLowerCase().includes(query().trim().toLowerCase())?[i]:[]):[])
 function scroll(i:number){const el=list?.children[i] as HTMLElement|undefined;if(el&&list)list.scrollTop=el.offsetTop-list.clientHeight/2+el.offsetHeight/2}
 createEffect(()=>{const i=idx();if(follow()&&p.tab===0&&i>=0&&!panel()&&!selected())queueMicrotask(()=>scroll(i))})
 createEffect(()=>following(o().follow))
 function navigate(d:number){const i=idx()<0?rows().filter(r=>r.a+track().shift<player.time()).length+(d<0?-1:0):idx()+d;const c=rows()[i];if(c){player.seek(shifted(c).a);following(true)}}
 function changeRows(next:Cue[],fresh=false){
 const prev=copy(track());next.sort((x,y)=>x.a-y.a)
 patch({rows:next,version:uid(),...(fresh?{original:copy(next)}:{})})
 show("");info("متن به‌روز شد",()=>patch(prev))
 }
 function ingest(text:string,second=false){
 if(text.length>5000000)return info("فایل بزرگ است. آن را تقسیم کنید.")
 const cues=subtitles(text)
 if(!cues.length){
 if(second||text.includes("-->")||!text.trim()||text.startsWith("WEBVTT"))return info("زمان‌بندی معتبر نیست. فایل دیگری انتخاب کنید.")
 const queue=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
 lines(queue.slice(1));range({...manual(),text:queue[0]});show("manual");return
 }
 if(second){const find=cueFinder(cues);changeRows(rows().map(c=>({...c,tr:cues[find((c.a+c.b)/2)]?.text||c.tr})))}
 else changeRows(cues,true)
 paste("")
 }
 async function read(file?:File,second=false){if(file)try{ingest(await file.text(),second)}catch{info("فایل خوانده نشد. دوباره انتخاب کنید.")}}
 function clip(c:Cue,full=c.text):Clip{
 return {...copy(c),id:uid(),sentence:full,video:copy(v),lang:o().lang,meaning:o().meaning,url:link(id,c.a),created:Date.now(),version:track().version}
 }
 const tasks=()=>data.queue
 const pending=()=>tasks().filter(x=>!x.done)
 const queued=(c:Cue,video=id)=>pending().some(q=>q.video.id===video&&q.a===c.a&&q.b===c.b)
 function enqueue(c=current(),tomorrow=false){
 if(queued(c))return info("این بازه در صف است")
 const q:Task={...clip(c),due:day(+tomorrow),reason:""}
 study.update(d=>d.queue.push(q));info(tomorrow?"برای فردا ثبت شد":"به صف افزوده شد",()=>study.update(d=>{d.queue=d.queue.filter(x=>x.id!==q.id)}))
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
 if(form||(!o().quick&&!card&&!input)||prev&&!card){edit(item);show("word");if(prev)info("قبلاً ذخیره شده است");return}
 commit(item);select()
 }
 function commit(x:Clip){
 if(!x.text.trim()||x.a<0||x.b<=x.a)return info("عبارت و زمان را بررسی کنید")
 const old=data.clips.find(c=>c.id===x.id),before=old&&copy(old)
 if(data.clips.some(y=>y.id!==x.id&&identity(y.video.id,y)===identity(x.video.id,x)))return info("این عبارت قبلاً ثبت شده است")
 study.update(d=>{const i=d.clips.findIndex(c=>c.id===x.id);const item={...copy(x),url:link(x.video.id,x.a)};if(i<0)d.clips.unshift(item);else d.clips[i]=item})
 info("ذخیره شد",()=>study.update(d=>{const i=d.clips.findIndex(c=>c.id===x.id);if(i>=0){if(before)d.clips[i]=before;else d.clips.splice(i,1)}}))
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
 info("حذف شد",()=>study.update(d=>{d.queue.splice(i,0,prev);d.session=session}))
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
 if(!stem||busy()||/[\\/:*?"<>|]/.test(stem)||dir.split("/").some(x=>!x||/^\.+$/.test(x)))return info("نام یا پوشه معتبر نیست")
 working(true)
 try{
 const safe=(s:string)=>s.replace(/[\r\n]/g," ").replace(/([\\`*_{}\[\]<>#|:])/g,"\\$1")
 const path=await createNote(stem,dir,"# "+safe(c.text)+"\n\n"+safe(c.tr||"")+"\n\n> "+safe(c.sentence)+"\n\n[▶ "+stamp(c.a)+"]("+c.url+") · [["+c.video.path.replace(/\.md$/i,"")+"]]\n",false)
 if(path)commit({...c,note:path});else info("ساخت انجام نشد. نام تکراری یا تعارض را بررسی کنید.")
 }finally{working(false)}
 }

 function times(c:Cue,fn:(r:Cue)=>void){
 return <div class="vs-line" dir="ltr"><For each={["a","b"] as const}>{k=><label>{k.toUpperCase()} <input aria-label={k==="a"?"شروع":"پایان"} type="number" min="0" step=".1" value={c[k]} onChange={e=>fn({...c,[k]:+e.currentTarget.value})}/><button class="btn" onClick={()=>fn({...c,[k]:+player.time().toFixed(2)})}>اکنون</button></label>}</For></div>
 }
 const [split,cut]=createSignal(1)

 function jump(x:Clip){
 if(x.video.id!==id){choose([copy(x.video)]);pendingSeek=x.a}
 else player.seek(x.a)
 }
 createEffect(()=>{if(player.ready()&&pendingSeek!==undefined){const t=pendingSeek;pendingSeek=undefined;player.seek(t)}})
 const [peek,peekAt]=createSignal("")
 return <div class="vs-root" ref={root} tabIndex={-1} onKeyDown={hot}>
 <header class="vs-line"><button class="btn" onClick={()=>choose([])}><ChevronRight/>بازگشت</button><strong dir="auto">{v.title}</strong>
 <Languages o={o()} set={set}/><button class="btn" aria-label="تنظیمات" onClick={()=>show("settings")}><Settings/></button><button class="btn" aria-label="تمرکز" onClick={p.expand}>{p.large?<Minimize/>:<Maximize/>}</button></header>
 <div class="vs-body" classList={{swap:o().side}} style={{"--width":o().width+"%"}}>
 <section class="vs-player">
 <div hidden={collapsed()}><player.Player id={id} start={start} auto={o().auto} rate={o().speed}/></div>
 <div class="vs-line vs-controls">
 <button class="btn" aria-label="جمله قبلی" onClick={()=>navigate(-1)}><ChevronLeft/></button>
 <button class="btn primary" aria-label="پخش یا مکث" onClick={player.toggle}>{player.playing()?<Pause/>:<Play/>}<bdi>{stamp(player.time())}</bdi></button>
 <button class="btn" aria-label="جمله بعدی" onClick={()=>navigate(1)}><ChevronRight/></button>
 <button class="btn" onClick={()=>player.start(current(),o())}><Repeat/>تکرار</button>
 <select aria-label="تعداد تکرار" value={o().count} onChange={e=>set({count:+e.currentTarget.value})}><For each={[1,2,3,5,0]}>{n=><option value={n}>{n||"∞"}</option>}</For></select>
 <select aria-label="سرعت" value={o().speed} onChange={e=>set({speed:+e.currentTarget.value})}><For each={player.rates()}>{n=><option value={n}>{n}×</option>}</For></select>
 <button class="btn" title="گوش بده و تکرار کن" onClick={()=>player.start(current(),o(),true)}><Headphones/>تمرین تلفظ</button>
 <button class="btn" onClick={()=>enqueue()}><Plus/>صف تمرین</button>
 <button class="btn primary" onClick={()=>save()}><Bookmark/>ذخیره</button>
 <details class="vs-more"><summary class="btn" title="ابزارهای بیشتر" aria-label="ابزارهای بیشتر">•••</summary><div onClick={e=>{if((e.target as Element).closest("button"))e.currentTarget.parentElement?.removeAttribute("open")}}>
 <button class="btn" onClick={()=>enqueue(current(),true)}>تمرین فردا</button>
 <button class="btn" onClick={()=>{if(idx()>=0)range(current());show("manual")}}>بازهٔ دلخواه A–B</button>
 <button class="btn" onClick={()=>collapse(!collapsed())}>{collapsed()?"نمایش":"جمع"}</button>
 <button class="btn" onClick={()=>player.seek(0)}>از ابتدا</button></div></details>
 </div>
 <Show when={player.status()}><div class="vs-line" role="status">{player.status()}<button class="btn" onClick={player.stop}>توقف تمرین</button><button class="btn" onClick={()=>player.start(current(),o(),false,1)}>پخش مجدد</button></div></Show>
 </section>
 <button class="vs-divider" aria-label="عرض ویدیو" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);dragging(true)}} onPointerUp={()=>dragging(false)} onLostPointerCapture={()=>dragging(false)} onPointerMove={e=>{
 if(!drag())return
 const r=root.getBoundingClientRect(),x=(e.clientX-r.left)/r.width
 set({width:Math.max(38,Math.min(70,(o().side?1-x:x)*100))})
 }} onKeyDown={e=>{if(["ArrowLeft","ArrowRight"].includes(e.key))set({width:Math.min(70,Math.max(38,o().width+(e.key==="ArrowRight"?2:-2)))})}}/>
 <section class="vs-side">
 <nav class="vs-line"><For each={["متن","ذخیره‌ها","صف تمرین"]}>{(t,i)=><button class="btn" aria-pressed={p.tab===i()} onClick={()=>{p.setTab(i());select();if(i()===2)player.stop();else begin(false)}}>{t} {i()===2?pending().length:""}</button>}</For></nav>
 <Show when={p.tab===0}>
 <Show when={rows().length} fallback={<div class="vs-scroll vs-empty"><Headphones/><h3>متن زمان‌دار را اضافه کنید</h3><p>برای شروع یک فایل زیرنویس انتخاب کنید یا زمان جمله را هنگام پخش ثبت کنید.</p>
 <label>ورود SRT یا VTT<input type="file" accept=".srt,.vtt,.txt" onChange={e=>void read(e.currentTarget.files?.[0])}/></label>
 <button class="btn primary" onClick={()=>show("import")}>چسباندن متن</button> <button class="btn" onClick={()=>show("manual")}>ثبت دستی بازه</button></div>}>
 <div class="vs-line"><input class="vs-search" type="search" placeholder="جست‌وجو در متن" aria-label="جست‌وجو در متن" dir="auto" value={query()} onInput={e=>{search(e.currentTarget.value);focusHit(0);if(query()){following(false);scroll(matches()[0])}}}/>
 <Show when={query()}>{matches().length} نتیجه <For each={[-1,1]}>{d=><button class="btn" disabled={!matches().length} onClick={()=>{focusHit((hit()+d+matches().length)%matches().length);scroll(matches()[hit()])}}>{d<0?"↑":"↓"}</button>}</For><button class="btn" disabled={!matches().length} onClick={()=>player.seek(shifted(rows()[matches()[hit()]]).a)}>پخش</button></Show>
 <select aria-label="نمای متن" value={o().mode} onChange={e=>set({mode:e.currentTarget.value})}><option value="tap">ترجمه با لمس</option><option value="target">متن اصلی</option><option value="both">دوزبانه</option><option value="hide">شنیداری</option></select>
 <button class="btn" onClick={()=>show("import")}>زیرنویس</button></div>
 <details class="vs-offset"><summary>هماهنگی زیرنویس</summary><div class="vs-line"><label>اختلاف زمان <input type="number" step=".1" value={track().shift} onInput={e=>patch({shift:+e.currentTarget.value})}/></label><button class="btn" onClick={()=>patch({shift:0})}>صفر</button></div></details><div class="vs-line">
 <Show when={!follow()}><button class="btn" onClick={()=>{following(true);scroll(idx())}}>رفتن به جمله‌ی فعلی</button></Show></div>
 <div class="vs-scroll" ref={list} onWheel={()=>following(false)} onTouchMove={()=>following(false)} onPointerDown={e=>{if(e.target===list)following(false)}} onMouseUp={pick} onTouchEnd={()=>setTimeout(pick,50)} onKeyUp={pick}>
 <For each={rows()}>{(r,i)=><article classList={{live:i()===idx(),found:matches()[hit()]===i()}}>
 <div class="vs-line"><button class="btn" dir="ltr" onClick={()=>player.seek(shifted(r).a)}>{stamp(shifted(r).a)}</button>
 <button class="btn" aria-label="تکرار بازه" onClick={()=>player.start(shifted(r),o())}><Repeat/></button>
 <button class="btn" aria-label="افزودن به صف" onClick={()=>enqueue(shifted(r))}><Plus/></button>
 <button class="btn" aria-label="ویرایش جمله" onClick={()=>{revise(copy(r));cut(Math.max(1,Math.floor(r.text.length/2)));show("edit")}}>…</button>
 <Show when={o().mode==="tap"}><button class="btn" onClick={()=>peekAt(peek()===r.id?"":r.id)}>معنی</button></Show></div>
 <Show when={o().mode!=="hide"}><p dir="auto" data-cue={i()} tabIndex={0} role="button" style={{"font-size":o().size+"px"}} onClick={()=>{if(window.getSelection()?.isCollapsed)select({...shifted(r),sentence:r.text})}} onKeyDown={e=>{if(e.key==="Enter")select({...shifted(r),sentence:r.text})}}>{r.text}</p></Show>
 <Show when={o().mode==="both"||o().mode==="tap"&&peek()===r.id}><p dir="auto" style={{"font-size":o().small+"px"}}>{r.tr||"برای افزودن ترجمه، ویرایش جمله را باز کنید."}</p></Show>
 </article>}</For></div></Show></Show>
 <Show when={p.tab===1}><Show when={cardsEnabled()&&data.clips.some(c=>c.card&&c.video.id===id)}><button class="btn" onClick={()=>{player.stop();choose([]);startStudy("#"+(data.clips.find(c=>c.card&&c.video.id===id)?.deck||profile().tag).replace(/^#/,""));void openView("flashcards")}}>مرور شنیداری</button></Show><select aria-label="فیلتر ذخیره‌ها" onChange={e=>filterBy(e.currentTarget.value)}><For each={["همه","بدون معنی","بدون کارت","در صف"]}>{(s,i)=><option value={i()}>{s}</option>}</For></select>
 <div class="vs-scroll"><For each={data.clips.filter(c=>c.video.id===id&&[true,!c.tr,!c.card,queued(c)][+filter()])} fallback={<p>عبارتی ذخیره نشده است.</p>}>{c=><article>
 <strong dir="auto">{c.text}</strong><p dir="auto">{c.tr}</p>
 <div class="vs-line"><button class="btn" onClick={()=>jump(c)}>{stamp(c.a)}</button><button class="btn" onClick={()=>{edit(copy(c));show("word")}}>ویرایش</button><button class="btn" disabled={!!c.card||!cardsEnabled()} onClick={()=>save(c,true)}>{c.card?"کارت دارد":"ساخت کارت"}</button><button class="btn" onClick={()=>enqueue(c)}>+ صف</button></div></article>}</For></div></Show>
 <Show when={p.tab===2}><div class="vs-scroll">
 <div class="vs-line">
 <select aria-label="زبان صف" value={lang()} onChange={e=>byLang(e.currentTarget.value)}><option value="">همه زبان‌ها</option><For each={[...new Set(tasks().map(q=>q.lang))]}>{l=><option>{l}</option>}</For></select>
 <select aria-label="ویدیو" value={film()} onChange={e=>byFilm(e.currentTarget.value)}><option value="">همه ویدیوها</option><For each={[...new Set(tasks().map(q=>q.video.id))]}>{l=><option value={l}>{tasks().find(q=>q.video.id===l)?.video.title}</option>}</For></select>
 <select aria-label="دلیل" value={reason()} onChange={e=>byReason(e.currentTarget.value)}><option value="">همه دلیل‌ها</option><For each={reasons}>{l=><option>{l}</option>}</For></select>
 <select aria-label="موعد" value={due()} onChange={e=>byDue(e.currentTarget.value)}><option value="">در انتظار</option><option value={day()}>تا امروز</option><option value={day(1)}>تا فردا</option><option value="done">تمام‌شده</option></select>
 <label><input type="checkbox" checked={old()} onChange={()=>oldest(!old())}/>قدیمی‌ترین</label>
 <button class="btn primary" onClick={()=>session()}>شروع تمرین</button></div>
 <Show when={active()}>{q=><article class="live"><strong>{q().video.title} · {stamp(q().a)}</strong>
 <div class="vs-line"><button class="btn" onClick={()=>{if(run())playTask(q());else session(true)}}>ادامه / دوباره</button><button class="btn" onClick={()=>finish()}>فهمیدم</button><button class="btn" onClick={()=>finish(day(1))}>بعداً · فردا</button><input aria-label="تاریخ بعدی" type="date" min={day()} onChange={e=>{if(e.currentTarget.value)finish(e.currentTarget.value)}}/></div></article>}</Show>
 <For each={queue()} fallback={<p>موردی برای تمرین نیست.</p>}>{q=><article><strong dir="auto">{q.video.title}</strong><p dir="auto">{q.text}</p>
 <small>{q.done?"تمام شد":"موعد "+q.due} · آخرین تمرین {q.last||"—"}</small>
 <div class="vs-line"><button class="btn" onClick={()=>jump(q)}>{stamp(q.a)}</button>
 <select aria-label="دلیل تمرین" value={q.reason} onChange={e=>{const val=e.currentTarget.value;study.update(d=>{d.queue.find(t=>q.id===t.id)!.reason=val})}}><option value="">دلیل اختیاری</option><For each={reasons}>{l=><option>{l}</option>}</For></select>
 <button class="btn" disabled={!cardsEnabled()} onClick={()=>save({...q,id:uid()},true)}>کارت</button>
 <button class="btn" disabled={old()} onClick={()=>{const i=tasks().indexOf(q);if(i>0)study.update(d=>d.queue.splice(i-1,0,...d.queue.splice(i,1)))}}>↑</button>
 <button class="btn" onClick={()=>remove(q)}>حذف</button></div></article>}</For></div></Show>
 </section></div>
 <Show when={selected()}>{s=><footer class="vs-line"><strong dir="auto">{s().text}</strong>
 <button class="btn primary" onClick={()=>save()}>ذخیره</button><button class="btn" onClick={()=>save(undefined,false,true)}>معنی</button><button class="btn" onClick={()=>save(undefined,false,true)}>پیوند واژه</button><button class="btn" onClick={()=>save(undefined,true)}>ساخت کارت</button><button class="btn" onClick={()=>select()}>بستن</button></footer>}</Show>

 <Show when={panel()}><div class="vs-sheet"><div class="vs-line"><button class="btn" onClick={()=>{show("");root.focus()}}>بستن</button></div>
 <Show when={panel()==="settings"}><VideoSettings video={v}/></Show>
 <Show when={panel()==="import"}><h3>ورود متن و ترجمه</h3>
 <label>زیرنویس اصلی<input type="file" accept=".srt,.vtt,.txt" onChange={e=>void read(e.currentTarget.files?.[0])}/></label>
 <label>ترجمه زمان‌دار<input type="file" accept=".srt,.vtt" onChange={e=>void read(e.currentTarget.files?.[0],true)}/></label>
 <textarea rows={6} dir="auto" aria-label="متن زیرنویس" placeholder="متن زمان‌دار یا هر جمله در یک خط" value={raw()} onInput={e=>paste(e.currentTarget.value)}/>
 <div class="vs-line"><button class="btn primary" onClick={()=>ingest(raw())}>وارد کردن</button><button class="btn" disabled={!track().original.length} onClick={()=>changeRows(copy(track().original))}>نسخه اصلی</button></div></Show>
 <Show when={panel()==="manual"}><h3>بازهٔ دستی · {stamp(player.time())}</h3>
 {times(manual(),range)}<textarea dir="auto" placeholder="عبارت یا جمله" value={manual().text} onInput={e=>range({...manual(),text:e.currentTarget.value})}/>
 <div class="vs-line"><button class="btn primary" onClick={player.toggle}>پخش / مکث</button>
 <button class="btn" disabled={manual().b<=manual().a} onClick={()=>player.start(manual(),o())}>تکرار</button>
 <button class="btn" disabled={manual().b<=manual().a} onClick={()=>player.start(manual(),o(),true)}>تلفظ</button>
 <button class="btn" disabled={manual().b<=manual().a} onClick={()=>enqueue(manual())}>+ صف</button>
 <button class="btn" disabled={manual().b<=manual().a||!manual().text.trim()} onClick={()=>{show("");save(clip(manual()))}}>ذخیره عبارت</button>
 <button class="btn primary" disabled={manual().b<=manual().a||!manual().text.trim()} onClick={()=>{
 changeRows([...copy(rows()),{...manual(),id:uid(),a:manual().a-track().shift,b:manual().b-track().shift}])
 const a=manual().b;range({id:uid(),a,b:a+5,text:plain()[0]||""});if(plain().length){lines(plain().slice(1));show("manual")}
 }}>افزودن به متن</button></div></Show>
 <Show when={panel()==="edit"&&draft()}>{c=>{
 const index=()=>rows().findIndex(x=>x.id===c().id)
 function apply(action:string){
 const x=c(),all=copy(rows()),i=index()
 if(x.b<=x.a||!x.text.trim())return info("متن و بازه را بررسی کنید")
 if(action==="merge"){const y=all[i+1];all.splice(i,2,{...x,b:Math.max(y.b,x.b),text:x.text+" "+y.text,tr:[x.tr,y.tr].filter(Boolean).join(" ")})}
 else if(action==="split"){const b=x.a+(x.b-x.a)*split()/x.text.length;all.splice(i,1,{...x,b,text:x.text.slice(0,split())},{...x,id:uid(),a:b,text:x.text.slice(split()),tr:""})}
 else all[i]=x
 changeRows(all)
 }
 return <><h3>ویرایش جمله</h3>{times(c(),revise)}
 <textarea dir="auto" value={c().text} onInput={e=>revise({...c(),text:e.currentTarget.value})}/>
 <textarea dir="auto" placeholder="ترجمه" value={c().tr||""} onInput={e=>revise({...c(),tr:e.currentTarget.value})}/>
 <label>نقطه تقسیم<input type="range" min="1" max={c().text.length-1} value={split()} onInput={e=>cut(+e.currentTarget.value)}/></label>
 <p dir="auto">{c().text.slice(0,split())} | {c().text.slice(split())}</p>
 <div class="vs-line"><button class="btn primary" onClick={()=>apply("")}>ثبت تغییرات</button><button class="btn" disabled={index()+1>=rows().length} onClick={()=>apply("merge")}>اتصال به بعدی</button><button class="btn" disabled={split()>=c().text.length} onClick={()=>apply("split")}>تقسیم تقریبی</button></div></>
 }}</Show>
 <Show when={panel()==="word"&&editing()}>{x=><>
 <h3>عبارت و واژگان</h3><p dir="auto">{x().sentence}</p>
 <label>عبارت<input dir="auto" value={x().text} onInput={e=>update({text:e.currentTarget.value})}/></label>
 <label>معنی<input dir="auto" value={x().tr||""} onInput={e=>update({tr:e.currentTarget.value})}/></label>
 <div class="vs-line"><button class="btn primary" onClick={()=>commit(x())}>ذخیره عبارت</button>
 <button disabled={!cardsEnabled()} class="btn" onClick={()=>commit({...x(),card:"listen-"+x().id,deck:profileName().tag})}>ذخیره و ساخت کارت</button></div>
 {times(x(),update)}
 <label>مثال شخصی<input dir="auto" value={x().example||""} onChange={e=>update({example:e.currentTarget.value})}/></label>
 <label>تگ‌ها<input dir="auto" value={x().tags||""} onChange={e=>update({tags:e.currentTarget.value})}/></label>
 <label>نوع واژه<select value={x().kind??6} onChange={e=>update({kind:+e.currentTarget.value})}><For each={kinds}>{(k,i)=><option value={i()}>{k}</option>}</For></select></label>
 <Show when={x().note}><button class="btn" disabled={!markdownPaths().includes(x().note!)} onClick={()=>{const path=x().note!;choose([]);openNote(path)}}>{markdownPaths().includes(x().note!)?"[["+x().note+"]]":"پیوند خراب · دوباره انتخاب کنید"}</button><button class="btn" onClick={()=>update({note:undefined})}>قطع پیوند</button></Show>
 <h4>پیوند به یادداشت موجود</h4>
 <For each={vocabulary()}>{r=><article><button class="btn" onClick={()=>commit({...x(),note:r.path})}>{r.path.split("/").pop()}</button><p dir="auto">{contents[r.path]?.slice(0,160)}</p></article>}</For>
 <label>نام یادداشت تازه<input dir="auto" value={name()} onInput={e=>rename(e.currentTarget.value)}/></label><p dir="ltr">{folder()}/{name()}.md</p>
 <button class="btn" disabled={busy()} onClick={()=>void makeWord()}>ساخت یادداشت و پیوند</button>
 <h4>مثال‌های ذخیره‌شده</h4><For each={data.clips.filter(c=>c.lang===x().lang&&c.text.toLowerCase()===x().text.toLowerCase())}>{c=><article><button class="btn" onClick={()=>{show("");jump(c)}}>{stamp(c.a)} · {c.video.title}</button><p dir="auto">{c.sentence} · {c.tr}</p></article>}</For></>}</Show>
 </div></Show>
 <Show when={notice()}><div class="vs-toast" role="status">{notice()} <Show when={undo()}><button class="btn" onClick={()=>{undo()?.();msg("")}}>بازگردانی</button></Show></div></Show>
 <Show when={study.failed()}><div role="alert">ذخیره یا خواندن انجام نشد. دسترسی Vault را بررسی کنید.<button class="btn" onClick={()=>void study.retry()}>تلاش دوباره</button></div></Show>
 </div>
}
export function practiceAt(video:Video,time:number,tab=0){
 pendingSeek=time
 launch([copy(video)],tab)
}
let pendingSeek:number|undefined,resumeTask=''

