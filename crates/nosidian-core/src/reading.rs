//! A bounded, literal Markdown reader. It never evaluates HTML or loads embeds.
#[derive(Debug, PartialEq)]
pub enum Style { Heading, Quote, Code, Body, Task }

pub fn blocks(src: &str) -> impl Iterator<Item = (Style, &str)> {
    let mut code = false;
    src.lines().filter_map(move |line| {
        let s = line.trim_start();
        if s.starts_with("```") {
            code = !code;
            return None;
        }
        if code { return Some((Style::Code, line)); }
        if let Some(rest) = s.strip_prefix("> ") { return Some((Style::Quote, rest)); }
        if let Some(rest) = s.strip_prefix("- [ ] ") { return Some((Style::Task, rest)); }
        let title = s.trim_start_matches('#');
        if (1..=6).contains(&(s.len()-title.len())) && title.starts_with(' ') {
            return Some((Style::Heading, title.trim_start()));
        }
        Some((Style::Body,line))
    })
}

#[test]
fn headings_ignore_code_blocks() {
    let lines: Vec<_> = blocks("# سلام\n```md\n# code\n```\n> quote\n- [ ] task").collect();
    assert_eq!(lines,[(Style::Heading,"سلام"),(Style::Code,"# code"),(Style::Quote,"quote"),(Style::Task,"task")]);
}
