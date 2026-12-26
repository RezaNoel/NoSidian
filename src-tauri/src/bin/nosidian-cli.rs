//! `nosidian-cli`: use the running app from a terminal or a script.
//!
//!     nosidian-cli daily:append content="- [ ] Buy milk"
//!     nosidian-cli vault=Notes search query="meeting" format=json
//!
//! The app does the work (see `src/state/cli.ts`); this program carries the
//! words there and prints the answer. Without words it reads one command per
//! line, with history and completion.

#[cfg(any(target_os = "android", target_os = "ios"))]
fn main() {}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn main() -> std::process::ExitCode {
    terminal::run()
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
mod terminal {
    use std::collections::BTreeMap;
    use std::io::{IsTerminal, Read, Write};
    use std::net::TcpStream;
    use std::path::PathBuf;
    use std::process::{Command, ExitCode, Stdio};
    use std::time::{Duration, Instant};

    use rustyline::completion::{Completer, Pair};
    use rustyline::error::ReadlineError;
    use rustyline::highlight::Highlighter;
    use rustyline::hint::Hinter;
    use rustyline::history::DefaultHistory;
    use rustyline::validate::Validator;
    use rustyline::{Context, Editor, Helper};
    use serde_json::{json, Value};

    const APP: &str = "app.nosidian.studio";
    const OFF: &str = "The command line is off. Turn it on in NoSidian: Settings > Advanced > Command line.";

    fn config_dir() -> Option<PathBuf> {
        let env = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
        let base = if cfg!(windows) {
            env("APPDATA")
        } else if cfg!(target_os = "macos") {
            env("HOME").map(|h| h.join("Library/Application Support"))
        } else {
            env("XDG_CONFIG_HOME").or_else(|| env("HOME").map(|h| h.join(".config")))
        };
        base.map(|b| b.join(APP))
    }

    /// Where the app listens and the key to it.
    fn door() -> Option<(u16, String)> {
        let v: Value = serde_json::from_str(&std::fs::read_to_string(config_dir()?.join("cli.json")).ok()?).ok()?;
        Some((u16::try_from(v["port"].as_u64()?).ok()?, v["token"].as_str()?.to_string()))
    }

    fn connect() -> Option<(TcpStream, u16, String)> {
        let (port, token) = door()?;
        let s = TcpStream::connect_timeout(&([127, 0, 0, 1], port).into(), Duration::from_secs(2)).ok()?;
        Some((s, port, token))
    }

    /// Start the app that this program came with, or the installed one.
    fn start_app() -> bool {
        let name = if cfg!(windows) { "nosidian.exe" } else { "nosidian" };
        let beside = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join(name))).filter(|p| p.is_file());
        let run = |c: &mut Command| c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().is_ok();
        beside.is_some_and(|p| run(&mut Command::new(p))) || run(&mut Command::new(name))
    }

    /// Send one request; the app is started first when it does not run.
    fn ask(body: &Value) -> Result<(String, u8), String> {
        if door().is_none() {
            return Err(OFF.into());
        }
        let (mut s, port, token) = match connect() {
            Some(x) => x,
            None => {
                if !start_app() {
                    return Err("NoSidian is not running and could not be started.".into());
                }
                eprintln!("Starting NoSidian...");
                let since = Instant::now();
                loop {
                    std::thread::sleep(Duration::from_millis(400));
                    if let Some(x) = connect() {
                        break x;
                    }
                    if since.elapsed() > Duration::from_secs(40) {
                        return Err("NoSidian did not answer. Open it and try again.".into());
                    }
                }
            }
        };
        let body = body.to_string();
        let lost = |e: std::io::Error| format!("The connection to NoSidian was lost: {e}");
        s.set_read_timeout(Some(Duration::from_secs(70))).map_err(lost)?;
        write!(s, "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).map_err(lost)?;
        let mut answer = Vec::new();
        s.read_to_end(&mut answer).map_err(lost)?;
        let answer = String::from_utf8_lossy(&answer);
        let (head, body) = answer.split_once("\r\n\r\n").ok_or("NoSidian gave no answer.")?;
        if head.starts_with("HTTP/1.1 504") {
            return Err("NoSidian is busy and did not answer in time.".into());
        }
        let v: Value = serde_json::from_str(body).map_err(|_| "NoSidian gave an answer that could not be read.".to_string())?;
        let out = v["out"].as_str().ok_or("NoSidian gave an answer that could not be read.")?;
        Ok((out.to_string(), u8::try_from(v["code"].as_u64().unwrap_or(1)).unwrap_or(1)))
    }

    fn copy(text: &str) -> bool {
        let tools: &[&[&str]] = if cfg!(windows) {
            &[&["powershell", "-NoProfile", "-Command", "[Console]::InputEncoding = [Text.Encoding]::UTF8; Set-Clipboard ([Console]::In.ReadToEnd())"]]
        } else if cfg!(target_os = "macos") {
            &[&["pbcopy"]]
        } else {
            &[&["wl-copy"], &["xclip", "-selection", "clipboard"], &["xsel", "-ib"]]
        };
        tools.iter().any(|t| {
            let Ok(mut c) = Command::new(t[0]).args(&t[1..]).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() else { return false };
            let sent = c.stdin.take().is_some_and(|mut i| i.write_all(text.as_bytes()).is_ok());
            sent && c.wait().is_ok_and(|s| s.success())
        })
    }

    /// Print an answer; what goes wrong goes to the error stream.
    fn show(answer: Result<(String, u8), String>, to_clipboard: bool) -> u8 {
        let (text, code) = match answer {
            Ok(x) => x,
            Err(e) => (e, 3),
        };
        if code != 0 {
            eprintln!("{text}");
        } else if !text.is_empty() {
            let mut out = std::io::stdout().lock();
            // A reader that closed early (`| head`) is no error.
            let _ = out.write_all(text.as_bytes());
            if !text.ends_with('\n') {
                let _ = out.write_all(b"\n");
            }
            let _ = out.flush();
        }
        if code == 0 && to_clipboard && !copy(&text) {
            eprintln!("The answer could not be copied: no clipboard program was found.");
        }
        code
    }

    struct Names(BTreeMap<String, Vec<String>>);

    impl Helper for Names {}
    impl Highlighter for Names {}
    impl Validator for Names {}
    impl Hinter for Names {
        type Hint = String;
    }

    impl Completer for Names {
        type Candidate = Pair;
        fn complete(&self, line: &str, pos: usize, _: &Context<'_>) -> rustyline::Result<(usize, Vec<Pair>)> {
            Ok(complete(&self.0, &line[..pos]))
        }
    }

    /// What can stand at the end of `line`: a command, or something it takes.
    fn complete(names: &BTreeMap<String, Vec<String>>, line: &str) -> (usize, Vec<Pair>) {
        let at = line.rfind(' ').map_or(0, |i| i + 1);
        let word = &line[at..];
        let cmd = line[..at].split_whitespace().find(|w| !w.starts_with("vault="));
        let all: Vec<&String> = match cmd {
            None | Some("help") => names.keys().collect(),
            Some(c) => names.get(c).map(|v| v.iter().collect()).unwrap_or_default(),
        };
        let pairs = all.into_iter().filter(|x| x.starts_with(word)).map(|x| Pair { display: x.clone(), replacement: if x.ends_with('=') { x.clone() } else { format!("{x} ") } }).collect();
        (at, pairs)
    }

    fn talk() -> u8 {
        let names = match ask(&json!({ "names": true })) {
            Ok((text, _)) => serde_json::from_str(&text).unwrap_or_default(),
            Err(e) => return show(Err(e), false),
        };
        let past = config_dir().map(|d| d.join("cli-history.txt"));
        let Ok(mut ed) = Editor::<Names, DefaultHistory>::new() else { return 3 };
        ed.set_helper(Some(Names(names)));
        if let Some(p) = &past {
            let _ = ed.load_history(p);
        }
        println!("NoSidian. Type help for the commands, exit to leave.");
        loop {
            match ed.readline("> ") {
                Ok(line) => {
                    let line = line.trim();
                    if line.is_empty() {
                        continue;
                    }
                    if matches!(line, "exit" | "quit") {
                        break;
                    }
                    let _ = ed.add_history_entry(line);
                    let (line, copied) = line.strip_suffix("--copy").map_or((line, false), |l| (l.trim_end(), true));
                    show(ask(&json!({ "line": line })), copied);
                }
                Err(ReadlineError::Interrupted | ReadlineError::Eof) => break,
                Err(e) => return show(Err(e.to_string()), false),
            }
        }
        if let Some(p) = &past {
            let _ = ed.save_history(p);
        }
        0
    }

    pub fn run() -> ExitCode {
        let mut args: Vec<String> = std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()).collect();
        let copied = args.iter().any(|a| a == "--copy");
        args.retain(|a| a != "--copy");
        if args.is_empty() && std::io::stdin().is_terminal() {
            return ExitCode::from(talk());
        }
        let cwd = std::env::current_dir().ok().map(|d| d.to_string_lossy().into_owned());
        ExitCode::from(show(ask(&json!({ "args": args, "cwd": cwd })), copied))
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn completes_commands_and_what_they_take() {
            let names = BTreeMap::from([("append".to_string(), vec!["content=".to_string(), "inline".to_string()]), ("aliases".to_string(), vec![])]);
            let words = |line: &str| complete(&names, line).1.into_iter().map(|p| p.replacement).collect::<Vec<_>>();
            assert_eq!(words("ap"), ["append "]);
            assert_eq!(words("vault=Notes a"), ["aliases ", "append "]);
            assert_eq!(words("append c"), ["content="]);
            assert_eq!(words("append content=x i"), ["inline "]);
            assert_eq!(words("nope x"), Vec::<String>::new());
            assert_eq!(complete(&names, "help al").0, 5);
        }
    }
}
