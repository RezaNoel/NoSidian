// Files that are not notes, PDFs or boards (images, music, video, CSS, ...):
// their icon in Files and a simple viewer when one is opened in a tab.
import { Match, Show, Switch, createResource } from "solid-js";
import { Dynamic } from "solid-js/web";
import { ExternalLink, File, FileArchive, FileAudio, FileCode, FileImage, FileVideo } from "lucide-solid";
import { t } from "../i18n";
import { backend } from "../backend";
import { blobUrl, fileKind } from "../lib/attachments";
import { inTauri } from "../state/backend";
import { isAndroid, isIos, isIos } from "../state/androidFolders";
import { isIos } from "../lib/platformLinks";
import { tree } from "../state/vault";
import { toast } from "../state/ui";

const CODE = /\.(css|scss|less|js|mjs|cjs|ts|tsx|jsx|json|html?|xml|ya?ml|toml|ini|txt|csv|tsv|log|sh|ps1|bat|py|rs|go|java|c|cpp|h|sql|svg|ftl)$/i;
const ARCHIVE = /\.(zip|rar|7z|tar|gz|bz2|xz)$/i;

/** Text files small enough to show as they are. */
const TEXT_LIMIT = 512 * 1024;

/** Is this path a file other than a note, PDF or board? */
export const isOtherFile = (path: string) => !/\.(md|markdown|pdf|canvas|base)$/i.test(path) && !path.startsWith("app:");

export function fileIconFor(path: string) {
  const kind = fileKind(path);
  if (kind === "image") return FileImage;
  if (kind === "audio") return FileAudio;
  if (kind === "video") return FileVideo;
  if (ARCHIVE.test(path)) return FileArchive;
  if (CODE.test(path)) return FileCode;
  return File;
}

/** Can files be handed to another app here? (Windows, macOS and Linux builds.) */
export const canOpenExternally = () => inTauri() && !isAndroid() && !isIos();

/** Open a vault file with the app the system uses for it (desktop only). */
export async function openInDefaultApp(path: string): Promise<void> {
  try {
    await backend.openExternalFile(await backend.absPath(path));
  } catch {
    toast(t("menu-failed"));
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function FileView(props: { path: string }) {
  const kind = () => fileKind(props.path);
  const size = () => tree.files?.find((f) => f.path === props.path)?.size ?? 0;
  const isText = () => CODE.test(props.path) && !/\.svg$/i.test(props.path) && size() <= TEXT_LIMIT;
  const [url] = createResource(() => (kind() ? props.path : null), (p) => blobUrl(p).catch(() => ""));
  const [text] = createResource(() => (isText() ? props.path : null), (p) => backend.fileRead(p).then((b) => new TextDecoder().decode(b)).catch(() => null));
  return (
    <div class="file-view">
      <Switch fallback={
        <div class="file-view-info">
          <Dynamic component={fileIconFor(props.path)} class="file-view-icon" aria-hidden="true" />
          <p class="muted">{t("file-no-preview")}</p>
        </div>
      }>
        <Match when={kind() === "image" && url()}>{(u) => <img class="file-view-media" src={u()} alt={props.path.split("/").pop()} />}</Match>
        <Match when={kind() === "audio" && url()}>{(u) => <audio class="file-view-audio" src={u()} controls />}</Match>
        <Match when={kind() === "video" && url()}>{(u) => <video class="file-view-media" src={u()} controls />}</Match>
        <Match when={isText() && text() != null}><pre class="file-view-text" dir="auto">{text()}</pre></Match>
      </Switch>
      <div class="file-view-bar">
        <span class="muted" dir="ltr">{props.path.split("/").pop()} · {formatSize(size())}</span>
        <Show when={canOpenExternally()}>
          <button class="btn" onClick={() => void openInDefaultApp(props.path)}><ExternalLink aria-hidden="true" /> {t("file-open-default")}</button>
        </Show>
      </div>
    </div>
  );
}
