import {describe,it,expect} from "vitest"
import {videos,subtitles,cueFinder,identity,pauseSeconds,checkDictation,wordList,said,searchText,streak} from "./videoStudy"
import {extractFlashcardsAdvanced} from "./flashcards"
const md="[[7002 - Stellt euch mal vor]]\r\n```vid\r\nhttps://www.youtube.com/watch?v=1EPYzzsi_Y4\r\n```\r\n  ```vid\nhttps://www.youtube.com/watch?v=_XDhv9wT7IU\nTitle: Sapir: Test\nExtra:   foo\n```\n#flashcards/videos/1-Eins/Nomen\nder Händler (die Händler) ::: بازرگان"
const rows=subtitles("WEBVTT\n\n00:00.200 --> 00:03.000 align:start\nHallo\nWelt\n\n00:01.000 --> 00:02.000\nHallo")
describe("video practice",()=>{
 it("parses both formats with CRLF and colons",()=>{expect(videos(md,"test.md").map(v=>v.id)).toEqual(["1EPYzzsi_Y4","_XDhv9wT7IU"]);expect(videos(md,"test.md",md.indexOf("Extra")).map(v=>v.title)).toEqual(["Sapir: Test"])})
 it("keeps reversible cards",()=>{const cards=extractFlashcardsAdvanced([{path:"test.md",content:md,createdAt:0,updatedAt:0,starred:false,snapshots:[]}],{headers:false,bullets:false,tables:false});expect(cards.some(c=>c.answer==="بازرگان")).toBe(true)})
 it("handles srt, ignores markup and malformed ranges",()=>expect(subtitles("1\n01:02:14,050 --> 01:02:15,700\n<b>ja</b>\n\ninvalid")).toMatchObject([{a:3734.05,b:3735.7,text:"ja"}]))
 it("uses half-open intervals and restores overlaps",()=>{expect(rows[0].text).toBe("Hallo\nWelt");expect([0,.2,1,2,3].map(cueFinder(rows))).toEqual([-1,0,1,0,-1])})
 it("matches utterance duration at actual speed",()=>{expect(pauseSeconds(4,.5,1,0)).toBe(8);expect(pauseSeconds(4,2,.5,0)).toBe(1);expect(pauseSeconds(4,.5,2,3)).toBe(3)})
 it("deduplicates independently of cue id and subtitle version",()=>{expect(identity("a",rows[0])).toBe(identity("a",{...rows[0],id:"other"}));expect(identity("b",rows[0])).not.toBe(identity("a",rows[0]))})
})
describe("finding and checking words",()=>{
 const line=(text:string,a:number)=>({id:String(a),a,b:a+1,text})
 it("marks only the words that were missed",()=>{
  expect(checkDictation("I'd never been there, before!","i'd been there before").map(w=>w.ok)).toEqual([true,false,true,true,true])
  expect(checkDictation("Café noir","cafe noir").every(w=>w.ok)).toBe(true)
  expect(checkDictation("one two","").map(w=>w.ok)).toEqual([false,false])
 })
 it("counts words and leaves out the known ones",()=>{
  expect(wordList([line("The cat saw the dog",0),line("The dog 12",1)],"en",new Set(["the"])).slice(0,2)).toEqual([{word:"dog",count:2,cue:0},{word:"cat",count:1,cue:0}])
 })
 it("finds the lines that say a text",()=>expect(said(searchText([line("Schöne Grüße!",0),{...line("Hallo",1),tr:"سلام"}]),"schone gr")).toEqual([0]))
 it("counts days in a row, also before today's practice",()=>{
  const at=(n:number)=>String(10+n)
  expect(streak({"10":{s:5},"9":{s:5},"7":{s:5}},n=>at(n))).toBe(2)
  expect(streak({"9":{s:5},"8":{s:5}},n=>at(n))).toBe(2)
 })
})
