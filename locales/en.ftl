# NoSidian: English source catalogue.
# Every id here must exist, non-empty, in both supported locales (en, fa).

app-name = NoSidian
app-tagline = Local-first studio for knowledge, study, fonts, and private on-device AI

## Shell landmarks
shell-skip-to-content = Skip to main content
shell-ribbon-label = Tools ribbon
shell-left-sidebar-label = Workspace explorer
shell-right-sidebar-label = Privacy & context
shell-workspace-label = Workspace
shell-status-bar-label = Status bar
shell-left-sidebar-placeholder = Your local notes, quick views, and language switcher live here.
shell-right-sidebar-placeholder = On-device status, active model, and active font summary appear here.
shell-nav-heading = Studio views
shell-quick-lang = Language
shell-notes-heading = Local notes
shell-new-note = New note
shell-context-heading = On-device status
shell-context-storage = All settings, notes, fonts, and chats stay on this device.
shell-context-telemetry = Telemetry & analytics: Disabled (none included)
shell-context-active-model = Active local model
shell-context-no-model = None selected
shell-context-active-font = Active custom font
shell-context-system-font = System default
shell-context-agent = Local agent mode
shell-context-agent-off = Off (safe default)
shell-context-agent-on = Enabled (confirmation required)

## Ribbon
ribbon-dashboard = Workspace & Notes
ribbon-files = Files explorer
ribbon-search = Search
ribbon-graph = Knowledge graph
ribbon-flashcards = Flashcards
ribbon-focus = Zen Focus Studio
ribbon-fonts = Font Manager
ribbon-models = Local Models & Chat
ribbon-agent = Local Agent Mode
ribbon-privacy = Security & Privacy
ribbon-settings = Language & Appearance

## Appearance & Language panel
preview-title = Language and appearance
preview-intro = Configure English or Farsi (RTL), themes, glass surfaces, and accessibility. Every change is saved locally on your device.
preview-section-language = Language and direction
preview-section-appearance = Appearance
preview-section-accessibility = Accessibility
preview-sample-heading = Bilingual glass preview
preview-sample-body = Text on glass must stay sharp and readable in both English (LTR) and Persian (RTL).

## Fields
field-language = Interface language
field-theme = Theme
field-accent = Accent color
field-glass-blur = Glass blur
field-glass-opacity = Glass opacity
field-ambient-mesh = Animated background mesh
field-density = Density
field-radius = Corner style
field-experience = Experience level
field-screen-reader = Screen reader and accessibility mode
field-screen-reader-hint = Stronger focus outlines, spoken announcements, and reduced motion.
field-reduce-motion = Reduce motion

## Options
density-compact = Compact
density-comfortable = Comfortable
radius-sharp = Sharp
radius-balanced = Balanced
radius-soft = Soft
experience-beginner = Beginner (essential)
experience-intermediate = Intermediate
experience-advanced = Advanced (power user)
theme-obsidian-slate = Obsidian Slate
theme-midnight-carbon = Midnight Carbon
theme-nord-arctic = Nord Arctic
theme-catppuccin-mocha = Catppuccin Mocha
theme-paper-daylight = Paper Daylight
theme-warm-parchment = Warm Parchment

## Workspace Notes view
notes-title = Local workspace notes
notes-subtitle = Plain Markdown notes stored locally. The Local Agent can only read or draft edits here if you explicitly enable and approve each action.
notes-title-label = Note title
notes-path-label = File path
notes-content-label = Markdown content
notes-save = Save note
notes-delete = Delete note
notes-saved-notice = Note saved locally.
notes-empty = Select a note from the sidebar or create a new local note.

## Font Manager view
fonts-title = Font Manager
fonts-subtitle = Validate and install custom fonts for NoSidian or for your macOS user account, with live English and Farsi typography previews.
fonts-upload-heading = Add a custom font
fonts-file-label = Font file (.ttf, .otf, .woff, .woff2)
fonts-family-label = Display family name
fonts-family-placeholder = e.g. Vazirmatn or JetBrains Mono
fonts-scope-label = Installation scope
fonts-scope-app = App-only (NoSidian workspace)
fonts-scope-app-desc = Stored inside NoSidian app data and loaded locally without modifying macOS system folders. Supports TTF, OTF, WOFF, and WOFF2.
fonts-scope-macos = macOS User Fonts (~/Library/Fonts)
fonts-scope-macos-desc = Installs into your personal macOS Fonts folder without administrator privileges. Makes the font available to all apps for your user account. Supports TTF and OTF only.
fonts-install-btn = Validate and install font
fonts-sample-btn = Load sample test font (.ttf)
fonts-confirm-title = Confirm macOS User Font installation
fonts-confirm-body = Installing to ~/Library/Fonts makes this font available across all apps for your macOS user account. NoSidian records its SHA-256 fingerprint so you can safely uninstall only fonts installed by NoSidian.
fonts-confirm-target = Target path
fonts-confirm-accept = Confirm and install
fonts-confirm-cancel = Cancel
fonts-active-heading = Active typography
fonts-active-ui = Primary UI font
fonts-active-persian = Persian (Farsi) script font
fonts-specimen-heading = Bilingual live specimen
fonts-specimen-en = The quick brown fox jumps over the lazy dog — 0123456789
fonts-specimen-fa = توانا بود هر که دانا بود — فارسی راست‌به‌چپ با اعداد ۱۲۳۴۵۶۷۸۹۰
fonts-installed-heading = Fonts installed by NoSidian
fonts-installed-empty = No custom fonts installed yet. Add a font file above to validate and preview it.
fonts-remove = Remove font
fonts-apply-ui = Use for UI
fonts-apply-fa = Use for Farsi
fonts-macos-preview-note = Desktop macOS app writes directly to ~/Library/Fonts. In browser preview, App-only installation runs live and macOS system writes require the native macOS build.
fonts-status-installed = Font validated and installed locally.
fonts-status-removed = Font removed from NoSidian.

## Local Models & Chat view
models-title = Local Models & On-Device Chat
models-subtitle = Select fast, lightweight local language models and chat privately on your device.
models-privacy-banner = On-device inference only: chats and workspace notes stay on this machine. The only outbound network request is an opt-in model download from the explicitly displayed HTTPS source after you confirm license terms.
models-tab-chat = Local Chat
models-tab-catalog = Model Catalog & Downloads
models-tab-runtime = Local Runtime & Import
models-catalog-heading = Lightweight open-weight models
models-size = Download size
models-storage = Required storage
models-ram = Recommended RAM
models-license = License
models-source = Source host
models-checksum = SHA-256 integrity
models-download = Download model
models-cancel-download = Cancel download
models-select = Select for chat
models-selected = Active model
models-remove = Remove model
models-installed = Installed locally
models-confirm-title = Review model download & license
models-confirm-consent = I accept the { $license } terms and authorize downloading this model file over HTTPS from { $source }.
models-confirm-start = Verify & download
models-progress-downloading = Downloading and verifying integrity ({ $percent }%)...
models-progress-verifying = Verifying SHA-256 checksum...
models-import-heading = Import local GGUF file (offline)
models-import-desc = Already have a .gguf model on disk? Validate its GGUF header and register it without any network access.
models-import-label = Local GGUF model file
models-import-btn = Validate & register GGUF
models-runtime-heading = Local loopback inference endpoint
models-runtime-desc = Connect to a local OpenAI-compatible runtime on your Mac (such as llama-server, Ollama, or mlx_lm.server). Only loopback addresses (127.0.0.1 or localhost) are allowed so prompts never leave your device.
models-runtime-url = Loopback server URL
models-runtime-save = Save loopback endpoint
models-runtime-mode-fallback = Built-in offline workspace responder (no loopback server detected)
models-runtime-mode-loopback = Local loopback runtime configured
models-chat-placeholder = Ask a question in English or Persian...
models-chat-send = Send
models-chat-stop = Stop
models-chat-clear = Clear chat
models-chat-empty = Select an installed local model and start an on-device conversation in English or Persian.
models-chat-select-first = Install or select a local model first to start chatting.
models-chat-user-label = You

## Local Agent Mode view
agent-title = Local Agent Mode
agent-subtitle = Optional, capability-restricted assistant powered by your selected local model. Every consequential action requires explicit confirmation.
agent-enable-label = Enable Local Agent Mode
agent-enable-hint = Disabled by default. Turning this on only allows generating action plans; nothing runs until you approve.
agent-capabilities-heading = Explicit capability grants
agent-cap-read = Read notes in active workspace
agent-cap-read-desc = Allows inspecting Markdown notes inside the current workspace only.
agent-cap-write = Propose note edits or new notes
agent-cap-write-desc = Allows drafting new or updated Markdown notes in the current workspace after you inspect the preview and approve.
agent-cap-fonts = Inspect local font & appearance config
agent-cap-fonts-desc = Read-only view of NoSidian typography settings.
agent-blocked-heading = Always blocked by policy
agent-blocked-list = Arbitrary shell or terminal commands, reading files outside the active vault, modifying macOS system files, and sending data to external servers are unconditionally blocked.
agent-prompt-label = What would you like the local agent to plan?
agent-prompt-placeholder = Example: Summarize my Architecture notes and draft a macOS checklist note
agent-plan-btn = Generate action plan
agent-plan-heading = Proposed action plan (awaiting approval)
agent-plan-empty = No pending plan. Enter a request above to inspect every planned step before anything executes.
agent-approve-all = Approve & run plan
agent-approve-step = Approve step
agent-reject-plan = Reject plan
agent-stop-btn = Stop operation
agent-risk-read = Read-only
agent-risk-write = Modifies workspace
agent-audit-heading = Agent activity audit log
agent-audit-empty = No agent actions recorded yet.
agent-audit-clear = Clear log
agent-col-time = Time
agent-col-model = Model
agent-col-target = Target
agent-col-outcome = Outcome
agent-col-summary = Summary

## Security & Privacy view
privacy-title = Security, Privacy & macOS Build
privacy-subtitle = Transparent map of local storage, network boundaries, audited dependencies, and macOS packaging safeguards.
privacy-storage-heading = Where your data lives
privacy-deps-heading = Retained external dependencies
privacy-macos-heading = macOS build, signing & CI status
privacy-col-data = Data
privacy-col-desktop = macOS / Desktop Storage
privacy-col-browser = Browser Preview
privacy-col-network = Outbound Transmission
privacy-col-dep = Dependency
privacy-col-layer = Layer
privacy-col-reason = Why Retained

## Status and announcements
status-no-vault = Local workspace active
status-modules-enabled =
    { $count ->
        [one] { $count } module enabled
       *[other] { $count } modules enabled
    }
status-offline-ready = Local-first · Zero telemetry
announce-language-changed = Language changed to { $language }
announce-theme-changed = Theme changed to { $theme }
announce-setting-saved = Setting saved
action-reset-defaults = Reset to defaults

## Errors (one per core error code)
error-io = The file could not be read or written.
error-corrupt-data = A settings file was damaged and has been reset. A backup was kept.
error-invalid-vault-name = Please enter a valid vault name.
error-already-exists = A folder with this name already exists.
error-not-found = The folder could not be found.
error-not-a-folder = The selected path is not a folder.
error-path-outside-boundary = Blocked: path escapes the allowed workspace boundary.
error-invalid-font = The selected file is not a valid or supported font.
error-font-not-managed = Only fonts installed by NoSidian can be removed here.
error-untrusted-model-source = Blocked: model source or endpoint is not trusted.
error-integrity-mismatch = Integrity check failed: SHA-256 checksum did not match. Existing data was preserved.
error-confirmation-required = Explicit user confirmation is required before applying this change.
error-unknown = Something went wrong: { $detail }
