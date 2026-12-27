use super::*;
use nosidian_core::reading::{blocks,Style};
use std::fmt::Write;

// RTF is generated locally. Only ASCII alphanumerics and punctuation other
// than the three RTF syntax characters may cross as unescaped literals.
fn formatted(body:&str)->String {
    let mut out=String::from(r"{\rtf1\ansi\uc1{\fonttbl{\f0 Segoe UI;}{\f1 Consolas;}}{\colortbl;\red38\green87\blue154;\red55\green112\blue89;}");
    for (kind,text) in blocks(body) {
        out.push_str(r"\pard\sa110\plain\f0\fs23 ");
        let rtl=text.chars().find(|c|c.is_alphabetic()).is_some_and(|c|matches!(c,'\u{0590}'..='\u{08ff}'));
        if rtl {out.push_str(r"\rtlpar\qr ");}
        match kind {
            Style::Heading=>out.push_str(r"\b\fs34\cf1 "),
            Style::Quote=>out.push_str(r"\i\li280\cf2 "),
            Style::Code=>out.push_str(r"\f1\fs21\cf2 "),
            Style::Task=>out.push_str(r"\u9744? "),
            Style::Body=>{}
        }
        for unit in text.encode_utf16() {
            match unit {
                92|123|125=>{out.push('\\');out.push(unit as u8 as char);}
                32..=126=>out.push(unit as u8 as char),
                9=>out.push_str(r"\tab "),
                _=>{let _=write!(out,r"\u{}?",unit as i16);}
            }
        }
        out.push_str(r"\par ");
    }
    out.push('}');
    out
}

// Contains derived previews only, never the mutable source of a note.
#[derive(Default)]
pub struct Cache {
    entries: std::collections::VecDeque<(String, std::rc::Rc<[u8]>)>,
}
impl Cache {
    pub fn clear(&mut self){self.entries.clear();}
    pub fn size(&self)->usize {self.entries.iter().map(|(source,data)|source.capacity()+data.len()).sum()}
    pub fn count(&self)->usize {self.entries.len()}
    fn get(&mut self,text:String,options:&Options)->std::rc::Rc<[u8]>{
        if let Some(i)=self.entries.iter().position(|(s,_)|s==&text){
            let hit=self.entries.remove(i).unwrap();
            let bytes=hit.1.clone();
            self.entries.push_back(hit);
            return bytes;
        }
        let mut data=formatted(&text).into_bytes();
        data.push(0);
        let bytes:std::rc::Rc<[u8]>=data.into();
        let needed=text.capacity()+bytes.len();
        let limit=options.cache_mib.min(64)*1024*1024;
        if options.mode!=Mode::Ultra && options.max_notes>0 && needed<=limit {
            while self.entries.len()>=options.max_notes.min(30) || self.size()+needed>limit {
                self.entries.pop_front();
            }
            self.entries.push_back((text,bytes.clone()));
        }
        bytes
    }
}

pub unsafe fn toggle(main:HWND,cache:&mut Cache,opt:&Options)->Result<(),String>{
    let editor=child(main,EDITOR);
    let old=child(main,PREVIEW);
    if !old.is_null(){
        DestroyWindow(old);
        ShowWindow(editor,SW_SHOW);
        set(child(main,TOGGLE),"Preview");
        SetFocus(editor);
        return Ok(())
    }
    let text=read(editor)?;
    if text.len()>512*1024 {return Err("Use Studio for large previews.".into())}
    let viewer=control(main,PREVIEW,w!("RICHEDIT50W"),"",ES_MULTILINE|ES_READONLY|WS_VSCROLL as i32);
    if viewer.is_null(){return Err("Cannot open preview".into())}
    layout(main);
    let data=cache.get(text,opt);
    SendMessageW(viewer,EM_SETLIMITTEXT,data.len(),0);
    // WM_SETTEXT treats RTF as literal text. EM_SETTEXTEX detects the header.
    const EM_SETTEXTEX:u32=WM_USER+97;
    let options=[0u32,0u32]; // ST_DEFAULT, CP_ACP. Unicode is escaped in the stream.
    if SendMessageW(viewer,EM_SETTEXTEX,options.as_ptr() as usize,data.as_ptr() as isize)==0 {
        DestroyWindow(viewer);
        return Err("Cannot display preview".into());
    }
    ShowWindow(editor,SW_HIDE);
    SetFocus(viewer);
    Ok(())
}

#[test]
fn bounds_preview_cache(){
    let mut cache=Cache::default();
    let mut opt=Options::default();
    for i in 0..8 {cache.get(format!("# {i}"),&opt);}
    assert_eq!(cache.count(),2);
    cache.get("# 6".into(),&opt);
    cache.get("# other".into(),&opt);
    assert_eq!(cache.entries[0].0,"# 6");
    cache.clear();
    opt.cache_mib=0;
    cache.get("text".into(),&opt);
    assert_eq!(cache.size(),0);
}

#[test]
fn escape_controls_and_rtl(){
    let rtf=formatted(r"# سلام {\object}");
    assert!(rtf.contains(r"\rtlpar"));
    assert!(rtf.contains(r"\{\\object\}"));
}
