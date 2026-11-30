# NoSidian (Local-First macOS & Bilingual Fork)

A local-first studio for knowledge management, custom typography, private on-device language models, and user-approved local agent workflows. Built with **Tauri 2** (Rust core) and **TypeScript + SolidJS**.

## Key Features

- **English & Farsi (Persian) Only**: Full bilingual UI with automatic RTL layout (`dir="rtl"`), Persian typography stack, and Unicode bidi isolation for paths, numbers, and hashes.
- **Zero Telemetry & Local-First Storage**: Settings, Markdown notes, installed fonts, local model manifests, chats, and agent audit logs stay on your device. No analytics or crash reporting are included.
- **macOS Packaging & CI**: Configured for macOS 12.0+ Universal (`.dmg` and `.app`) bundles with Hardened Runtime entitlements (`src-tauri/entitlements.plist`) and native `macos-14` GitHub Actions verification.
- **Font Manager**:
  - Validates `.ttf`, `.otf`, `.woff`, and `.woff2` binary magic headers and size bounds before loading.
  - Supports **App-only** installation (no OS changes) or **macOS User Fonts (`~/Library/Fonts`)** (`.ttf`/`.otf` only, no admin privileges required) after explicit permission disclosure and confirmation.
  - Tracks SHA-256 fingerprints so NoSidian only removes fonts installed by NoSidian.
- **Local Models & On-Device Chat**:
  - Curated lightweight open-weight models (Gemma 3 1B/4B, Gemma 2 2B, Qwen 2.5 1.5B, SmolLM2 1.7B) with pre-download size, required storage, RAM, license (including Gemma Terms of Use), HTTPS source host, and SHA-256 checksum disclosure.
  - Supports offline `.gguf` import, download cancellation without corrupting installed models, and loopback-only (`127.0.0.1` / `localhost`) local inference servers (`llama-server`, Ollama, `mlx_lm.server`).
- **Local Agent Mode (Optional, Off by Default)**:
  - Granular per-capability grants (read workspace notes, propose note edits, inspect typography config).
  - Unconditionally blocks arbitrary shell commands, paths outside the active vault, macOS system changes, and external uploads.
  - Shows a full action plan with content previews before execution, supports immediate stop, and records an inspectable activity audit log.

## Layout

| Path | Purpose |
|---|---|
| `crates/nosidian-core` | Pure Rust vault, config, atomic I/O, FIPS 180-4 SHA-256, font validation, model integrity, and confined agent guards |
| `crates/nosidian-i18n` | Strict EN/FA Fluent locale completeness verification |
| `src-tauri` | Tauri 2 desktop app, hardened IPC commands, CSP, and macOS Hardened Runtime entitlements |
| `src` | SolidJS + TypeScript UI (Shell, Workspace Notes, Font Manager, Local Models & Chat, Local Agent, Security Center) |
| `locales` | `en.ftl`, `fa.ftl`, and `languages.json` (English and Farsi only) |
| `docs/SECURITY.md` | Security audit findings, data flow trace, retained dependencies, and remaining risks |

## Development

```bash
npm install
npm run dev             # Web UI on http://localhost:3000 (localStorage fallback)
npm run tauri dev       # Native desktop app (macOS / Linux / Windows)
```

### macOS Local Build & Verification

On macOS 12+ with Xcode Command Line Tools and Rust 1.80+:

```bash
npm ci
npm run i18n:check && npm run typecheck && npm test && npm run build
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npx tauri build --target universal-apple-darwin --bundles dmg,app
```

To run neural GGUF weights locally on Apple Silicon, start a loopback server such as:

```bash
llama-server -m ~/Library/Application\ Support/app.nosidian.studio/models/gemma-3-1b-it-q4km.gguf --host 127.0.0.1 --port 8080
```

Then verify `http://127.0.0.1:8080/v1` in **Local Models & Chat → Local Runtime & Import**.

## Adding a UI String

1. Add `my-key = Text` to `locales/en.ftl`.
2. Add the idiomatic Farsi translation to `locales/fa.ftl`.
3. Run `npm run i18n:gen` to update typed keys in `src/i18n/keys.gen.ts`.

## Release Builds & Signing

`.github/workflows/build.yml` runs checks on both `ubuntu-24.04` and `macos-14` on every push and pull request. On `v*` tags or manual `workflow_dispatch`, it builds:

- **macOS Universal (`.dmg` and `.app`)**: Unsigned test bundle by default. For signed & notarized releases, configure `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, and `APPLE_TEAM_ID` as GitHub repository secrets. Secrets are never echoed to logs or committed.
- **Windows (`.exe`)** and **Android (`.apk`)**: Preserved from upstream workflow.

## Security & Privacy

See [`docs/SECURITY.md`](docs/SECURITY.md) for the complete data-flow map, audit findings, fixes, retained dependencies, and known limitations.

## License & Upstream Attribution

Licensed under the **MIT License** (see [`LICENSE`](LICENSE)). Forked from [RezaNoel/NoSidian](https://github.com/RezaNoel/NoSidian). Work in this fork stays on fork branches; upstream pull requests should only be opened after explicit authorization and review.
