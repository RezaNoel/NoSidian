//! Build a synthetic index and keep it live for process-level memory sampling.
use nosidian_core::{index::VaultIndex, notes::{EntryKind, NoteMeta}};
use std::{hint::black_box, time::{Duration, Instant}};

fn main() {
    let count = std::env::args().nth(1).unwrap_or_else(|| "700".into()).parse::<usize>().unwrap();
    let body = "# Note / یادداشت\nسلام دنیا [[link]] text for search\n- [ ] یک کار\n".repeat(32);
    let input = (0..count).map(|n| (
        NoteMeta {
            path: format!("folder/{n}.md"),
            kind: EntryKind::Markdown,
            size: body.len() as u64,
            modified: n as u64,
            created: n as u64,
        },
        body.as_str(),
    ));
    let start = Instant::now();
    let index = VaultIndex::from_sources(input);
    println!("{} notes indexed in {} ms", index.len(), start.elapsed().as_millis());
    std::thread::sleep(Duration::from_secs(4));
    black_box(&index);
}
