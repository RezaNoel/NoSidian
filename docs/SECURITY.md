# Security & Privacy Architecture

This document records the security audit, data-storage trace, external dependency inventory, remediated issues, and remaining risks for this fork of NoSidian.

## 1. Data Storage & Transmission Trace

| Data Type | macOS / Desktop Location | Browser Preview Location | Outbound Network Transmission |
|---|---|---|---|
| App config & language (`en`/`fa`) | `~/Library/Application Support/app.nosidian.studio/config.json` | `localStorage["nosidian.config"]` | None |
| Vault notes & workspace profile | `<vault>/*.md`, `<vault>/.nosidian/vault.json`, `<vault>/.nosidian/workspace.json` | `localStorage["nosidian.workspace.notes"]` | None |
| Custom fonts & manifest | `<app_data>/fonts/` or `~/Library/Fonts/` (explicit user confirmation) + `installed-fonts.json` | Browser `FontFace` + `localStorage["nosidian.installed.fonts"]` | None |
| Local language models (GGUF) | `<app_data>/models/<id>.gguf` + `local-models.json` | `localStorage["nosidian.local.models"]` | Opt-in HTTPS download from explicitly allowed host (`huggingface.co` / `hf.co`) only after user accepts license & download consent |
| Local chats | In-memory + local loopback runtime (`127.0.0.1` / `localhost` only) | `localStorage["nosidian.local.chat"]` | Never sent off-device (non-loopback runtime URLs are rejected) |
| Local agent audit log | Local storage | `localStorage["nosidian.agent.audit"]` | None |
| Telemetry, analytics, crash logs | Not present | Not present | None |

## 2. Audit Findings & Remediations

1. **Unconstrained Vault Paths in Tauri IPC (`src-tauri/src/commands.rs`)**:
   - *Risk*: `load_profile` and `save_profile` previously accepted any `PathBuf` from the webview without checking whether it belonged to an opened/registered vault.
   - *Fix*: Added `ensure_registered_vault()` using canonicalized path matching against `config.active_vault` / `config.recent_vaults`, plus strict path confinement in `crates/nosidian-core/src/agent.rs` blocking `..`, dotfiles, `.nosidian/`, and non-Markdown extensions.
2. **Predictable Atomic Temp File (`crates/nosidian-core/src/fsutil.rs`)**:
   - *Risk*: Fixed `*.json.tmp` sibling filename risked symlink clobbering or concurrent collisions.
   - *Fix*: Switched to UUID-suffixed sibling files opened with `OpenOptions::create_new(true)` (`O_EXCL`) and `0o600` Unix file permissions, flushed with `sync_all()` before atomic rename.
3. **Unvalidated Browser Config & CSS Variable Injection (`src/state/backend.ts`, `src/state/settings.ts`)**:
   - *Risk*: Browser fallback previously applied raw `localStorage` JSON directly to `--accent` CSS custom properties without validation.
   - *Fix*: Added `normalizeConfig()` in `src/state/security.ts` validating hex colors, clamping blur/opacity, sanitizing custom font family strings, enforcing loopback-only runtime URLs, and restricting languages strictly to `en` and `fa`.
4. **Tightened Content Security Policy & Hardened Runtime (`src-tauri/tauri.conf.json`, `src-tauri/entitlements.plist`)**:
   - *Fix*: Added `object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`, restricted `connect-src` to Tauri IPC and loopback (`127.0.0.1`, `localhost`), and configured macOS Hardened Runtime entitlements.
5. **Vulnerable Dev Dependency (`vitest@3.2.7` / `tinypool@1.1.1`)**:
   - *Risk*: `bun audit` reported 2 critical (`tinypool` prototype pollution) and 3 moderate (`@vitest/mocker`) advisories.
   - *Fix*: Upgraded `vitest` to `^5.1.2`; `bun audit` now reports **0 vulnerabilities across 192 packages**.
6. **Sanitized Error Details (`src-tauri/src/commands.rs`)**:
   - *Fix*: Avoids returning raw OS filesystem paths in IPC error details while preserving language-neutral error codes.
7. **GitHub Actions Permissions & Secret Hygiene (`.github/workflows/build.yml`)**:
   - *Fix*: Added explicit `permissions: { contents: read }`, deleted temporary Android keystore after signing, and kept macOS signing secrets strictly optional and never printed in logs.

## 3. Retained External Dependencies

To minimize external dependencies, SHA-256 hashing (FIPS 180-4), font magic-byte validation (TTF/OTF/WOFF/WOFF2), GGUF header validation, and agent confinement were implemented with **zero new runtime packages** in both Rust and TypeScript.

- **Frontend runtime**: `solid-js`, `@fluent/bundle`, `@tauri-apps/api`, `@tauri-apps/plugin-dialog` (all required by the existing Tauri + SolidJS + Fluent architecture).
- **Rust core**: `serde`, `serde_json`, `thiserror`, `uuid`, `fluent-syntax`, `tauri`, `tauri-plugin-dialog`.
- **Removed**: 12 unused locale files (`ar`, `de`, `es`, `fr`, `hi`, `it`, `ja`, `ko`, `pt-BR`, `ru`, `tr`, `zh`).

## 4. Remaining Risks & Limitations

- **Rust & macOS Binary Compilation**: The development container used during this audit is Linux Node.js-only without `rustc`/`cargo` or Xcode. Rust unit tests (`cargo test --workspace`), `cargo clippy`, and macOS `.dmg`/`.app` bundling must be verified on a macOS runner (`macos-14` in `.github/workflows/build.yml`) or local Mac before release.
- **Browser Preview Storage**: Outside the native Tauri desktop app, `localStorage` is unencrypted browser storage. Sensitive notes should be managed inside the native desktop app with FileVault enabled on macOS.
- **Model Download Execution**: In browser preview mode, the model catalog demonstrates the full consent, staging, cancellation, and SHA-256 verification workflow locally without streaming multi-gigabyte binaries into browser storage. Full multi-GB GGUF streaming downloads and native neural inference require the native desktop app + local loopback inference server (`llama-server`, Ollama, or `mlx_lm.server`).
- **Catalog Checksums**: Pinned SHA-256 values for third-party GGUF quantizations must be verified against upstream Hugging Face commit digests before tagging a production release.
