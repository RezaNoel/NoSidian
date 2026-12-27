use std::{collections::BTreeSet,mem::size_of};
use windows_sys::Win32::{Foundation::*,System::{Diagnostics::ToolHelp::*,ProcessStatus::*,Threading::*}};

#[derive(Default)]
pub struct Sample {
    pub working:u64,
    pub private:u64,
    pub native:u64,
    pub studio:u64,
    pub web:usize,
    pub descendants:Vec<u32>,
    pub inaccessible:usize,
}

pub fn sample(root:u32)->Result<Sample,String>{
    unsafe {
        let snap=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
        if snap==INVALID_HANDLE_VALUE { return Err(std::io::Error::last_os_error().to_string()); }
        let mut row=PROCESSENTRY32W::default();
        row.dwSize=size_of::<PROCESSENTRY32W>() as u32;
        let mut edges=vec![];
        let mut ok=Process32FirstW(snap,&mut row);
        while ok!=0 {
            let end=row.szExeFile.iter().position(|&c|c==0).unwrap_or(row.szExeFile.len());
            let name=String::from_utf16_lossy(&row.szExeFile[..end]);
            edges.push((row.th32ParentProcessID,row.th32ProcessID,name));
            ok=Process32NextW(snap,&mut row);
        }
        CloseHandle(snap);
        let mut owned=BTreeSet::from([root]);
        loop {
            let n=owned.len();
            for (parent,pid,_) in &edges {
                if owned.contains(parent) { owned.insert(*pid); }
            }
            if owned.len()==n {break}
        }
        let mut out=Sample::default();
        for (_,pid,name) in edges {
            if !owned.contains(&pid){continue}
            if pid!=root {out.descendants.push(pid);}
            if name.eq_ignore_ascii_case("msedgewebview2.exe"){out.web+=1;}
            let handle=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION|PROCESS_VM_READ,0,pid);
            if handle.is_null(){out.inaccessible+=1;continue}
            let mut info=PROCESS_MEMORY_COUNTERS_EX::default();
            let size=size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
            if K32GetProcessMemoryInfo(handle,(&mut info as *mut PROCESS_MEMORY_COUNTERS_EX).cast(),size)!=0{
                let ws=info.WorkingSetSize as u64;
                out.working+=ws;
                out.private+=info.PrivateUsage as u64;
                if pid==root {out.native=ws}
                else if name.eq_ignore_ascii_case("nosidian.exe"){out.studio+=ws;}
            }else{out.inaccessible+=1;}
            CloseHandle(handle);
        }
        Ok(out)
    }
}
