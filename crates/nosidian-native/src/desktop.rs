mod session;
mod memory;
mod preview;

use session::*;
use nosidian_core::{ConfigStore, notes, fsutil::write_json_atomic};
use std::{cell::RefCell, path::PathBuf, ptr::null_mut, time::Instant};
use windows_sys::{w,Win32::{Foundation::*,Graphics::Gdi::*,System::LibraryLoader::LoadLibraryW,
 UI::{Controls::*,WindowsAndMessaging::*,Input::KeyboardAndMouse::*}}};

const FILES:usize=1;
const SEARCH:usize=2;
const EDITOR:usize=3;
const SAVE:usize=4;
const STUDIO:usize=5;
const MODE:usize=6;
const DIAG:usize=7;
const TABS:usize=8;
const DAILY:usize=9;
const OUTLINE:usize=10;
const UNLOAD:usize=11;
const GPU:usize=12;
const TIMEOUT:usize=13;
const RELOAD:usize=14;
const PREVIEW:usize=16;
const TOGGLE:usize=17;
const ANIMATION:usize=18;
const EFFECTS:usize=19;
const MIB:usize=20;
const COUNT:usize=21;
const LAZY:usize=22;
const STATS:usize=23;
const CACHE_LIMITS:[usize;5]=[0,1,4,8,16];
const NOTE_LIMITS:[usize;5]=[0,1,2,5,10];
const ACTION:u32=WM_APP+1;
const EM_SETUNDOLIMIT:u32=WM_USER+82;
const EM_SETTEXTMODE:u32=WM_USER+89;

thread_local! {
    static ROWS:RefCell<Vec<std::rc::Rc<str>>>=const {RefCell::new(Vec::new())};
}
fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain(Some(0)).collect()}
unsafe fn set(h:HWND,s:&str){SetWindowTextW(h,wide(s).as_ptr());}
unsafe fn read(h:HWND)->Result<String,String>{
    let len=GetWindowTextLengthW(h);
    let mut buf=vec![0u16;len as usize+1];
    let n=GetWindowTextW(h,buf.as_mut_ptr(),len+1);
    if n==0 && len>0{return Err("Editor read failed".into())}
    String::from_utf16(&buf[..n as usize]).map_err(|e|e.to_string())
}
unsafe fn child(h:HWND,id:usize)->HWND{GetDlgItem(h,id as i32)}
unsafe fn control(h:HWND,id:usize,class:*const u16,title:&str,flags:i32)->HWND{
    let c=CreateWindowExW(0,class,wide(title).as_ptr(),WS_CHILD|WS_VISIBLE|WS_TABSTOP|flags as u32,0,0,1,1,h,id as _,null_mut(),null_mut());
    SendMessageW(c,WM_SETFONT,GetStockObject(DEFAULT_GUI_FONT) as usize,1);
    c
}
unsafe fn layout(h:HWND){
    let mut r=RECT::default();
    GetClientRect(h,&mut r);
    let width=r.right.max(860);
    let height=r.bottom.max(440);
    let side=(width/4).clamp(225,360);
    let place=|id,x,y,w,hgt|{ MoveWindow(child(h,id),x,y,w,hgt,1); };
    place(SEARCH,10,50,side-18,27);
    place(FILES,10,82,side-18,height-150);
    place(EDITOR,side,50,width-side-10,height-118);
    if !child(h,PREVIEW).is_null(){place(PREVIEW,side,50,width-side-10,height-118);}
    place(TABS,10,10,side-18,360);
    let mut x=side;
    for (id,len) in [(SAVE,59),(DAILY,61),(TOGGLE,74),(OUTLINE,68),(RELOAD,62),(STUDIO,79),(MODE,105),(DIAG,82)]{
        place(id,x,9,len-4,if id==MODE{120}else{30});
        x+=len;
    }
    place(UNLOAD,10,height-34,116,25);
    place(TIMEOUT,130,height-34,80,160);
    place(GPU,225,height-34,124,25);
    place(ANIMATION,350,height-34,100,25);
    place(EFFECTS,455,height-34,85,25);
    place(MIB,545,height-34,100,160);
    place(COUNT,650,height-34,105,160);
    place(LAZY,10,height-62,155,24);
    place(STATS,165,height-62,126,24);
    place(15,300,height-62,width-310,24);
}
unsafe extern "system" fn procedure(h:HWND,msg:u32,w:usize,l:isize)->isize{
    match msg {
        WM_COMMAND=>{PostMessageW(h,ACTION,w,l);0}
        WM_CLOSE=>{PostMessageW(h,ACTION,0,0);0}
        WM_DESTROY=>{PostQuitMessage(0);0}
        WM_SIZE=>{layout(h);0}
        WM_GETMINMAXINFO=>{
            (*(l as *mut MINMAXINFO)).ptMinTrackSize=POINT{x:940,y:520};0
        }
        WM_DRAWITEM if w==FILES=>{
            let item=&*(l as *const DRAWITEMSTRUCT);
            let sel=item.itemState & ODS_SELECTED!=0;
            FillRect(item.hDC,&item.rcItem,GetSysColorBrush(if sel{COLOR_HIGHLIGHT}else{COLOR_WINDOW}));
            SetTextColor(item.hDC,GetSysColor(if sel{COLOR_HIGHLIGHTTEXT}else{COLOR_WINDOWTEXT}));
            SetBkMode(item.hDC,TRANSPARENT as i32);
            ROWS.with(|rows|if let Some(path)=rows.borrow().get(item.itemID as usize){
                let mut rect=item.rcItem;
                rect.left+=6;
                let mut label=wide(path);
                DrawTextW(item.hDC,label.as_mut_ptr(),-1,&mut rect,DT_END_ELLIPSIS|DT_VCENTER|DT_SINGLELINE|DT_NOPREFIX);
            });
            1
        }
        _=>DefWindowProcW(h,msg,w,l)
    }
}

struct App {
    h:HWND,
    dir:PathBuf,
    ws:Option<Workspace>,
    settings:Options,
    manager:WebViewLifecycleManager,
    ready:u128,
    isolated:bool,
    cache:preview::Cache,
}

impl App {
 unsafe fn refresh(&mut self)->Result<(),String>{
    self.cache.clear();
    let vault=ConfigStore::new(&self.dir).active_vault().map_err(|e|e.to_string())?;
    let next=vault.map(Workspace::load).transpose()?;
    self.ws=next;
    self.filter()?;
    let path=self.ws.as_ref().and_then(|ws|ws.profile.active_tab.clone()).filter(|p|p.to_lowercase().ends_with(".md"));
    self.open(path.as_deref())?;
    Ok(())
 }
 unsafe fn filter(&self)->Result<(),String>{
    let query=read(child(self.h,SEARCH))?.to_lowercase();
    let rows:Vec<_>=self.ws.iter().flat_map(|ws|ws.paths.iter())
        .filter(|p|query.is_empty()||p.to_lowercase().contains(&query)).cloned().collect();
    let count=rows.len();
    ROWS.with(|r|r.replace(rows));
    let list=child(self.h,FILES);
    SendMessageW(list,LB_SETCOUNT,count,0);
    InvalidateRect(list,null_mut(),1);
    set(child(self.h,15),&format!("Native   ·   {count} files   ·   Ctrl+S save   ·   Ctrl+Enter Studio"));
    Ok(())
 }
 unsafe fn save(&mut self)->Result<(),String>{
    let edit=child(self.h,EDITOR);
    if SendMessageW(edit,EM_GETMODIFY,0,0)==0{return Ok(())}
    let ws=self.ws.as_mut().ok_or("No vault")?;
    let doc=ws.active.as_mut().ok_or("No active note")?;
    doc.save(&ws.root,&read(edit)?)?;
    SendMessageW(edit,EM_SETMODIFY,0,0);
    set(child(self.h,15),&format!("Saved   ·   {}",doc.path));
    Ok(())
 }
 unsafe fn open(&mut self,path:Option<&str>)->Result<(),String>{
    self.save()?;
    if !child(self.h,PREVIEW).is_null(){preview::toggle(self.h,&mut self.cache,&self.settings)?;}
    let edit=child(self.h,EDITOR);
    let tabs=child(self.h,TABS);
    let mut editable=false;
    let mut content="Open a vault in Studio to begin, or select a Markdown file.";
    if let Some(ws)=&mut self.ws{
        if let Some(path)=path{
            if let Err(error)=ws.select(path){
                if ws.active.is_some(){return Err(error)}
                set(child(self.h,15),&error);
            }
        }
        if let Some(doc)=&ws.active{
            editable=true;
            content=doc.text();
            set(self.h,&format!("NoSidian Native  ·  {}  —  {:?}",doc.path,self.settings.mode));
        }
        SendMessageW(tabs,CB_RESETCONTENT,0,0);
        for (index,tab) in ws.profile.open_tabs.iter().enumerate(){
            SendMessageW(tabs,CB_ADDSTRING,0,wide(tab).as_ptr() as isize);
            if Some(tab)==ws.profile.active_tab.as_ref(){SendMessageW(tabs,CB_SETCURSEL,index,0);}
        }
    }
    SendMessageW(edit,EM_SETREADONLY,1,0);
    if SetWindowTextW(edit,wide(content).as_ptr())==0{return Err("Unable to load editor".into())}
    SendMessageW(edit,EM_EMPTYUNDOBUFFER,0,0);
    SendMessageW(edit,EM_SETMODIFY,0,0);
    SendMessageW(edit,EM_SETREADONLY,(!editable) as usize,0);
    Ok(())
 }
 unsafe fn studio(&mut self)->Result<(),String>{
    if self.isolated {return Err("Studio is disabled for isolated benchmark vaults.".into())}
    self.save()?;
    if let Some(ws)=&self.ws { ws.handoff(&self.dir)?; }
    self.manager.before=memory::sample(std::process::id())?.working;
    self.manager.launch(&self.settings)?;
    self.cache.clear();
    self.ws=None;
    ROWS.with(|rows|rows.borrow_mut().clear());
    SendMessageW(child(self.h,FILES),LB_SETCOUNT,0,0);
    SendMessageW(child(self.h,TABS),CB_RESETCONTENT,0,0);
    self.open(None)?;
    ShowWindow(self.h,SW_HIDE);
    SetTimer(self.h,1,500,None);
    Ok(())
 }
 unsafe fn poll(&mut self)->Result<(),String>{
    if !self.manager.finished()? {return Ok(())}
    KillTimer(self.h,1);
    self.manager.after=memory::sample(std::process::id()).map(|s|s.working).unwrap_or_default();
    ShowWindow(self.h,SW_SHOW);
    SetForegroundWindow(self.h);
    self.refresh()
 }
 unsafe fn diagnostics(&self)->Result<(),String>{
    let s=memory::sample(std::process::id())?;
    let mb=|b:u64|b as f64/1048576.;
    let m=&self.manager;
    let body=format!("Tree working set: {:.2} MiB\nPrivate commit: {:.2} MiB\nNative + core: {:.2} MiB\nStudio host: {:.2} MiB\nWebView2 processes: {}\nUnreadable processes: {}\nActive hosts: {}\nNative workers / watchers: 0 / 0\nResident notes: {}\nNative ready: {} ms\nBefore launch / after exit: {:.2} / {:.2} MiB\nChild PIDs: {:?}",
        mb(s.working),mb(s.private),mb(s.native),mb(s.studio),s.web,s.inaccessible,m.child.is_some() as u8,
        self.ws.as_ref().is_some_and(|w|w.active.is_some()) as u8,self.ready,mb(m.before),mb(m.after),s.descendants);
    let body=format!("{body}\nPreview LRU: {} entries, {:.2} MiB\nPreview cache budget: {} notes / {} MiB",self.cache.count(),mb(self.cache.size() as u64),
        if self.settings.mode==Mode::Ultra{0}else{self.settings.max_notes},
        if self.settings.mode==Mode::Ultra{0}else{self.settings.cache_mib});
    MessageBoxW(self.h,wide(&body).as_ptr(),w!("NoSidian · Memory"),MB_OK);
    Ok(())
 }
 unsafe fn action(&mut self,id:usize,event:u32)->Result<(),String>{
    if self.manager.child.is_some() && id!=DIAG {return Ok(())}
    let h=self.h;
    let selected=|id|SendMessageW(child(h,id),CB_GETCURSEL,0,0) as usize;
    match id {
        0=>{
            self.save()?;
            if !self.isolated {
                if let Some(ws)=&self.ws {
                    if ws.active.is_some(){
                        if let Err(e)=ws.handoff(&self.dir) {
                            let prompt=format!("{e}\nYour note is saved. Exit without saving the tab selection?");
                            if MessageBoxW(self.h,wide(&prompt).as_ptr(),w!("NoSidian"),MB_YESNO|MB_DEFBUTTON2)!=IDYES{return Ok(())}
                        }
                    }
                }
            }
            DestroyWindow(self.h);
        }
        FILES if event==LBN_DBLCLK=>{
            let i=SendMessageW(child(self.h,FILES),LB_GETCURSEL,0,0) as usize;
            let path=ROWS.with(|r|r.borrow().get(i).cloned());
            if let Some(path)=path {self.open(Some(&path))?;}
        }
        TABS if event==CBN_SELCHANGE=>{
            let p=self.ws.as_ref().and_then(|w|w.profile.open_tabs.get(selected(TABS))).cloned();
            if let Some(p)=p{ self.open(Some(&p))?; }
        }
        SEARCH if event==EN_CHANGE=>self.filter()?,
        SAVE=>self.save()?,
        TOGGLE=>{
            preview::toggle(self.h,&mut self.cache,&self.settings)?;
            set(child(self.h,TOGGLE),if child(self.h,PREVIEW).is_null(){"Preview"}else{"Edit"});
        }
        RELOAD=>{self.save()?;self.refresh()?;}
        STUDIO=>self.studio()?,
        DIAG=>self.diagnostics()?,
        DAILY=>{
            self.save()?;
            let ws=self.ws.as_mut().ok_or("Select a vault in Studio first")?;
            let mut date=SYSTEMTIME::default();
            GetLocalTime(&mut date);
            let path=format!("{:04}-{:02}-{:02}.md",date.wYear,date.wMonth,date.wDay);
            if !ws.paths.iter().any(|p|&**p==path){
                notes::create_note(&ws.root,&path,"").map_err(|e|e.to_string())?;
                ws.paths.push(path.clone().into());
                ws.paths.sort();
                self.filter()?;
            }
            self.open(Some(&path))?;
        }
        OUTLINE=>{
            let body=read(child(self.h,EDITOR))?;
            let headings=body.lines().filter(|line|line.starts_with('#')||line.starts_with("- [")||line.contains("[["))
                .take(100).collect::<Vec<_>>().join("\n");
            MessageBoxW(self.h,wide(&headings).as_ptr(),w!("Headings · Tasks · Links"),MB_OK);
        }
        MODE|TIMEOUT|MIB|COUNT if event!=CBN_SELCHANGE=>{}
        MODE|TIMEOUT|GPU|UNLOAD|ANIMATION|EFFECTS|MIB|COUNT|LAZY|STATS=>{
            self.save()?;
            self.cache.clear();
            self.settings.suspend_tabs=SendMessageW(child(self.h,LAZY),BM_GETCHECK,0,0)!=0;
            self.settings.metrics=SendMessageW(child(self.h,STATS),BM_GETCHECK,0,0)!=0;
            EnableWindow(child(self.h,DIAG),self.settings.metrics as i32);
            self.settings.cache_mib=CACHE_LIMITS[selected(MIB).min(4)];
            self.settings.max_notes=NOTE_LIMITS[selected(COUNT).min(4)];
            self.settings.mode=[Mode::Standard,Mode::Light,Mode::Ultra][selected(MODE).min(2)];
            self.settings.seconds=[5,15,30,60,120][selected(TIMEOUT).min(4)];
            self.settings.hardware=SendMessageW(child(self.h,GPU),BM_GETCHECK,0,0)!=0;
            self.settings.animations=SendMessageW(child(self.h,ANIMATION),BM_GETCHECK,0,0)!=0;
            self.settings.effects=SendMessageW(child(self.h,EFFECTS),BM_GETCHECK,0,0)!=0;
            self.settings.auto_unload=SendMessageW(child(self.h,UNLOAD),BM_GETCHECK,0,0)!=0;
            write_json_atomic(&self.dir.join("native-performance.json"),&self.settings).map_err(|e|e.to_string())?;
            set(child(self.h,15),"Native starts without WebView2. Use Studio for the full interface.");
        }
        _=>{}
    }
    Ok(())
 }
}

use windows_sys::Win32::System::SystemInformation::GetLocalTime;

unsafe fn panel(h:HWND,opt:&Options)->Result<(),String>{
 let list=control(h,FILES,w!("LISTBOX"),"",LBS_NODATA|LBS_OWNERDRAWFIXED|LBS_NOTIFY|WS_VSCROLL as i32|WS_BORDER as i32);
 SendMessageW(list,LB_SETITEMHEIGHT,0,25);
 let search=control(h,SEARCH,w!("EDIT"),"",WS_BORDER as i32|ES_AUTOHSCROLL);
 SendMessageW(search,EM_SETCUEBANNER,1,w!("Filter notes…") as isize);
 if LoadLibraryW(w!("Msftedit.dll")).is_null(){return Err("RichEdit unavailable.".into())}
 let edit=control(h,EDITOR,w!("RICHEDIT50W"),"",ES_MULTILINE|ES_AUTOVSCROLL|ES_WANTRETURN|WS_VSCROLL as i32);
 if edit.is_null(){return Err("Editor initialization failed.".into())}
 SendMessageW(edit,EM_SETTEXTMODE,1,0);
 SendMessageW(edit,EM_SETLIMITTEXT,16*1024*1024,0);
 SendMessageW(edit,EM_SETUNDOLIMIT,if opt.mode==Mode::Ultra{20}else{100},0);
 SendMessageW(edit,EM_SETMARGINS,3,0x00140014);
 for (id,label) in [(SAVE,"Save"),(STUDIO,"Studio ↗"),(DAILY,"Today"),(OUTLINE,"Outline"),(DIAG,"Memory"),(RELOAD,"Reload"),(TOGGLE,"Preview")]{
    control(h,id,w!("BUTTON"),label,0);
 }
 let combo=|id|control(h,id,w!("COMBOBOX"),"",CBS_DROPDOWNLIST|WS_VSCROLL as i32);
 combo(TABS);
 let mode=combo(MODE);
 for (id,values,active,unit) in [(MIB,CACHE_LIMITS,opt.cache_mib,"MiB"),(COUNT,NOTE_LIMITS,opt.max_notes,"notes")]{
    let select=combo(id);
    for (index,value) in values.iter().enumerate(){
        let title=wide(&format!("{value} {unit}"));
        SendMessageW(select,CB_ADDSTRING,0,title.as_ptr() as isize);
        if *value==active{SendMessageW(select,CB_SETCURSEL,index,0);}
    }
 }
 for label in ["Standard","Light","Ultra Light"]{
    SendMessageW(mode,CB_ADDSTRING,0,wide(label).as_ptr() as isize);
 }
 SendMessageW(mode,CB_SETCURSEL,opt.mode as usize,0);
 let delay=combo(TIMEOUT);
 for s in [5,15,30,60,120]{
    let row=SendMessageW(delay,CB_ADDSTRING,0,wide(&format!("{s} sec")).as_ptr() as isize);
    if opt.seconds==s {SendMessageW(delay,CB_SETCURSEL,row as usize,0);}
 }
 for (id,label,checked) in [(UNLOAD,"Grace period",opt.auto_unload),(GPU,"GPU enabled",opt.hardware),(ANIMATION,"Animations",opt.animations),(EFFECTS,"Effects",opt.effects),(LAZY,"Lazy Studio tabs",opt.suspend_tabs),(STATS,"Diagnostics",opt.metrics)]{
    let c=control(h,id,w!("BUTTON"),label,BS_AUTOCHECKBOX);
    SendMessageW(c,BM_SETCHECK,checked as usize,0);
 }
 EnableWindow(child(h,DIAG),opt.metrics as i32);
 control(h,15,w!("STATIC"),"",0);
 layout(h);
 Ok(())
}

pub fn run(){
    let start=Instant::now();
    let mut args=std::env::args_os().skip(1);
    let isolated=args.next().is_some_and(|s|s=="--test-config");
    let dir=if isolated{
        let Some(dir)=args.next() else{return};
        PathBuf::from(dir)
    }else{
        let Some(dir)=std::env::var_os("APPDATA") else{return};
        PathBuf::from(dir).join("app.nosidian.studio")
    };
    let settings=match std::fs::read(dir.join("native-performance.json")){
        Ok(data)=>match serde_json::from_slice::<Options>(&data){
            Ok(opt)=>opt,Err(_)=>{unsafe{MessageBoxW(null_mut(),w!("Invalid native-performance.json"),w!("NoSidian"),MB_ICONERROR);}return}
        },
        Err(_)=>Options::default()
    };
    // Opening the native executable is an explicit request for the native UI.
    // Older releases used the saved Studio preference to start a browser here.
    let manager=WebViewLifecycleManager::default();
    unsafe {
        let class=WNDCLASSW{lpfnWndProc:Some(procedure),lpszClassName:w!("NoSidianNative"),
            hCursor:LoadCursorW(null_mut(),IDC_ARROW),hbrBackground:GetSysColorBrush(COLOR_BTNFACE),..Default::default()};
        if !isolated {
            let existing=FindWindowW(class.lpszClassName,null_mut());
            if !existing.is_null() {
                if IsIconic(existing)!=0 { ShowWindow(existing,SW_RESTORE); }
                SetForegroundWindow(existing);
                return
            }
        }
        if RegisterClassW(&class)==0{return}
        let h=CreateWindowExW(0,class.lpszClassName,w!("NoSidian · Native"),WS_OVERLAPPEDWINDOW,
            CW_USEDEFAULT,CW_USEDEFAULT,1140,760,null_mut(),null_mut(),null_mut(),null_mut());
        if h.is_null(){return}
        let mut app=App{h,dir,settings,manager,ready:0,ws:None,isolated,cache:Default::default()};
        let report=|e:String|{MessageBoxW(h,wide(&e).as_ptr(),w!("NoSidian"),MB_ICONERROR);};
        if let Err(e)=panel(h,&app.settings){report(e);return}
        if let Err(e)=app.refresh(){report(e)}
        ShowWindow(h,SW_SHOWNORMAL);
        UpdateWindow(h);
        app.ready=start.elapsed().as_millis();
        if isolated{
            let result=memory::sample(std::process::id()).unwrap_or_default();
            let info=serde_json::json!({"startupMs":app.ready,"workingSet":result.working,
                "privateBytes":result.private,"webProcesses":result.web,"notes":app.ws.as_ref().map(|w|w.paths.len())});
            let _=write_json_atomic(&app.dir.join("ready.json"),&info);
        }
        let mut msg=MSG::default();
        while GetMessageW(&mut msg,null_mut(),0,0)>0 {
            let result=match msg.message {
                ACTION if msg.hwnd==h=>app.action(msg.wParam&65535,(msg.wParam>>16) as u32),
                WM_TIMER if msg.hwnd==h=>app.poll(),
                WM_KEYDOWN if GetKeyState(VK_CONTROL as i32)<0=>{
                    match msg.wParam as u16 {
                        VK_S=>app.save(),
                        VK_P=>app.action(TOGGLE,0),
                        VK_F=>{SetFocus(child(h,SEARCH));Ok(())}
                        VK_RETURN=>app.studio(),
                        VK_A=>{SendMessageW(msg.hwnd,EM_SETSEL,0,-1);Ok(())}
                        _=>{TranslateMessage(&msg);DispatchMessageW(&msg);Ok(())}
                    }
                }
                _=>{TranslateMessage(&msg);DispatchMessageW(&msg);Ok(())}
            };
            if let Err(e)=result{report(e)}
        }
    }
}

#[cfg(test)]
mod gui_tests {
    use super::*;
    #[test]
    fn rich_edit_farsi_and_large_doc(){
        unsafe {
            let host=CreateWindowExW(0,w!("STATIC"),w!("NoSidian test"),WS_OVERLAPPEDWINDOW,0,0,1024,700,null_mut(),null_mut(),null_mut(),null_mut());
            assert!(!host.is_null());
            panel(host,&Options::default()).unwrap();
            let edit=child(host,EDITOR);
            let text="# برنامه\r\n- [ ] سلام\r\nتست [[یادداشت]] 🪴";
            set(edit,text);
            let normalized=|h| read(h).unwrap().replace("\r\n","\n").replace('\r',"\n");
            assert_eq!(normalized(edit),text.replace("\r\n","\n"));
            let mut cache=preview::Cache::default();
            preview::toggle(host,&mut cache,&Options::default()).unwrap();
            let rendered=normalized(child(host,PREVIEW));
            assert!(rendered.contains("برنامه")&&!rendered.contains("# برنامه"),"{rendered}");
            preview::toggle(host,&mut cache,&Options::default()).unwrap();
            assert_eq!(normalized(edit),text.replace("\r\n","\n"));
            let long="سلام 🪴 abc\n".repeat(25000);
            set(edit,&long);
            assert_eq!(normalized(edit),long);
            DestroyWindow(host);
        }
    }
}
