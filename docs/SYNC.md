# Device sync

Settings › Sync keeps a vault the same on every device. Choose one of:

- **Google Drive**: sign in with Google. NoSidian makes a visible `NoSidian/<vault>` folder in My Drive and uses the `drive.file` scope, so it can only see files it created there.
- **GitHub**: sign in with a code on github.com (device flow, no password typed in the app). NoSidian makes a private repository `nosidian-<vault>` (topic `nosidian-vault`) in the person's account; each sync run that changed something is one commit, so the repository also keeps the full history.
- **WebDAV**: any WebDAV server (Nextcloud, ownCloud, Koofr, InfiniCLOUD, a NAS). Use an app password where the server offers one.
- **Off**: the vault is a plain folder, so Syncthing, OneDrive, Dropbox or Google Drive for desktop work too if the vault folder lives inside them.

## How it works

The engine is `crates/nosidian-core/src/sync.rs` (provider independent, unit tested). The services are in `src-tauri/src/sync.rs` (Drive, WebDAV) and `src-tauri/src/github.rs`. The UI is `src/state/sync.ts` and `src/components/settings/sync.tsx`.

For every file it compares the local file, the remote file and the state at the end of the last sync (`.nosidian/sync/state.json`):

| Local | Remote | Result |
| --- | --- | --- |
| changed | unchanged | upload |
| unchanged | changed | download |
| deleted | unchanged | by default: download it again. With "Sync deletions too": delete remote (Drive bin 30 days, WebDAV `.nosidian-trash/`, GitHub history) |
| unchanged | deleted | by default: upload it again. With "Sync deletions too": move local file to `.nosidian/trash/sync-<time>/` |
| changed | deleted | upload (the edit wins) |
| deleted | changed | download (the edit wins) |
| changed | changed | notes: keep local, save the other as `Name (conflict 2026-11-28 2040 Android).md`; app data in `.nosidian/*.json` (shelf, flashcards, dashboards...): both versions are merged, keeping the items of both sides (same id: later `updatedAt` wins; same plain setting: the newer file wins), and the other copy also goes to `.nosidian/sync/conflicts/` |

What syncs: every visible file, `.nosidian/<name>.json` (flashcards, projects, people, ...) and `.nosidian/assets/`. What does not: `.nosidian/workspace.json` (open tabs), `vault.json`, history, trash, the sync folder, dot folders such as `.git` and `.obsidian`, temp files, and files above the size limit (50 MB by default).

Safety (1.3.3, after a first sync between a full PC vault and an empty phone vault trashed every PC file):
- Sync only adds and updates by default. Deletions travel only when Settings › Sync › "Sync deletions too" is on.
- The state records which cloud folder it belongs to (`remote`, e.g. `drive:<id>`). A state for another folder is ignored, and a run that ends after the folder was changed does not write its state.
- Even with deletions on, a side that holds under a tenth of the remembered files (an empty new vault, an emptied or different cloud folder) is merged with, as on a first sync: nothing is deleted.
- A run that would delete more than 25 files, or more than 5 files and a fifth of the vault, asks first. The dialog names the count on each side and lists files, and Cancel has the focus.
- "Bring back files the last sync deleted" moves the newest `.nosidian/trash/sync-*` folder back (files that exist again stay in the trash). Offline is not an error: local edits are found on the next run.

When it runs: when a vault opens, one minute after edits stop, every 5 minutes (configurable), when the app comes back to the front, and with the Sync now button or the cloud icon in the status bar.

## Google Cloud setup (once, by the maintainer)

The app uses the same desktop OAuth client as Google Calendar, compiled in from the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` repository secrets (Windows and Android builds). Nothing secret is in the source.

1. Open https://console.cloud.google.com and select the project of the Calendar client.
2. APIs & Services › Library › **Google Drive API** › Enable.
3. Google Auth Platform › Data access › Add or remove scopes › add `https://www.googleapis.com/auth/drive.file` › Update › Save.
4. Google Auth Platform › Audience: while the app is in **Testing**, only listed test users can sign in and Google expires their sign-in every 7 days. Press **Publish app** to stop the weekly sign-out. `drive.file` needs no review; Calendar's scope shows an "unverified app" notice until the app is verified, which is fine for personal use.
5. Clients: keep the existing **Desktop app** client. If it does not exist yet, create one (type Desktop app) and store its id and secret as the repository secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## GitHub setup (once, by the maintainer)

1. https://github.com/settings/applications/new: name NoSidian, homepage `https://rezanoel.ir/nosidian/`, callback URL `https://rezanoel.ir/nosidian/` (not used by the device flow, but required), tick **Enable Device Flow**, Register.
2. Copy the **Client ID** (no client secret is needed) and add it as the repository Actions **variable** (not secret) `NOSIDIAN_GITHUB_CLIENT_ID`: Settings › Secrets and variables › Actions › Variables.

How it talks to GitHub: the tree of the branch head is listed once per run; text files are sent inline in one `git/trees` request (binary files as blobs first), then one commit and a fast-forward of the branch. If another device moved the branch in between, the update is refused and the changes are simply sent again on the next run. A file's revision is its git blob id, which the app also computes locally to check downloads.

Limits: GitHub warns above 50 MB per file and refuses 100 MB, and repositories should stay under about 1 GB. The size limit setting keeps big files on the device.

The OAuth App needs the `repo` scope to make and write a private repository. The token is kept in the app config folder (`auth/github.json`) and only sent to api.github.com. If the OAuth App gives expiring tokens (GitHub's eight-hour tokens), the app keeps the refresh token too and renews the pair on its own, before it runs out or when GitHub turns it down, so one sign-in lasts; only when the refresh token itself is refused does the app show "signed out". Disconnect forgets it on the device; to revoke it, GitHub › Settings › Applications › Authorized OAuth Apps.
