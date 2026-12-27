//! Query the controller's own environment on its STA. No global PID search,
//! remote debugging port, scripted capability or persistent polling.
use webview2_com::Microsoft::Web::WebView2::Win32::*;
use windows_core::Interface;

/// Apply WebView2's own low-memory policy to each Studio controller. Older
/// runtimes may not expose this interface. Opening a note must still work.
pub fn use_low_memory_target(window: &tauri::WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe {
        if let Ok(core) = webview.controller().CoreWebView2() {
            if let Ok(controller) = core.cast::<ICoreWebView2_19>() {
                let _ = controller.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
            }
        }
    });
}
use windows_sys::Win32::{
    Foundation::CloseHandle,
    System::{
        ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS_EX},
        Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_VM_READ},
    },
};

fn working_set(pid: u32) -> Option<u64> {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut memory = PROCESS_MEMORY_COUNTERS_EX::default();
        let ok = K32GetProcessMemoryInfo(
            process,
            (&mut memory as *mut PROCESS_MEMORY_COUNTERS_EX).cast(),
            std::mem::size_of_val(&memory) as u32,
        );
        CloseHandle(process);
        (ok != 0).then_some(memory.WorkingSetSize as u64)
    }
}

fn snapshot(env: ICoreWebView2Environment) -> windows_core::Result<String> {
    let mut groups = std::collections::BTreeMap::new();
    let mut unreadable = 0;
    let mut add = |role, pid| {
        let entry = groups.entry(role).or_insert((0, 0u64));
        entry.0 += 1;
        if let Some(bytes) = working_set(pid) {
            entry.1 += bytes;
        } else {
            unreadable += 1;
        }
    };
    add("Studio", std::process::id());
    unsafe {
        let list = env.cast::<ICoreWebView2Environment8>()?.GetProcessInfos()?;
        let mut count = 0;
        list.Count(&mut count)?;
        for i in 0..count {
            let p = list.GetValueAtIndex(i)?;
            let mut kind = COREWEBVIEW2_PROCESS_KIND_BROWSER;
            let mut pid = 0;
            p.Kind(&mut kind)?;
            p.ProcessId(&mut pid)?;
            let role = match kind {
                COREWEBVIEW2_PROCESS_KIND_BROWSER => "Browser",
                COREWEBVIEW2_PROCESS_KIND_RENDERER => "Renderer",
                COREWEBVIEW2_PROCESS_KIND_GPU => "GPU",
                COREWEBVIEW2_PROCESS_KIND_UTILITY => "Utility",
                _ => "Other",
            };
            add(role, pid as u32);
        }
    }
    let mut msg = String::from("Studio and WebView2 · working set\n");
    let mut total = 0;
    for (name, (count, bytes)) in groups {
        total += bytes;
        msg.push_str(&format!("\n{name} ({count})   {:.2} MiB", bytes as f64 / 1048576.));
    }
    msg.push_str(&format!("\nSum   {:.2} MiB\nUnreadable processes   {unreadable}", total as f64 / 1048576.));
    Ok(msg)
}

pub async fn report(window: tauri::WebviewWindow) -> Result<String, String> {
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    window.with_webview(move |webview| {
        let _ = tx.try_send(snapshot(webview.environment()).map_err(|e| e.to_string()));
    }).map_err(|e| e.to_string())?;
    rx.recv().await.ok_or_else(|| "Window closed".to_string())?
}
