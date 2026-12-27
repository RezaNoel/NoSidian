//! In-memory vault index: titles, headings, tags, wikilinks and text of every
//! Markdown note. Built once per vault and updated per file on every change,
//! it answers full-text search (with `#tag`, `tag:`, `title:`, `path:`,
//! quoted phrases and `-exclusions`), tag counts, backlinks, outgoing links,
//! unlinked mentions and per-note explorer metadata.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::CoreResult;
use crate::notes::{self, EntryKind, NoteMeta};

const SNIPPET_CHARS: usize = 160;
const MAX_LINE_MATCHES: usize = 3;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Heading {
    pub level: u8,
    pub text: String,
    /// 0-based line in the file.
    pub line: usize,
}

#[derive(Debug, Clone)]
struct Entry {
    meta: NoteMeta,
    title: String,
    title_lower: String,
    path_lower: String,
    /// Keep a single source buffer. Snippets borrow slices instead of allocating
    /// one String (and one line number) for every line of every file.
    source: Box<str>,
    body_start: usize,
    /// Only retain additional search representations when their bytes differ.
    folded: Option<Box<str>>,
    prose: Option<Box<str>>,
    tags: BTreeSet<String>,
    /// Links to other notes, from the text and the properties.
    links: Vec<Link>,
    /// Other names of the note (`aliases` in its properties), as written and folded.
    aliases: Vec<(String, String)>,
    headings: Vec<Heading>,
    words: usize,
    /// Picture from the note's properties (cover, image, ...), shown beside its name.
    cover: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Link {
    /// The note it names, without `#heading` or alias.
    target: String,
    line: usize,
    /// A Markdown link, `[text](Folder/Note.md)`: its path starts at the note's own folder.
    relative: bool,
}

/// A note's other names, for the UI's own link lookups.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAliases {
    pub path: String,
    pub aliases: Vec<String>,
}

/// Every note by path, title and alias (all folded), so that resolving a
/// link does not walk the whole vault.
struct Lookup<'a> {
    by_path: HashMap<&'a str, &'a str>,
    by_title: HashMap<&'a str, &'a str>,
    by_alias: HashMap<&'a str, &'a str>,
}

#[derive(Debug, Default)]
pub struct VaultIndex {
    notes: BTreeMap<String, Entry>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum SearchSort {
    #[default]
    Relevance,
    Title,
    Modified,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineMatch {
    pub line: usize,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub path: String,
    pub title: String,
    pub score: u32,
    pub matches: Vec<LineMatch>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mention {
    pub path: String,
    pub line: usize,
    pub snippet: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outgoing {
    pub target: String,
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteLinks {
    pub backlinks: Vec<Mention>,
    pub outgoing: Vec<Outgoing>,
    pub unlinked: Vec<Mention>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagCount {
    pub tag: String,
    pub count: usize,
    pub paths: Vec<String>,
}

/// Per-note numbers shown in the explorer and status bar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteSummary {
    pub path: String,
    pub words: usize,
    pub backlinks: usize,
    pub tags: Vec<String>,
    pub headings: Vec<Heading>,
    /// Picture from the note's properties: a vault path or link target, or a web address.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
}

// ---------- Markdown helpers ----------

/// Split YAML front matter: returns (front matter, number of lines it spans).
fn front_matter(src: &str) -> (&str, usize) {
    let rest = match src.strip_prefix("---\n").or_else(|| src.strip_prefix("---\r\n")) {
        Some(r) => r,
        None => return ("", 0),
    };
    let mut offset = 0;
    for (i, line) in rest.split_inclusive('\n').enumerate() {
        if line.trim_end() == "---" {
            return (&rest[..offset], i + 2);
        }
        offset += line.len();
    }
    ("", 0)
}

/// Words in a line. Chinese and Japanese put no spaces between words, so each character counts there;
/// an apostrophe or a zero-width non-joiner inside a word does not split it.
fn count_words(line: &str) -> usize {
    let mut words = 0;
    let mut inside = false;
    let mut joined = false;
    for c in line.chars() {
        if matches!(c, '\u{3041}'..='\u{30ff}' | '\u{3400}'..='\u{4dbf}' | '\u{4e00}'..='\u{9fff}' | '\u{f900}'..='\u{faff}' | '\u{20000}'..='\u{3134f}') && c.is_alphanumeric() {
            words += 1;
            inside = false;
        } else if c.is_alphanumeric() {
            if !inside {
                words += 1;
            }
            inside = true;
        } else if inside && !joined && matches!(c, '\'' | '’' | '\u{200c}') {
            joined = true;
            continue;
        } else if !is_mark(c) {
            inside = false;
        }
        joined = false;
    }
    words
}

/// Vowel signs and other marks written on a letter (Arabic, Persian, Hindi).
fn is_mark(c: char) -> bool {
    matches!(c, '\u{300}'..='\u{36f}' | '\u{64b}'..='\u{65f}' | '\u{670}' | '\u{900}'..='\u{903}' | '\u{93a}'..='\u{94f}')
}

/// Blank out inline code spans in a line (keeps length in chars).
fn strip_inline_code(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut in_code = false;
    for c in line.chars() {
        if c == '`' {
            in_code = !in_code;
            out.push(' ');
        } else {
            out.push(if in_code { ' ' } else { c });
        }
    }
    out
}

/// Wikilink targets in a (code-free) line: `[[T]]`, `[[T|alias]]`, `[[T#h]]`.
fn line_links(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = line;
    while let Some(start) = rest.find("[[") {
        let after = &rest[start + 2..];
        let Some(end) = after.find("]]") else { break };
        let inner = &after[..end];
        // In a table the bar before an alias is written `\\|`.
        let target = inner.split(['|', '#']).next().unwrap_or("").trim_end_matches('\\').trim();
        if !target.is_empty() && !target.contains('[') {
            out.push(target.to_string());
        }
        rest = &after[end + 2..];
    }
    out
}

/// `%20` and the like back to text.
fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = (bytes[i] == b'%').then(|| bytes.get(i + 1..i + 3)).flatten();
        match hex.and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok()) {
            Some(b) => {
                out.push(b);
                i += 3;
            }
            None => {
                out.push(bytes[i]);
                i += 1;
            }
        }
    }
    String::from_utf8(out).unwrap_or_else(|_| s.to_string())
}

/// Markdown links to notes in a (code-free) line: `[text](Folder/Note.md)`.
/// Web addresses, pictures and other files are left out.
fn line_md_links(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(at) = line[from..].find("](").map(|i| i + from) {
        from = at + 2;
        let rest = line[from..].trim_start();
        let dest = if let Some(r) = rest.strip_prefix('<') {
            r.split('>').next().unwrap_or("")
        } else {
            let mut depth = 0;
            let end = rest
                .find(|c: char| match c {
                    '(' => {
                        depth += 1;
                        false
                    }
                    ')' => {
                        depth -= 1;
                        depth < 0
                    }
                    _ => c.is_whitespace(),
                })
                .unwrap_or(rest.len());
            &rest[..end]
        };
        // The `[` this link starts with, to tell a picture from a link.
        let mut depth = 1;
        let open = line[..at].char_indices().rev().find(|(_, c)| {
            match c {
                ']' => depth += 1,
                '[' => depth -= 1,
                _ => {}
            }
            depth == 0
        });
        let Some((open, _)) = open else { continue };
        let path = dest.split('#').next().unwrap_or("");
        let scheme = path.split_once(':').is_some_and(|(s, _)| s.starts_with(|c: char| c.is_ascii_alphabetic()) && s.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)));
        if line[..open].ends_with('!') || path.is_empty() || path.starts_with("//") || path.starts_with('?') || scheme {
            continue;
        }
        let path = percent_decode(path);
        let ext = path.rsplit('/').next().unwrap_or("").rsplit_once('.').map(|(_, e)| e.to_lowercase());
        let other_file = ext.is_some_and(|e| e != "md" && e != "markdown" && (1..=8).contains(&e.len()) && e.chars().all(|c| c.is_ascii_alphanumeric()));
        if !path.trim().is_empty() && !other_file {
            out.push(path);
        }
    }
    out
}

/// `rel` as seen from `folder`, or `None` when it leaves the vault.
fn join_path(folder: &str, rel: &str) -> Option<String> {
    let mut parts: Vec<&str> = folder.split('/').filter(|p| !p.is_empty()).collect();
    for part in rel.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            p => parts.push(p),
        }
    }
    Some(parts.join("/"))
}

fn is_tag_char(c: char) -> bool {
    c.is_alphanumeric() || matches!(c, '_' | '-' | '/')
}

/// `#tags` in a (code-free) line. A tag must follow whitespace or line start
/// and contain at least one non-digit, so `#1` and headings don't count.
fn line_tags(line: &str, out: &mut BTreeSet<String>) {
    let chars: Vec<char> = line.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '#' && (i == 0 || chars[i - 1].is_whitespace()) {
            let mut j = i + 1;
            while j < chars.len() && is_tag_char(chars[j]) {
                j += 1;
            }
            let tag: String = chars[i + 1..j].iter().collect();
            let tag = tag.trim_end_matches(['/', '-']).to_string();
            if !tag.is_empty() && tag.chars().any(|c| !c.is_ascii_digit()) {
                out.insert(tag);
            }
            i = j;
        } else {
            i += 1;
        }
    }
}

/// Split `a, "b, c"` at the commas outside quotes.
fn split_list(value: &str) -> Vec<String> {
    let mut out = vec![String::new()];
    let mut quote: Option<char> = None;
    for c in value.chars() {
        let last = out.last_mut().expect("never empty");
        if quote == Some(c) {
            quote = None;
        } else if quote.is_none() && (c == '"' || c == '\'') && last.trim().is_empty() {
            quote = Some(c);
        } else if quote.is_none() && c == ',' {
            out.push(String::new());
            continue;
        }
        last.push(c);
    }
    out
}

/// Values of a front matter list under one of `keys`: `[a, b]`, `a, b` or
/// `- a` lines.
fn front_matter_list(fm: &str, keys: &[&str]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut add = |raw: &str| {
        let t = raw.trim().trim_matches(['"', '\'']).trim();
        if !t.is_empty() && !out.iter().any(|x| x == t) {
            out.push(t.to_string());
        }
    };
    let mut in_list = false;
    for line in fm.lines() {
        let trimmed = line.trim();
        if in_list {
            if let Some(item) = trimmed.strip_prefix("- ") {
                add(item);
                continue;
            }
            if trimmed.is_empty() || trimmed.starts_with('#') {
                continue;
            }
            in_list = false;
        }
        let Some(value) = trimmed.split_once(':').filter(|(k, _)| keys.iter().any(|x| x.eq_ignore_ascii_case(k.trim()))).map(|(_, v)| v.trim()) else { continue };
        if value.is_empty() {
            in_list = true;
            continue;
        }
        for t in split_list(value.strip_prefix('[').and_then(|v| v.strip_suffix(']')).unwrap_or(value)) {
            add(&t);
        }
    }
    out
}

fn front_matter_tags(fm: &str, out: &mut BTreeSet<String>) {
    out.extend(front_matter_list(fm, &["tags", "tag"]).iter().map(|t| t.trim_start_matches('#').to_string()).filter(|t| !t.is_empty()));
}

const IMAGE_EXT: [&str; 8] = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".avif", ".bmp"];
/// Property names read as a note's picture first, in this order.
const COVER_KEYS: [&str; 7] = ["cover", "image", "thumbnail", "banner", "poster", "photo", "picture"];

/// The note's picture from its front matter: the first image value under a
/// cover-like key, or else the first top-level property whose value is an image.
/// `[[pic.png|200]]` gives `pic.png`; a web address is kept as it is.
fn front_matter_cover(fm: &str) -> Option<String> {
    let mut first: Option<String> = None;
    let mut best: Option<(usize, String)> = None;
    for line in fm.lines() {
        if line.starts_with([' ', '\t', '-', '#']) {
            continue;
        }
        let Some((key, value)) = line.split_once(':') else { continue };
        let mut v = value.trim().trim_matches(['"', '\'']).trim();
        if let Some(inner) = v.strip_prefix("[[").and_then(|x| x.strip_suffix("]]")) {
            v = inner.split('|').next().unwrap_or("").trim();
        } else if let Some(open) = v.strip_prefix("![").and_then(|x| x.split_once("](")) {
            v = open.1.trim_end_matches(')').trim();
        }
        let lower = v.to_lowercase();
        let path_part = lower.split(['?', '#']).next().unwrap_or("");
        if v.is_empty() || !IMAGE_EXT.iter().any(|e| path_part.ends_with(e)) {
            continue;
        }
        let key = key.trim().to_lowercase();
        if let Some(rank) = COVER_KEYS.iter().position(|k| *k == key) {
            if best.as_ref().is_none_or(|(r, _)| rank < *r) {
                best = Some((rank, v.to_string()));
            }
        } else if first.is_none() {
            first = Some(v.to_string());
        }
    }
    best.map(|(_, v)| v).or(first)
}

fn heading_of(line: &str) -> Option<(u8, String)> {
    let hashes = line.chars().take_while(|&c| c == '#').count();
    if !(1..=6).contains(&hashes) {
        return None;
    }
    let rest = &line[hashes..];
    if !rest.starts_with(' ') {
        return None;
    }
    let text = rest.trim().trim_end_matches('#').trim();
    (!text.is_empty()).then(|| (hashes as u8, text.to_string()))
}

fn title_of(path: &str) -> String {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.strip_suffix(".md").or_else(|| name.strip_suffix(".markdown")).unwrap_or(name).to_string()
}

fn snippet(line: &str) -> String {
    let t = line.trim();
    if t.chars().count() <= SNIPPET_CHARS {
        t.to_string()
    } else {
        let mut s: String = t.chars().take(SNIPPET_CHARS).collect();
        s.push('…');
        s
    }
}

fn analyze(meta: NoteMeta, src: &str) -> Entry {
    let title = title_of(&meta.path);
    let (fm, fm_lines) = front_matter(src);
    let mut tags = BTreeSet::new();
    front_matter_tags(fm, &mut tags);
    let mut folded = String::with_capacity(src.len());
    let mut links = Vec::new();
    let mut add_links = |line: &str, i: usize| {
        links.extend(line_links(line).into_iter().map(|target| Link { target, line: i, relative: false }));
        links.extend(line_md_links(line).into_iter().map(|target| Link { target, line: i, relative: true }));
    };
    // Links in the properties count like links in the text.
    for (i, raw) in fm.lines().enumerate() {
        add_links(raw, i + 1);
    }
    let mut headings = Vec::new();
    let mut prose = String::new();
    let mut words = 0;
    let mut fence: Option<&str> = None;
    for (i, raw) in src.lines().enumerate().skip(fm_lines) {
        folded.push_str(&fold(raw));
        folded.push('\n');
        let trimmed = raw.trim_start();
        if let Some(f) = fence {
            if trimmed.starts_with(f) {
                fence = None;
            }
            continue;
        }
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            fence = Some(&trimmed[..3]);
            continue;
        }
        let code_free = strip_inline_code(raw);
        add_links(&code_free, i);
        line_tags(&code_free, &mut tags);
        if let Some((level, text)) = heading_of(raw) {
            headings.push(Heading { level, text, line: i });
        }
        words += count_words(&code_free);
        // Drop link brackets' contents so linked titles don't count as unlinked mentions.
        let mut plain = code_free;
        while let (Some(s), Some(e)) = (plain.find("[["), plain.find("]]")) {
            if e < s {
                break;
            }
            plain.replace_range(s..e + 2, " ");
        }
        prose.push_str(&fold(&plain));
        prose.push('\n');
    }
    // Folded text includes a final LF for each line, matching the prose buffer.
    // Reuse it for unlinked mentions when the Markdown contained no exclusions.
    let prose = (prose != folded).then(|| prose.into_boxed_str());
    let folded = (folded != src).then(|| folded.into_boxed_str());
    Entry {
        title_lower: fold(&title),
        path_lower: fold(&meta.path),
        title,
        meta,
        source: src.into(),
        body_start: fm_lines,
        folded,
        prose,
        tags,
        links,
        aliases: front_matter_list(fm, &["aliases", "alias"]).into_iter().map(|a| { let folded = fold(&a); (a, folded) }).collect(),
        headings,
        words,
        cover: front_matter_cover(fm),
    }
}

// ---------- Text folding ----------

/// Lowercase and fold text so searches match however it was typed: Arabic
/// and Persian letter forms (ي/ی, ك/ک, ة/ه, أإآ/ا), no diacritics, tatweel
/// or zero-width joiners, and common Latin accents.
pub fn fold(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '\u{200c}' | '\u{200d}' | '\u{200e}' | '\u{200f}' | '\u{0640}' => {}
            '\u{064b}'..='\u{065f}' | '\u{0670}' => {}
            'ي' | 'ى' | 'ئ' => out.push('ی'),
            'ك' => out.push('ک'),
            'ة' => out.push('ه'),
            'أ' | 'إ' | 'آ' | 'ٱ' => out.push('ا'),
            'ؤ' => out.push('و'),
            '٠'..='٩' => out.push(char::from(b'0' + (c as u32 - '٠' as u32) as u8)),
            '۰'..='۹' => out.push(char::from(b'0' + (c as u32 - '۰' as u32) as u8)),
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'À' | 'Á' | 'Â' | 'Ã' | 'Ä' | 'Å' => out.push('a'),
            'è' | 'é' | 'ê' | 'ë' | 'È' | 'É' | 'Ê' | 'Ë' => out.push('e'),
            'ì' | 'í' | 'î' | 'ï' | 'Ì' | 'Í' | 'Î' | 'Ï' => out.push('i'),
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'Ò' | 'Ó' | 'Ô' | 'Õ' | 'Ö' => out.push('o'),
            'ù' | 'ú' | 'û' | 'ü' | 'Ù' | 'Ú' | 'Û' | 'Ü' => out.push('u'),
            'ç' | 'Ç' => out.push('c'),
            'ñ' | 'Ñ' => out.push('n'),
            _ => out.extend(c.to_lowercase()),
        }
    }
    out
}

/// Edit distance, stopping early once it passes `max`.
fn within_edits(a: &str, b: &str, max: usize) -> bool {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    if a.len().abs_diff(b.len()) > max {
        return false;
    }
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        let mut best = cur[0];
        for j in 1..=b.len() {
            let cost = usize::from(a[i - 1] != b[j - 1]);
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost);
            best = best.min(cur[j]);
        }
        if best > max {
            return false;
        }
        prev = cur;
    }
    prev[b.len()] <= max
}

/// Typos allowed for a search word of this length.
fn typo_budget(term: &str) -> usize {
    match term.chars().count() {
        0..=3 => 0,
        4..=7 => 1,
        _ => 2,
    }
}

// ---------- Query parsing ----------

#[derive(Debug, Default, PartialEq)]
struct Query {
    terms: Vec<String>,
    excluded: Vec<String>,
    tags: Vec<String>,
    title: Vec<String>,
    path: Vec<String>,
}

fn parse_query(q: &str) -> Query {
    let mut out = Query::default();
    let mut tokens = Vec::new();
    let mut chars = q.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
            continue;
        }
        let mut tok = String::new();
        // A token may start with an operator prefix, then a quoted phrase.
        while let Some(&c) = chars.peek() {
            if c == '"' {
                chars.next();
                for c in chars.by_ref() {
                    if c == '"' {
                        break;
                    }
                    tok.push(c);
                }
                break;
            }
            if c.is_whitespace() {
                break;
            }
            tok.push(c);
            chars.next();
        }
        if !tok.is_empty() {
            tokens.push(fold(&tok));
        }
    }
    for tok in tokens {
        if let Some(t) = tok.strip_prefix("tag:").or_else(|| tok.strip_prefix('#')) {
            if !t.is_empty() {
                out.tags.push(t.trim_start_matches('#').to_string());
            }
        } else if let Some(t) = tok.strip_prefix("title:") {
            if !t.is_empty() {
                out.title.push(t.to_string());
            }
        } else if let Some(t) = tok.strip_prefix("path:") {
            if !t.is_empty() {
                out.path.push(t.to_string());
            }
        } else if let Some(t) = tok.strip_prefix('-') {
            if !t.is_empty() {
                out.excluded.push(t.to_string());
            }
        } else {
            out.terms.push(tok);
        }
    }
    out
}

impl<'a> Lookup<'a> {
    fn wiki(&self, target: &str) -> Option<&'a str> {
        let t = fold(target.trim());
        let t = t.strip_suffix(".md").unwrap_or(&t);
        let name = t.rsplit('/').next().unwrap_or(t);
        self.by_path.get(t).or_else(|| self.by_title.get(name)).or_else(|| self.by_alias.get(t)).copied()
    }

    /// The note `link` in the note at `from` opens.
    fn link(&self, link: &Link, from: &str) -> Option<&'a str> {
        let folder = from.rsplit_once('/').map_or("", |(f, _)| f);
        if !link.relative {
            // `[[../Other/Note]]` starts at the note's own folder.
            let near = link.target.starts_with("./") || link.target.starts_with("../");
            return match near.then(|| join_path(folder, &link.target)).flatten() {
                Some(path) => self.wiki(&path),
                None => self.wiki(&link.target),
            };
        }
        let at = |folder: &str| {
            let p = fold(&join_path(folder, &link.target)?);
            self.by_path.get(p.strip_suffix(".md").unwrap_or(&p)).copied()
        };
        let beside = if link.target.starts_with('/') { None } else { at(folder) };
        beside.or_else(|| at("")).or_else(|| self.by_title.get(fold(&title_of(&link.target)).as_str()).copied())
    }
}

impl Entry {
    fn lines(&self) -> impl Iterator<Item = (usize, &str)> {
        self.source.lines().enumerate().skip(self.body_start)
    }

    fn folded(&self) -> &str {
        self.folded.as_deref().unwrap_or(&self.source)
    }

    fn body_lower(&self) -> &str {
        let body = self.folded();
        body.strip_suffix('\n').unwrap_or(body)
    }

    fn prose_lower(&self) -> &str {
        self.prose.as_deref().unwrap_or_else(|| self.folded())
    }

    /// The text of a file line, also of one in the properties.
    fn line(&self, line: usize) -> &str {
        self.source.lines().nth(line).unwrap_or("")
    }

    /// Does the title or another name of the note contain `t`?
    fn named(&self, t: &str) -> bool {
        self.title_lower.contains(t) || self.aliases.iter().any(|(_, a)| a.contains(t))
    }

    /// Links that name a note. `[text](word)` without `.md` only counts when there is such a note.
    fn note_links<'a>(&'a self, look: &'a Lookup<'a>) -> impl Iterator<Item = (&'a Link, Option<&'a str>)> {
        self.links
            .iter()
            .map(|l| (l, look.link(l, &self.meta.path)))
            .filter(|(l, to)| !l.relative || to.is_some() || l.target.to_lowercase().ends_with(".md"))
    }
}

impl VaultIndex {
    /// Index every Markdown note in the vault.
    pub fn build(root: &Path) -> CoreResult<Self> {
        let tree = notes::scan(root)?;
        let mut idx = VaultIndex::default();
        for meta in tree.notes {
            if meta.kind == EntryKind::Markdown {
                let src = notes::read_text(root, &meta.path).unwrap_or_default();
                idx.notes.insert(meta.path.clone(), analyze(meta, &src));
            }
        }
        Ok(idx)
    }

    /// Index from in-memory sources (tests and the sample vault).
    pub fn from_sources<'a>(items: impl IntoIterator<Item = (NoteMeta, &'a str)>) -> Self {
        let mut idx = VaultIndex::default();
        for (meta, src) in items {
            idx.notes.insert(meta.path.clone(), analyze(meta, src));
        }
        idx
    }

    pub fn len(&self) -> usize {
        self.notes.len()
    }

    pub fn is_empty(&self) -> bool {
        self.notes.is_empty()
    }

    /// Re-read one note (or every note under a folder) after it changed on
    /// disk. Paths that no longer exist are dropped.
    pub fn refresh_path(&mut self, root: &Path, rel: &str) {
        self.remove(rel);
        if let Some(meta) = notes::meta_of(root, rel) {
            if meta.kind == EntryKind::Markdown {
                let src = notes::read_text(root, rel).unwrap_or_default();
                self.notes.insert(rel.to_string(), analyze(meta, &src));
            }
            return;
        }
        // A folder: index everything inside it.
        if let Ok(tree) = notes::scan(root) {
            let prefix = format!("{rel}/");
            for meta in tree.notes.into_iter().filter(|n| n.path.starts_with(&prefix) && n.kind == EntryKind::Markdown) {
                let src = notes::read_text(root, &meta.path).unwrap_or_default();
                self.notes.insert(meta.path.clone(), analyze(meta, &src));
            }
        }
    }

    /// Update for a known note body (avoids a rescan when the UI just saved it).
    pub fn set_note(&mut self, meta: NoteMeta, src: &str) {
        self.notes.insert(meta.path.clone(), analyze(meta, src));
    }

    /// Drop a note or a whole folder.
    pub fn remove(&mut self, rel: &str) {
        let prefix = format!("{rel}/");
        self.notes.retain(|p, _| p != rel && !p.starts_with(&prefix));
    }

    fn lookup(&self) -> Lookup<'_> {
        let mut l = Lookup { by_path: HashMap::new(), by_title: HashMap::new(), by_alias: HashMap::new() };
        for (p, e) in &self.notes {
            l.by_path.entry(e.path_lower.strip_suffix(".md").unwrap_or(&e.path_lower)).or_insert(p);
            // Several notes with one title: the shortest path wins, like in Obsidian.
            l.by_title.entry(&e.title_lower).and_modify(|cur| if p.len() < cur.len() { *cur = p }).or_insert(p);
            for (_, a) in &e.aliases {
                l.by_alias.entry(a).or_insert(p);
            }
        }
        l
    }

    /// Resolve a wikilink target: exact path (with or without `.md`), then
    /// title, then a note's other names.
    pub fn resolve(&self, target: &str) -> Option<&str> {
        self.lookup().wiki(target)
    }

    /// Notes that have other names, with those names.
    pub fn aliases(&self) -> Vec<NoteAliases> {
        self.notes
            .iter()
            .filter(|(_, e)| !e.aliases.is_empty())
            .map(|(p, e)| NoteAliases { path: p.clone(), aliases: e.aliases.iter().map(|(a, _)| a.clone()).collect() })
            .collect()
    }

    /// Names that links use for notes that do not exist yet, in order of name.
    pub fn unresolved(&self) -> Vec<String> {
        let look = self.lookup();
        let mut out: BTreeMap<String, String> = BTreeMap::new();
        for e in self.notes.values() {
            for (l, to) in e.note_links(&look) {
                let ext = l.target.rsplit('/').next().unwrap_or("").rsplit_once('.').map(|(_, x)| x);
                let file = ext.is_some_and(|x| (1..=8).contains(&x.len()) && x.chars().all(|c| c.is_ascii_alphanumeric()));
                if to.is_none() && !l.relative && !file && !l.target.starts_with('.') {
                    out.entry(fold(&l.target)).or_insert_with(|| l.target.clone());
                }
            }
        }
        out.into_values().collect()
    }

    pub fn search(&self, query: &str, sort: SearchSort, limit: usize) -> Vec<SearchHit> {
        let q = parse_query(query);
        if q == Query::default() {
            return Vec::new();
        }
        let mut hits: Vec<(SearchHit, u64)> = Vec::new();
        for (path, e) in &self.notes {
            if !q.tags.iter().all(|t| e.tags.iter().any(|x| fold(x) == *t || fold(x).starts_with(&format!("{t}/")))) {
                continue;
            }
            if !q.title.iter().all(|t| e.named(t)) {
                continue;
            }
            if !q.path.iter().all(|t| e.path_lower.contains(t.as_str())) {
                continue;
            }
            if q.excluded.iter().any(|t| e.named(t) || e.body_lower().contains(t.as_str())) {
                continue;
            }
            let mut score = 1u32;
            let mut ok = true;
            for term in &q.terms {
                let in_title = e.named(term);
                let count = e.body_lower().matches(term.as_str()).count();
                if !in_title && count == 0 {
                    ok = false;
                    break;
                }
                if in_title {
                    score += 20 + if e.title_lower == *term || e.aliases.iter().any(|(_, a)| a == term) { 30 } else { 0 };
                }
                if e.headings.iter().any(|h| fold(&h.text).contains(term.as_str())) {
                    score += 6;
                }
                score += count.min(10) as u32;
            }
            if !ok {
                continue;
            }
            let mut matches = Vec::new();
            if !q.terms.is_empty() {
                for (line, text) in e.lines() {
                    let lower = fold(text);
                    if q.terms.iter().any(|t| lower.contains(t.as_str())) {
                        matches.push(LineMatch { line, text: snippet(text) });
                        if matches.len() >= MAX_LINE_MATCHES {
                            break;
                        }
                    }
                }
            }
            hits.push((SearchHit { path: path.clone(), title: e.title.clone(), score, matches }, e.meta.modified));
        }
        // Nothing matched exactly: allow small typos in each word (title and body words).
        if hits.is_empty() && !q.terms.is_empty() && q.terms.iter().any(|t| typo_budget(t) > 0) {
            for (path, e) in &self.notes {
                if !q.tags.iter().all(|t| e.tags.iter().any(|x| fold(x) == *t)) || !q.path.iter().all(|t| e.path_lower.contains(t.as_str())) {
                    continue;
                }
                let words: BTreeSet<&str> = e.title_lower.split(|c: char| !c.is_alphanumeric()).chain(e.aliases.iter().flat_map(|(_, a)| a.split(|c: char| !c.is_alphanumeric()))).chain(e.body_lower().split(|c: char| !c.is_alphanumeric())).filter(|w| !w.is_empty()).collect();
                let mut found: Vec<&str> = Vec::new();
                let all = q.terms.iter().all(|term| {
                    let budget = typo_budget(term);
                    match words.iter().find(|w| w.contains(term.as_str()) || (budget > 0 && within_edits(w, term, budget))) {
                        Some(w) => { found.push(w); true }
                        None => false,
                    }
                });
                if !all {
                    continue;
                }
                let mut matches = Vec::new();
                for (line, text) in e.lines() {
                    let lower = fold(text);
                    if found.iter().any(|w| lower.contains(w)) {
                        matches.push(LineMatch { line, text: snippet(text) });
                        if matches.len() >= MAX_LINE_MATCHES {
                            break;
                        }
                    }
                }
                let score = 1 + found.iter().filter(|w| e.title_lower.contains(**w)).count() as u32 * 10;
                hits.push((SearchHit { path: path.clone(), title: e.title.clone(), score, matches }, e.meta.modified));
            }
        }
        match sort {
            SearchSort::Relevance => hits.sort_by(|a, b| b.0.score.cmp(&a.0.score).then_with(|| a.0.title.cmp(&b.0.title))),
            SearchSort::Title => hits.sort_by_key(|a| a.0.title.to_lowercase()),
            SearchSort::Modified => hits.sort_by_key(|b| std::cmp::Reverse(b.1)),
        }
        hits.into_iter().take(limit).map(|(h, _)| h).collect()
    }

    pub fn tags(&self) -> Vec<TagCount> {
        let mut map: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for (path, e) in &self.notes {
            for t in &e.tags {
                map.entry(t.clone()).or_default().push(path.clone());
            }
        }
        let mut out: Vec<TagCount> = map.into_iter().map(|(tag, paths)| TagCount { tag, count: paths.len(), paths }).collect();
        out.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.tag.cmp(&b.tag)));
        out
    }

    fn backlinks_of(&self, path: &str, look: &Lookup) -> Vec<Mention> {
        let mut out = Vec::new();
        for (p, e) in &self.notes {
            if p == path {
                continue;
            }
            if let Some((link, _)) = e.note_links(look).find(|(_, to)| *to == Some(path)) {
                out.push(Mention { path: p.clone(), line: link.line, snippet: snippet(e.line(link.line)) });
            }
        }
        out
    }

    pub fn links(&self, path: &str) -> NoteLinks {
        let look = self.lookup();
        let backlinks = self.backlinks_of(path, &look);
        let mut seen = BTreeSet::new();
        let outgoing = self
            .notes
            .get(path)
            .map(|e| {
                e.note_links(&look)
                    .filter(|(l, _)| seen.insert(l.target.clone()))
                    .map(|(l, to)| Outgoing { target: l.target.clone(), path: to.map(str::to_string) })
                    .collect()
            })
            .unwrap_or_default();
        let mut unlinked = Vec::new();
        if let Some(me) = self.notes.get(path) {
            let needles: Vec<&str> = std::iter::once(me.title_lower.as_str())
                .chain(me.aliases.iter().map(|(_, a)| a.as_str()))
                .filter(|n| n.chars().count() >= 3)
                .collect();
            let linked: BTreeSet<&str> = backlinks.iter().map(|m| m.path.as_str()).collect();
            for (p, e) in &self.notes {
                if p == path || linked.contains(p.as_str()) {
                    continue;
                }
                for needle in needles.iter().filter(|n| e.prose_lower().contains(**n)) {
                    if let Some((line, text)) = e.lines().find(|(_, t)| fold(&strip_inline_code(t)).contains(needle) && !fold(t).contains(&format!("[[{needle}"))) {
                        unlinked.push(Mention { path: p.clone(), line, snippet: snippet(text) });
                        break;
                    }
                }
            }
        }
        NoteLinks { backlinks, outgoing, unlinked }
    }

    /// Words, backlink counts, tags and headings for every note.
    pub fn summaries(&self) -> Vec<NoteSummary> {
        let look = self.lookup();
        let mut back: HashMap<&str, BTreeSet<&str>> = HashMap::new();
        for (p, e) in &self.notes {
            for target in e.links.iter().filter_map(|l| look.link(l, p)) {
                if target != p {
                    back.entry(target).or_default().insert(p.as_str());
                }
            }
        }
        self.notes
            .iter()
            .map(|(p, e)| NoteSummary {
                path: p.clone(),
                words: e.words,
                backlinks: back.get(p.as_str()).map_or(0, |s| s.len()),
                tags: e.tags.iter().cloned().collect(),
                headings: e.headings.clone(),
                cover: e.cover.clone(),
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cover_comes_from_image_properties() {
        assert_eq!(front_matter_cover("title: A\nphoto: \"[[img/me.jpg|120]]\"\ncover: [[art/c.png]]"), Some("art/c.png".into()));
        assert_eq!(front_matter_cover("source: https://x.org\npic: https://x.org/a.webp?w=2"), Some("https://x.org/a.webp?w=2".into()));
        assert_eq!(front_matter_cover("tags:\n  - cover.png\nlink: [[Note]]"), None);
    }

    #[test]
    fn fold_matches_persian_and_arabic_forms() {
        assert_eq!(fold("كتاب‌هاي من"), fold("کتابهای من"));
        assert_eq!(fold("Café ۱۲"), "cafe 12");
        assert!(within_edits("markdown", "markdwon", 2));
        assert!(!within_edits("note", "tone", 1));
    }

    fn meta(path: &str, modified: u64) -> NoteMeta {
        NoteMeta { path: path.into(), kind: EntryKind::Markdown, size: 0, modified, created: modified }
    }

    #[test]
    fn compact_text_preserves_front_matter_and_line_numbers() {
        let e = analyze(meta("test.md", 1), "---\r\nlink: [[Example]]\r\n---\r\n\r\nسلام\r\n");
        assert_eq!(e.line(1), "link: [[Example]]");
        assert_eq!(e.lines().collect::<Vec<_>>(), [(3, ""), (4, "سلام")]);
        assert_eq!(e.body_lower(), "\nسلام");
        assert!(e.prose.is_none());
        let plain = analyze(meta("plain.md", 2), "hello\n");
        assert!(plain.folded.is_none() && plain.prose.is_none());
        assert_eq!(plain.body_lower(), "hello");
    }

    fn sample() -> VaultIndex {
        VaultIndex::from_sources([
            (meta("Welcome.md", 3), "---\ntags: [guide, start]\n---\n# Welcome\nSee [[Ideas|my ideas]] and [[Missing]].\n`[[Code]]` #inline-tag\n"),
            (meta("Notes/Ideas.md", 5), "# Ideas\nBack to [[Welcome]]. Rust ideas here.\n```\n#not-a-tag [[NotLink]]\n```\n## Rust\nMore rust.\n"),
            (meta("Journal.md", 1), "---\ntags:\n  - daily\n  - guide\n---\nThe welcome page is nice. #1 is not a tag. #project/alpha\n"),
        ])
    }

    #[test]
    fn parses_tags_links_and_headings() {
        let idx = sample();
        let tags: Vec<_> = idx.tags().into_iter().map(|t| (t.tag, t.count)).collect();
        assert_eq!(tags[0], ("guide".into(), 2));
        assert!(tags.iter().any(|(t, _)| t == "inline-tag"));
        assert!(tags.iter().any(|(t, _)| t == "project/alpha"));
        assert!(!tags.iter().any(|(t, _)| t == "not-a-tag" || t == "1"));
        let s = idx.summaries();
        let ideas = s.iter().find(|n| n.path == "Notes/Ideas.md").unwrap();
        assert_eq!(ideas.headings.iter().map(|h| (h.level, h.text.as_str(), h.line)).collect::<Vec<_>>(), vec![(1, "Ideas", 0), (2, "Rust", 5)]);
        assert_eq!(ideas.backlinks, 1);
    }

    #[test]
    fn links_resolve_by_title_and_skip_code() {
        let idx = sample();
        let l = idx.links("Welcome.md");
        assert_eq!(l.outgoing, vec![
            Outgoing { target: "Ideas".into(), path: Some("Notes/Ideas.md".into()) },
            Outgoing { target: "Missing".into(), path: None },
        ]);
        assert_eq!(l.backlinks, vec![Mention { path: "Notes/Ideas.md".into(), line: 1, snippet: "Back to [[Welcome]]. Rust ideas here.".into() }]);
        assert_eq!(l.unlinked.iter().map(|m| m.path.as_str()).collect::<Vec<_>>(), vec!["Journal.md"]);
    }

    #[test]
    fn aliases_name_a_note_in_links_and_search() {
        let idx = VaultIndex::from_sources([
            (meta("People/Reza.md", 1), "---\naliases: [\"Noel, R\", RN]\n---\nHi\n"),
            (meta("Work/AI.md", 1), "---\nalias:\n  - هوش مصنوعي\n# more\n  - Machine mind\n---\n"),
            (meta("Log.md", 1), "Met [[noel, r]] about [[هوش مصنوعی]].\n"),
            (meta("Plain.md", 1), "The machine mind is here.\n"),
        ]);
        assert_eq!(idx.resolve("RN"), Some("People/Reza.md"));
        assert_eq!(idx.links("Work/AI.md").backlinks[0].path, "Log.md");
        assert_eq!(idx.links("Work/AI.md").unlinked[0].path, "Plain.md");
        assert_eq!(idx.search("\"noel, r\"", SearchSort::Relevance, 10)[0].path, "People/Reza.md");
        assert_eq!(idx.search("title:mind", SearchSort::Relevance, 10)[0].path, "Work/AI.md");
        assert_eq!(idx.aliases()[0], NoteAliases { path: "People/Reza.md".into(), aliases: vec!["Noel, R".into(), "RN".into()] });
    }

    #[test]
    fn markdown_and_property_links_count() {
        let idx = VaultIndex::from_sources([
            (meta("A/One.md", 1), "---\nup: \"[[Hub]]\"\n---\n[two](Two%20b.md#Part) ![pic](Two%20b.md) [web](https://x.org/Hub.md) [x](word) [f](a.pdf)\n"),
            (meta("A/Two b.md", 1), "[up](../Hub.md) and [gone](<No such.md>)\n"),
            (meta("Hub.md", 1), "| a |\n|---|\n| [[Two b\\|2]] |\n"),
            (meta("Two b.md", 1), "\n"),
        ]);
        let hub = idx.links("Hub.md");
        assert_eq!(hub.backlinks.iter().map(|m| (m.path.as_str(), m.line, m.snippet.as_str())).collect::<Vec<_>>(), vec![
            ("A/One.md", 1, "up: \"[[Hub]]\""),
            ("A/Two b.md", 0, "[up](../Hub.md) and [gone](<No such.md>)"),
        ]);
        assert_eq!(hub.outgoing[0].path.as_deref(), Some("Two b.md"));
        assert_eq!(idx.links("A/One.md").outgoing, vec![
            Outgoing { target: "Hub".into(), path: Some("Hub.md".into()) },
            Outgoing { target: "Two b.md".into(), path: Some("A/Two b.md".into()) },
        ]);
        assert_eq!(idx.links("A/Two b.md").outgoing[1], Outgoing { target: "No such.md".into(), path: None });
        assert_eq!(idx.summaries().iter().find(|n| n.path == "Hub.md").unwrap().backlinks, 2);
    }

    #[test]
    fn relative_wikilinks_and_missing_notes() {
        let idx = VaultIndex::from_sources([
            (meta("A/Plan.md", 1), "[[../B/Plan]] [[Not yet]] [[pic.png]]\n"),
            (meta("B/Plan.md", 1), "[[not yet]] [[./Plan]] [[Other/New one#x|n]]\n"),
        ]);
        assert_eq!(idx.links("A/Plan.md").outgoing[0].path.as_deref(), Some("B/Plan.md"));
        assert_eq!(idx.unresolved(), vec!["Not yet".to_string(), "Other/New one".to_string()]);
    }

    #[test]
    fn search_operators_and_sorting() {
        let idx = sample();
        let paths = |q: &str, s| idx.search(q, s, 10).into_iter().map(|h| h.path).collect::<Vec<_>>();
        assert_eq!(paths("rust", SearchSort::Relevance), vec!["Notes/Ideas.md"]);
        assert_eq!(paths("#guide", SearchSort::Title), vec!["Journal.md", "Welcome.md"]);
        assert_eq!(paths("tag:project", SearchSort::Relevance), vec!["Journal.md"]);
        assert_eq!(paths("welcome -nice", SearchSort::Relevance), vec!["Welcome.md", "Notes/Ideas.md"]);
        assert_eq!(paths("title:idea", SearchSort::Relevance), vec!["Notes/Ideas.md"]);
        assert_eq!(paths("path:notes/", SearchSort::Relevance), vec!["Notes/Ideas.md"]);
        assert_eq!(paths("\"welcome page\"", SearchSort::Relevance), vec!["Journal.md"]);
        assert_eq!(paths("welcome", SearchSort::Modified), vec!["Notes/Ideas.md", "Welcome.md", "Journal.md"]);
        let hit = &idx.search("rust", SearchSort::Relevance, 10)[0];
        assert_eq!(hit.matches[0], LineMatch { line: 1, text: "Back to [[Welcome]]. Rust ideas here.".into() });
        assert!(idx.search("   ", SearchSort::Relevance, 10).is_empty());
    }

    #[test]
    fn update_and_remove() {
        let mut idx = sample();
        idx.set_note(meta("Notes/New.md", 9), "Links [[Welcome]]");
        assert_eq!(idx.links("Welcome.md").backlinks.len(), 2);
        idx.remove("Notes");
        assert_eq!(idx.len(), 2);
        assert_eq!(idx.links("Welcome.md").backlinks.len(), 0);
    }

    #[test]
    fn builds_from_disk() {
        let dir = tempfile::tempdir().unwrap();
        notes::seed_sample(dir.path()).unwrap();
        let idx = VaultIndex::build(dir.path()).unwrap();
        assert_eq!(idx.len(), notes::SAMPLE_NOTES.len());
        assert!(!idx.links("Welcome to NoSidian.md").backlinks.is_empty());
    }

    #[test]
    fn words_in_every_script() {
        assert_eq!(count_words("Don't stop, it's 3 pm"), 5);
        assert_eq!(count_words("می\u{200c}خواهم بروم"), 2);
        assert_eq!(count_words("今天天气 is good"), 6);
        assert_eq!(count_words("ひらがな"), 4);
    }
}
