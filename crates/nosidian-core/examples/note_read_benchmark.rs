use std::{collections::HashMap, fs, time::Instant};

use nosidian_core::notes::{read_many_texts, read_text};

fn main() -> std::io::Result<()> {
    let vault = tempfile::tempdir()?;
    let content = "# Benchmark note\n\n".to_string() + &"A paragraph in a Markdown note.\n".repeat(120);
    let paths: Vec<_> = (0..3000).map(|i| format!("Note {i}.md")).collect();
    for path in &paths {
        fs::write(vault.path().join(path), &content)?;
    }
    println!("Warm-cache native file reads (milliseconds, median of 9 runs)");
    for count in [650, 1500, 3000] {
        let mut serial = Vec::new();
        let mut parallel = Vec::new();
        for run in 0..10 {
            for batched in [run % 2 == 0, run % 2 != 0] {
                let start = Instant::now();
                let mut results = HashMap::new();
                for chunk in paths[..count].chunks(400) {
                    if batched {
                        results.extend(read_many_texts(vault.path(), chunk));
                    } else {
                        results.extend(chunk.iter().filter_map(|path| {
                            read_text(vault.path(), path)
                                .ok()
                                .map(|text| (path.clone(), text))
                        }));
                    }
                }
                let time_ms = start.elapsed().as_secs_f64() * 1000.0;
                assert_eq!(results.len(), count);
                assert!(results.values().all(|text| text == &content));
                if run != 0 {
                    if batched { &mut parallel } else { &mut serial }.push(time_ms);
                }
            }
        }
        serial.sort_by(f64::total_cmp);
        parallel.sort_by(f64::total_cmp);
        println!("{count} files: {:.1} before, {:.1} after", serial[4], parallel[4]);
    }
    Ok(())
}
