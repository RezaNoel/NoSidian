import { t } from "../../i18n";

const DATA_MAP = [
  {
    category: "App settings & language (EN/FA)",
    desktopPath: "~/Library/Application Support/app.nosidian.studio/config.json",
    browserPath: "localStorage (nosidian.config)",
    network: "Never transmitted",
  },
  {
    category: "Vault notes & workspace profile",
    desktopPath: "<vault>/*.md & <vault>/.nosidian/workspace.json",
    browserPath: "localStorage (nosidian.workspace.notes)",
    network: "Never transmitted",
  },
  {
    category: "Installed fonts & manifest",
    desktopPath: "app_data_dir/fonts/ or ~/Library/Fonts (explicit confirmation)",
    browserPath: "Memory FontFace + localStorage manifest",
    network: "Never transmitted",
  },
  {
    category: "Local models (GGUF)",
    desktopPath: "app_data_dir/models/<id>.gguf + local-models.json",
    browserPath: "localStorage registry + offline GGUF header verification",
    network: "Opt-in HTTPS download from huggingface.co only after user consent",
  },
  {
    category: "Local chats & agent audit log",
    desktopPath: "Local app data + loopback runtime (127.0.0.1 / localhost only)",
    browserPath: "localStorage (nosidian.local.chat, nosidian.agent.audit)",
    network: "Never leaves device (non-loopback hosts blocked)",
  },
  {
    category: "Telemetry, analytics & crash reports",
    desktopPath: "Not implemented",
    browserPath: "Not implemented",
    network: "Zero telemetry by design",
  },
];

const RETAINED_DEPS = [
  { name: "solid-js", scope: "Frontend runtime", reason: "Reactive UI framework used by the original repository." },
  { name: "@fluent/bundle", scope: "Frontend runtime", reason: "Mozilla Fluent i18n formatting & Unicode bidi isolation for English and Farsi (RTL)." },
  { name: "@tauri-apps/api & plugin-dialog", scope: "Desktop bridge", reason: "Local IPC and native macOS/desktop file pickers." },
  { name: "serde, serde_json, thiserror, uuid", scope: "Rust core", reason: "Typed local JSON persistence and atomic temp file naming; SHA-256 and font/GGUF validation use zero extra crates." },
  { name: "fluent-syntax", scope: "Rust i18n test", reason: "Compile-time verification that locales/en.ftl and locales/fa.ftl stay in strict sync." },
];

export function PrivacySecurityView() {
  return (
    <div class="view-stack">
      <header class="view-header">
        <h1>{t("privacy-title")}</h1>
        <p>{t("privacy-subtitle")}</p>
      </header>

      <section class="glass view-section" aria-labelledby="priv-storage-h">
        <h2 id="priv-storage-h">{t("privacy-storage-heading")}</h2>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>{t("privacy-col-data")}</th>
                <th>{t("privacy-col-desktop")}</th>
                <th>{t("privacy-col-browser")}</th>
                <th>{t("privacy-col-network")}</th>
              </tr>
            </thead>
            <tbody>
              {DATA_MAP.map((row) => (
                <tr>
                  <td><strong>{row.category}</strong></td>
                  <td class="mono-ltr">{row.desktopPath}</td>
                  <td class="mono-ltr">{row.browserPath}</td>
                  <td>{row.network}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section class="glass view-section" aria-labelledby="priv-deps-h">
        <h2 id="priv-deps-h">{t("privacy-deps-heading")}</h2>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>{t("privacy-col-dep")}</th>
                <th>{t("privacy-col-layer")}</th>
                <th>{t("privacy-col-reason")}</th>
              </tr>
            </thead>
            <tbody>
              {RETAINED_DEPS.map((d) => (
                <tr>
                  <td class="mono-ltr"><strong>{d.name}</strong></td>
                  <td>{d.scope}</td>
                  <td>{d.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section class="glass view-section" aria-labelledby="priv-macos-h">
        <h2 id="priv-macos-h">{t("privacy-macos-heading")}</h2>
        <div class="notice">
          <p style={{ margin: "0 0 8px" }}>
            <strong>Hardened Runtime &amp; CSP:</strong> <span class="mono-ltr">src-tauri/tauri.conf.json</span> configures
            macOS 12.0+ universal <span class="mono-ltr">.dmg</span> and <span class="mono-ltr">.app</span> bundles with
            <span class="mono-ltr"> src-tauri/entitlements.plist</span> and a strict Content Security Policy restricting
            webview network connections to IPC and loopback (<span class="mono-ltr">127.0.0.1</span> / <span class="mono-ltr">localhost</span>).
          </p>
          <p style={{ margin: 0 }}>
            <strong>GitHub Actions CI:</strong> <span class="mono-ltr">.github/workflows/build.yml</span> runs native checks on
            <span class="mono-ltr"> macos-14</span> and builds universal macOS release bundles on <span class="mono-ltr">v*</span> tags or
            manual dispatch. Apple Developer signing secrets are optional, read strictly from GitHub Secrets, and never echoed to logs.
          </p>
        </div>
      </section>
    </div>
  );
}
