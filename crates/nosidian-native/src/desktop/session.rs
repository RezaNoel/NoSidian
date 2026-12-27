use std::{path::{Path,PathBuf}, process::{Child,Command}};
use nosidian_core::{ConfigStore, VaultWorkspaceProfile, VAULT_DATA_DIR, notes, editing::Document, fsutil::write_json_atomic};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Default,Debug)]
pub enum Mode { Standard, #[default] Light, Ultra }
#[derive(Serialize, Deserialize)]
#[serde(default)]
pub struct Options {
    pub mode: Mode,
    pub auto_unload: bool,
    pub seconds: u32,
    pub hardware: bool,
    pub animations: bool,
    pub effects: bool,
    pub cache_mib: usize,
    pub max_notes: usize,
    pub suspend_tabs: bool,
    pub metrics: bool,
}
impl Default for Options {
 fn default()->Self {Self{mode:Mode::Light,auto_unload:true,seconds:30,hardware:true,animations:false,effects:false,cache_mib:4,max_notes:2,suspend_tabs:true,metrics:true}}
}
impl Options {
 pub fn timeout(&self)->u32 {
    match self.mode {
        Mode::Standard => 0,
        Mode::Ultra => 0,
        Mode::Light if self.auto_unload => self.seconds.min(3600)*1000,
        Mode::Light => 0,
    }
 }
}

#[derive(Default)]
pub struct WebViewLifecycleManager {
    pub child: Option<Child>,
    pub before: u64,
    pub after: u64,
}

impl WebViewLifecycleManager {
    pub fn launch(&mut self, options:&Options)->Result<(),String>{
        if self.child.is_some(){ return Ok(()); }
        let exe=std::env::current_exe().map_err(|e|e.to_string())?.with_file_name("nosidian.exe");
        self.start(exe,options)
    }
    fn start(&mut self,exe:PathBuf,options:&Options)->Result<(),String>{
        let mut cmd=Command::new(exe);
        cmd.env_remove("NOSIDIAN_NATIVE_IDLE_MS").env_remove("NOSIDIAN_SOFTWARE_RENDERING")
            .env_remove("NOSIDIAN_NO_MOTION").env_remove("NOSIDIAN_NO_EFFECTS");
        // Studio is always a managed child when opened from the native shell.
        cmd.env("NOSIDIAN_NATIVE_IDLE_MS",options.timeout().to_string());
        if options.mode!=Mode::Standard {
            cmd.env("NOSIDIAN_LAZY_TABS",if options.suspend_tabs||options.mode==Mode::Ultra{"1"}else{"0"});
            cmd.env("NOSIDIAN_SHOW_MEMORY",if options.metrics{"1"}else{"0"});
            if !options.animations||options.mode==Mode::Ultra {cmd.env("NOSIDIAN_NO_MOTION","1");}
            if !options.effects||options.mode==Mode::Ultra {cmd.env("NOSIDIAN_NO_EFFECTS","1");}
        }
        if !options.hardware {cmd.env("NOSIDIAN_SOFTWARE_RENDERING","1");}
        let child=cmd.spawn().map_err(|e|format!("Cannot open adjacent nosidian.exe: {e}"))?;
        self.child=Some(child);
        Ok(())
    }
    pub fn finished(&mut self)->Result<bool,String>{
        let Some(child)=self.child.as_mut() else {return Ok(false)};
        if child.try_wait().map_err(|e|e.to_string())?.is_none(){return Ok(false)}
        self.child=None;
        Ok(true)
    }
}

pub struct Workspace {
    pub root:PathBuf,
    pub profile:VaultWorkspaceProfile,
    pub paths:Vec<std::rc::Rc<str>>,
    pub active:Option<Document>,
    navigation_changed:bool,
}

impl Workspace {
 pub fn load(root:PathBuf)->Result<Self,String>{
    // A preview client must never trigger the tolerant loader's recovery rename.
    let file=root.join(VAULT_DATA_DIR).join(nosidian_core::profile::PROFILE_FILE);
    let mut profile:VaultWorkspaceProfile=match std::fs::read(file){
        Ok(data)=>serde_json::from_slice(&data).map_err(|e|e.to_string())?,
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>VaultWorkspaceProfile::default(),
        Err(e)=>return Err(e.to_string()),
    };
    profile.normalize();
    let paths=notes::scan(&root).map_err(|e|e.to_string())?.notes.into_iter()
        .filter(|n|n.kind==notes::EntryKind::Markdown).map(|n|n.path.into()).collect();
    Ok(Self{root,profile,paths,active:None,navigation_changed:false})
 }
 pub fn select(&mut self,path:&str)->Result<(),String>{
    let doc=Document::open(&self.root,path)?;
    self.navigation_changed|=self.profile.active_tab.as_deref()!=Some(path);
    if !self.profile.open_tabs.iter().any(|p|p==path){
        if self.profile.open_tabs.len()==nosidian_core::profile::MAX_TABS {
            return Err("Tab limit reached. Close a tab in Studio before opening another note.".into())
        }
        self.profile.open_tabs.push(path.into());
    }
    self.profile.active_tab=Some(path.into());
    self.active=Some(doc);
    Ok(())
 }
 pub fn handoff(&self,dir:&Path)->Result<(),String>{
    if !self.navigation_changed{return Ok(())}
    if ConfigStore::new(dir).active_vault().map_err(|e|e.to_string())?.as_ref()!=Some(&self.root){
        return Err("Active vault changed. Reopen Native before entering Studio.".into());
    }
    // Merge only navigation fields. Retain unknown properties from newer clients.
    let file=self.root.join(VAULT_DATA_DIR).join(nosidian_core::profile::PROFILE_FILE);
    let mut state=if file.exists(){
        serde_json::from_slice::<serde_json::Value>(&std::fs::read(&file).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?
    }else{serde_json::json!({})};
    let map=state.as_object_mut().ok_or("Invalid workspace")?;
    map.insert("openTabs".into(),serde_json::json!(self.profile.open_tabs));
    map.insert("activeTab".into(),serde_json::json!(self.profile.active_tab));
    write_json_atomic(&file,&state).map_err(|e|e.to_string())
 }
}

#[cfg(test)]
mod tests{
 use super::*;
 use std::time::Instant;
 #[test]
 fn profile_handoff_keeps_unknown_fields_and_rejects_vault_change(){
    let tmp=tempfile::tempdir().unwrap();
    let root=tmp.path().join("tests");
    let store=ConfigStore::new(tmp.path());
    std::fs::create_dir_all(root.join(VAULT_DATA_DIR)).unwrap();
    let file=root.join(VAULT_DATA_DIR).join(nosidian_core::profile::PROFILE_FILE);
    write_json_atomic(&file,&serde_json::json!({"openTabs":["a.md"],"activeTab":"a.md","newer":{"x":42}})).unwrap();
    for p in ["a.md","b.md"] {notes::create_note(&root,p,"markdown").unwrap();}
    let mut ws=Workspace::load(root.clone()).unwrap();
    ws.select("b.md").unwrap();
    assert!(ws.handoff(tmp.path()).is_err());
    let mut cfg=store.load().unwrap();
    cfg.active_vault=Some(root.clone());
    store.save(&cfg).unwrap();
    ws.handoff(tmp.path()).unwrap();
    let state:serde_json::Value=serde_json::from_slice(&std::fs::read(file).unwrap()).unwrap();
    assert_eq!(state["newer"]["x"],42);
    assert_eq!(state["activeTab"],"b.md");
    assert_eq!(state["openTabs"],serde_json::json!(["a.md","b.md"]));
 }

 #[test]
 #[ignore="requires the isolated Tauri benchmark build"]
 fn repeated_studio(){
    use super::super::memory;
    use std::{thread::sleep,time::Duration};
    let mut manager=WebViewLifecycleManager::default();
    let bench=PathBuf::from(std::env::var_os("NOSIDIAN_BENCH_EXE").unwrap());
    for mode in [Mode::Light,Mode::Ultra,Mode::Light]{
        let opt=Options{mode,..Default::default()};
        let start=Instant::now();
        manager.start(bench.clone(),&opt).unwrap();
        let pid=manager.child.as_ref().unwrap().id();
        manager.launch(&opt).unwrap();
        assert_eq!(manager.child.as_ref().unwrap().id(),pid);
        sleep(Duration::from_secs(5));
        let active=memory::sample(std::process::id()).unwrap();
        assert!(active.web>0);
        while !manager.finished().unwrap(){
            assert!(start.elapsed()<Duration::from_secs(35));
            sleep(Duration::from_millis(250));
        }
        sleep(Duration::from_secs(2));
        let idle=memory::sample(std::process::id()).unwrap();
        println!("{mode:?} active {} private {} web {} idle {} remaining {:?}",active.working,active.private,active.web,idle.working,idle.descendants);
        assert_eq!(idle.web,0);
    }
 }
 #[test]
 fn idle_policy(){
    let mut opt=Options::default();
    assert_eq!(opt.timeout(),30000);
    opt.mode=Mode::Ultra;
    assert_eq!(opt.timeout(),0);
 }
 #[test]
 fn lazy_explorer(){
    for count in [0,100,700,5000] {
        let dir=tempfile::tempdir().unwrap();
        for i in 0..count {std::fs::write(dir.path().join(format!("{i}.md")),"# فارسی").unwrap();}
        let start=Instant::now();
        let mut ws=Workspace::load(dir.path().into()).unwrap();
        println!("{count} files: {:?}", start.elapsed());
        assert_eq!(ws.paths.len(),count);
        assert!(ws.active.is_none());
        for path in ws.paths.clone().iter().take(20) { ws.select(path).unwrap(); }
        assert_eq!(ws.profile.open_tabs.len(),count.min(20));
    }
 }
}
