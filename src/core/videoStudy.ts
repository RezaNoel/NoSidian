export type Video={id:string,title:string,path:string,offset:number}
export type Cue={id:string,a:number,b:number,text:string,tr?:string}
export const uid=()=>crypto.randomUUID()
export function videoBody(body:string,path="",offset=0):Video|undefined {
 const [url,...lines]=body.trim().split(/\r?\n/)
 const id=/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})(?=[?&#\s]|$)/i.exec(url.trim())?.[1]
 const title=lines.find(l=>/^\s*title\s*:/i.test(l))?.split(/:(.*)/s)[1].trim()
 if(id)return {id,title:title||path.split('/').pop()?.replace(/\.md$/i,'')||id,path,offset}
}
export function videos(md:string,path:string,pos=-1){
 const out:Video[]=[]
 for(const m of md.matchAll(/^ {0,3}(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)^ {0,3}\1[ \t]*\r?$/gm)){
 if(m[2].trim()!=='vid')continue
 const v=videoBody(m[3],path,m.index)
 if(v){if(pos>=v.offset&&pos<=v.offset+m[0].length)return [v];out.push(v)}
 }
 return out
}
export function subtitles(raw:string){
 const result:Cue[]=[]
 const seconds=(s:string)=>s.replace(',','.').split(':').reduce((a,n)=>a*60+Number(n),0)
 for(const block of raw.replace(/^\uFEFF/,'').replace(/\r/g,'').split(/\n[ \t]*\n+/)){
 const lines=block.trim().split('\n')
 if(/^(NOTE|STYLE|REGION|WEBVTT)\b/.test(lines[0]))continue
 const i=lines.findIndex(l=>l.includes('-->'))
 const m=/^\s*((?:\d+:)?[0-5]?\d:[0-5]\d(?:[.,]\d+)?)\s*-->\s*((?:\d+:)?[0-5]?\d:[0-5]\d(?:[.,]\d+)?)(?:\s|$)/.exec(lines[i])
 if(!m)continue
 const a=seconds(m[1]),b=seconds(m[2]),text=lines.slice(i+1).join('\n').replace(/<[^>]*>/g,'').trim()
 if(text&&b>a&&isFinite(b))result.push({a,b,text,id:uid()})
 }
 return result.sort((a,b)=>a.a-b.a)
}
export function cueFinder(rows:Cue[]){
 let max=0
 const ends=rows.map(r=>max=Math.max(max,r.b))
 return (t:number)=>{
 let l=0,h=rows.length
 while(l<h){const m=(l+h)>>>1;if(rows[m].a<=t)l=m+1;else h=m}
 while(l>0&&ends[--l]>t)if(rows[l].b>t)return l
 return -1
 }
}
export const pauseSeconds=(duration:number,rate:number,factor:number,fixed:number)=>fixed>0?fixed:duration/rate*factor
export const stamp=(t:number)=>new Date(Math.max(0,t)*1000).toISOString().slice(t>=3600?11:14,19)
export const link=(id:string,a:number)=>'https://www.youtube.com/watch?v='+id+'&t='+Math.floor(a)+'s'
export const identity=(id:string,r:Cue)=>JSON.stringify([id,Math.round(r.a*1000),Math.round(r.b*1000),r.text.trim().normalize()])
export const day=(n=0)=>{const d=new Date();d.setDate(d.getDate()+n);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}

