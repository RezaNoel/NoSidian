# Web version (PWA)

NoSidian also runs in the browser at https://rezanoel.ir/nosidian/app/ and can be installed from there on a phone or computer ("Install app" / "Add to Home screen").

The web version has no vault on disk. It signs in with Google and opens the vault folders that the desktop and phone apps keep in Google Drive (Settings › Sync › Google Drive), so all devices see the same notes. It can also make a new vault in Drive.

## How it works

- Build: `npm run build:web` (Vite `--mode web`, base `/nosidian/app/`, output `dist-web/`). `.env.web` sets `VITE_NOSIDIAN_WEB=1`; `VITE_GOOGLE_WEB_CLIENT_ID` comes from the environment.
- Backend: `src/backend/drive.ts` implements the same `VaultBackend` as the Rust side. A full copy of the open vault (file list, note text, edits not sent yet) is kept in IndexedDB, so a reload opens at once without signing in. Note edits are saved there and sent to Drive by the regular sync run (every few minutes, Settings › Sync), on focus, or with the cloud button; attachments, renames and deletes go to Drive right away. Search, tags and links use the JavaScript index (`memoryIndex.ts`). Note text is cached in IndexedDB by file id and checksum so a reopened vault only downloads what changed.
- Layout matches the sync engine (`src-tauri/src/sync.rs`): `NoSidian` folder (app property `nosidian=root`), one folder per vault (`nosidian=vault`, `device=Web` for vaults made here), every item below it with `nsv=<vault folder id>`. App data is in `.nosidian/<name>.json`, images in `.nosidian/assets/`. Open tabs and layout stay in the browser (like `workspace.json` on the desktop).
- A sync run first sends local edits, then fetches what other devices changed. A note edited here and elsewhere keeps the local edit.
- Sign-in: Google Identity Services token flow (`src/web/google.ts`), scope `drive.file`, no client secret. The access token (one hour) is kept in localStorage so reloads need no sign-in; after that a silent renewal is tried, and if it fails the vault still works from the local copy and the cloud button asks to sign in again.
- Offline: the service worker (`public/sw.js`) keeps the app itself; notes need a connection. The page itself is fetched from the network first (cached copy only when offline or slow), so an update shows on the next open.
- Updates: each build has new file names for its code. A page still open from the previous build that asks for a file that is gone reloads once by itself (`src/web/chunks.ts`), and a view that still fails shows a Reload button. When publishing, keep the previous build's `assets/` files next to the new ones so pages open from the old build keep working.
- Not in the web version: the system shell, the MCP bridge, Google Calendar, note history across reloads.

## Google Cloud setup (once)

In the Google Cloud project of the app, APIs & Services › Credentials › the **Web application** client:

- Authorized JavaScript origins: add `https://rezanoel.ir` (and `http://localhost:1420` for local testing).

The Drive API and the `drive.file` scope are already enabled for sync. The client id is the repository secret `GOOGLE_WEB_CLIENT_ID`.

## Publishing

The `web` workflow builds `dist-web` with the client id and uploads it as the `nosidian-web` artifact. Its files go into `public/nosidian/app/` of the website repository (RezaNoel/mywebsite), which is then built and deployed as usual.
