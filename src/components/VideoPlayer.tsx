import {createSignal,onCleanup,onMount,Show,createEffect} from "solid-js"
import {inTauri} from "../state/backend"
import {invoke} from "@tauri-apps/api/core"
import {pauseSeconds,type Cue} from "../core/videoStudy"
import {defaults,type Options} from "../state/videoStudy"
export function transport(){
 const [time,setTime]=createSignal(0),[rates,setRates]=createSignal([1]),[status,setStatus]=createSignal(""),[playing,setPlaying]=createSignal(false)
 const [error,setError]=createSignal(""),[ready,setReady]=createSignal(false)
 let frame:HTMLIFrameElement|undefined,timer=0,timeout=0,rate=1
 let run:{a:number,b:number,round:number,n:number,speak:boolean,waiting:boolean,armed:boolean,opt:Options}|undefined
 const send=(action:string,value?:number)=>frame?.contentWindow?.postMessage({action,value},"*")
 const stop=()=>{clearInterval(timer);run=undefined;setStatus("");send("pause")}
 function seek(a:number){stop();setTime(a);send("seek",a);send("play")}
 function next(){
 if(!run)return
 if(run.n&&run.round>=run.n){const resume=run.opt.after;stop();if(resume)send("play");return}
 run.round++;run.waiting=false;run.armed=false
 setStatus("گوش بده · دور "+run.round+" از "+(run.n||"∞"))
 send("seek",run.a);send("play")
 }
 function start(c:Cue,opt=defaults,speak=false,n=opt.count){
 stop()
 if(!ready()){setError("پخش آماده نیست. اتصال را بررسی کنید و دوباره پخش کنید.");return}
 run={a:Math.max(0,c.a-opt.pad),b:c.b+opt.pad,round:0,n,speak,waiting:false,armed:false,opt}
 next()
 }
 function tick(t:number,state:number){
 setTime(t);setPlaying(state===1)
 if(!run||run.waiting)return
 if(t>=run.a-.4&&t<run.b&&state===1)run.armed=true
 if(!run.armed||t<run.b&&state!==0)return
 send("pause")
 if(!run.speak){next();return}
 run.waiting=true
 const until=performance.now()+pauseSeconds(run.b-run.a,rate,run.opt.factor,run.opt.fixed)*1000
 const count=()=>{
 if(!run)return
 const left=Math.ceil((until-performance.now())/1000)
 if(left<=0){clearInterval(timer);next()}
 else setStatus("حالا تو بگو · "+left+" ثانیه · دور "+run.round+" از "+(run.n||"∞"))
 }
 timer=window.setInterval(count,100);count()
 }
 const speed=(r:number)=>send("speed",r)
 function Player(p:{id:string,start?:number,auto?:boolean,rate?:number}){
 const [reload,setReload]=createSignal(0)
 const [origin,setOrigin]=createSignal("")
 onMount(async()=>{
 try{
 if(inTauri())setOrigin(await invoke<string>("video_origin"))
 else if(import.meta.env.DEV)setOrigin(location.protocol+"//"+(location.hostname==="localhost"?"127.0.0.1":"localhost")+":"+location.port)
 else setOrigin(location.origin+import.meta.env.BASE_URL.replace(/\/$/,""))
 }catch{setError("اتصال به پلیر محلی برقرار نشد.")}
 })
 function init(){
 stop();setReady(false);setError(navigator.onLine?"":"آفلاین هستید. برای پخش به اینترنت وصل شوید.")
 clearTimeout(timeout);timeout=window.setTimeout(()=>{if(!ready())setError("پلیر بارگذاری نشد. اتصال یا دسترسی به یوتیوب را بررسی کنید.")},15000)
 }
 function receive(e:MessageEvent){
 if(!frame||e.source!==frame.contentWindow||!e.data?.study)return
 const m=e.data
 if(m.error){stop();setError([101,150].includes(m.error)?"پخش توکار مجاز نیست":m.error===100?"ویدیو خصوصی یا حذف شده است":"خطای پخش یوتیوب "+m.error)}
 if(m.blocked)setError("برای پخش، دکمهٔ پخش یوتیوب را بزنید.")
 if(m.ready){clearTimeout(timeout);setError("");setRates(m.rates?.length?m.rates:[1]);if(p.start)send("seek",p.start);send(p.auto?"play":"pause");setReady(true)}
 if(Number.isFinite(m.time)){rate=m.speed||1;tick(m.time,m.state);if(m.state===1)setError("")}
 }
 createEffect(()=>{if(ready())speed(p.rate||1)})
 onMount(()=>{init();window.addEventListener("message",receive)})
 onCleanup(()=>{stop();clearTimeout(timeout);window.removeEventListener("message",receive);frame=undefined})
 return <><Show when={origin()}><iframe class="video-frame" title="YouTube" sandbox={origin()===location.origin?"allow-scripts":"allow-scripts allow-same-origin allow-presentation"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" ref={frame} src={origin()+"/study-player.html?retry="+reload()+"#"+p.id}/></Show>
 <Show when={error()}><div role="alert">{error()} <button class="btn" onClick={()=>{init();setReload(x=>x+1)}}>تلاش دوباره</button></div></Show></>
 }
 return {Player,time,rates,playing,ready,status,stop,seek,start,toggle:()=>send(playing()?"pause":"play")}
}
