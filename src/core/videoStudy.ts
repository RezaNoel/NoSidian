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

/** A text without its case, marks and punctuation, for searching and comparing. */
export const plainText = (s: string): string => s.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** The words of a line, as written. Languages without spaces are split by the browser's own rules. */
export function wordsOf(text: string, lang = "en"): string[] {
  const Segmenter = (Intl as { Segmenter?: new (lang: string, o: { granularity: "word" }) => { segment(text: string): Iterable<{ segment: string; isWordLike?: boolean }> } }).Segmenter;
  if (Segmenter) {
    return [...new Segmenter(lang, { granularity: "word" }).segment(text)].filter((s) => s.isWordLike).map((s) => s.segment);
  }
  return text.match(/[\p{L}\p{N}'’\p{M}]+/gu) ?? [];
}
export type Heard = { word: string; ok: boolean };
/** Dictation: which words of the line were written, in their order. */
export function checkDictation(line: string, written: string, lang = "en"): Heard[] {
  const a = wordsOf(line, lang), x = a.map(plainText), y = wordsOf(written, lang).map(plainText);
  // Longest common run of words, so that one missed word does not spoil the ones after it.
  const best = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) best[i][j] = x[i] === y[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const out: Heard[] = [];
  for (let i = 0, j = 0; i < x.length;) {
    if (j < y.length && x[i] === y[j]) { out.push({ word: a[i++], ok: true }); j++; }
    else if (j < y.length && best[i][j + 1] > best[i + 1][j]) j++;
    else out.push({ word: a[i++], ok: false });
  }
  return out;
}
export type Word = { word: string; count: number; cue: number };
/** The words a video says most, without the ones already known; `cue` is the first line with it. */
export function wordList(rows: Cue[], lang: string, known: Set<string>): Word[] {
  const found = new Map<string, Word>();
  rows.forEach((r, cue) => {
    for (const word of wordsOf(r.text, lang)) {
      const key = plainText(word);
      if (!key || /^\d+$/.test(key) || known.has(key)) continue;
      const w = found.get(key);
      if (w) w.count++; else found.set(key, { word: lang === "de" ? word : word.toLocaleLowerCase(), count: 1, cue });
    }
  });
  return [...found.values()].sort((a, b) => b.count - a.count || a.cue - b.cue);
}
/** The lines of a video ready for searching: their words and their translation. */
export const searchText = (rows: Cue[]): string[] => rows.map((r) => plainText(`${r.text} ${r.tr ?? ""}`));
/** Which lines say a text. */
export function said(lines: string[], query: string, limit = 20): number[] {
  const q = plainText(query), out: number[] = [];
  if (q) for (let i = 0; i < lines.length && out.length < limit; i++) if (lines[i].includes(q)) out.push(i);
  return out;
}
/** Days in a row with practice, ending today, or yesterday while today has none yet. */
export function streak(days: Record<string, { s: number }>, at: (back: number) => string): number {
  let n = 0;
  for (let i = days[at(0)]?.s ? 0 : 1; days[at(-i)]?.s; i++) n++;
  return n;
}
