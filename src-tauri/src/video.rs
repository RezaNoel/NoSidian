//! Serve only the two static YouTube bridge files from an origin separate
//! from the privileged webview. No vault paths, IPC, proxy or media here.
use std::{io::{Read, Write}, net::TcpListener, sync::Mutex, time::Duration};

#[tauri::command]
pub fn video_origin() -> Result<String, String> {
    static ORIGIN: Mutex<Option<String>> = Mutex::new(None);
    let mut origin = ORIGIN.lock().map_err(|_| "lock")?;
    if let Some(url) = origin.as_ref() { return Ok(url.clone()); }
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    let addr = listener.local_addr().map_err(|e| e.to_string())?;
    let url = format!("http://{addr}");
    std::thread::spawn(move || {
        for mut stream in listener.incoming().flatten() {
            let limit = Some(Duration::from_secs(2));
            let _ = stream.set_read_timeout(limit);
            let _ = stream.set_write_timeout(limit);
            let mut buf = [0; 8192];
            let mut n = 0;
            while n < buf.len() {
                match stream.read(&mut buf[n..]) {
                    Ok(0) | Err(_) => break,
                    Ok(size) => n += size,
                }
                if buf[..n].windows(4).any(|v| v == b"\r\n\r\n") { break; }
            }
            let Ok(req) = std::str::from_utf8(&buf[..n]) else {continue};
            if !req.lines().any(|l| l.eq_ignore_ascii_case(&format!("Host: {addr}"))) || !req.starts_with("GET ") {continue}
            let (mime, body) = match req.split_whitespace().nth(1).unwrap_or("").split('?').next() {
                Some("/study-player.html") => ("text/html", include_str!("../../public/study-player.html")),
                Some("/study-player.js") => ("application/javascript", include_str!("../../public/study-player.js")),
                _ => continue,
            };
            let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: {mime}; charset=utf-8\r\nContent-Length: {}\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; script-src 'self' https://www.youtube.com; style-src 'unsafe-inline'; frame-src https://www.youtube.com; frame-ancestors http://tauri.localhost https://tauri.localhost tauri://localhost\r\nConnection: close\r\n\r\n{body}", body.len());
        }
    });
    *origin = Some(url.clone());
    Ok(url)
}
