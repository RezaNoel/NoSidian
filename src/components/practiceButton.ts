import { dir, t } from "../i18n"
import { languageEnabled } from "../state/videoStudy"
import { createRoot,createEffect } from "solid-js"
import {launch} from "../state/videoStudy"
import type {Video} from "../core/videoStudy"
export function practiceButton(v:Video){
 const b=document.createElement("button")
 b.type="button";b.className="btn sm practice-btn"
 b.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 14V12a9 9 0 0 1 18 0v2M3 14h5v7H5q-2 0-2-2zM21 14h-5v7h3q2 0 2-2z"/></svg> '
 b.onmousedown=e=>e.preventDefault()
 b.onclick=e=>{e.stopPropagation();launch([v])}
 createRoot(dispose=>{
  createEffect(()=>{b.hidden=!languageEnabled();b.dir=dir();b.lastChild!.textContent=" "+t("view-language")})
  const observer=new MutationObserver(()=>{if(!b.isConnected){observer.disconnect();dispose()}})
  observer.observe(document.body,{childList:true,subtree:true})
 })
 return b
}
