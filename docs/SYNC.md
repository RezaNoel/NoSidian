# Device sync

Settings › Sync keeps a vault the same on every device. Choose one of:

- **Google Drive**: sign in with Google. NoSidian makes a visible `NoSidian/<vault>` folder in My Drive and uses the `drive.file` scope, so it can only see files it created there.
- **WebDAV**: any WebDAV server (Nextcloud, ownCloud, Koofr, InfiniCLOUD, a NAS). Use an app password where the server offers one.
- **Off**: the vault is a plain folder, so Syncthing, OneDrive, Dropbox or Google Drive for desktop work too if the vault folder lives inside them.

## How it works

The engine is `crates/nosidian-core/src/sync.rs` (provider independent, unit tested). The services are in `src-tauri/src/sync.rs`. The UI is `src/state/sync.ts` and `src/components/settings/sync.tsx`.

For every file it compares the local file, the remote file and the state at the end of the last sync (`.nosidian/sync/state.json`):

| Local | Remote | Result |
| --- | --- | --- |
| changed | unchanged | upload |
| unchanged | changed | download |
| deleted | unchanged | delete remote (Drive bin, 30 days) |
| unchanged | deleted | move local file to `.nosidian/trash/` |
| changed | deleted | upload (the edit wins) |
| deleted | changed | download (the edit wins) |
| changed | changed | notes: keep local, save the other as `Name (conflict 2026-11-28 2040 Android).md`; app data in `.nosidian/*.json`: newer wins, the other copy goes to `.nosidian/sync/conflicts/` |

What syncs: every visible file, `.nosidian/<name>.json` (flashcards, projects, people, ...) and `.nosidian/assets/`. What does not: `.nosidian/workspace.json` (open tabs), `vault.json`, history, trash, the sync folder, dot folders such as `.git` and `.obsidian`, temp files, and files above the size limit (50 MB by default).

Safety: a run that would delete more than half of the tracked files (and more than 10) stops and asks first. Offline is not an error: local edits are found on the next run.

When it runs: when a vault opens, one minute after edits stop, every 5 minutes (configurable), when the app comes back to the front, and with the Sync now button or the cloud icon in the status bar.

## Google Cloud setup (once, by the maintainer)

The app uses the same desktop OAuth client as Google Calendar, compiled in from the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` repository secrets (Windows and Android builds). Nothing secret is in the source.

1. Open https://console.cloud.google.com and select the project of the Calendar client.
2. APIs & Services › Library › **Google Drive API** › Enable.
3. Google Auth Platform › Data access › Add or remove scopes › add `https://www.googleapis.com/auth/drive.file` › Update › Save.
4. Google Auth Platform › Audience: while the app is in **Testing**, only listed test users can sign in and Google expires their sign-in every 7 days. Press **Publish app** to stop the weekly sign-out. `drive.file` needs no review; Calendar's scope shows an "unverified app" notice until the app is verified, which is fine for personal use.
5. Clients: keep the existing **Desktop app** client. If it does not exist yet, create one (type Desktop app) and store its id and secret as the repository secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
