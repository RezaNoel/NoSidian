// Audio recorder, used from a note as in Obsidian (toolbar, menus, commands): records from the microphone, saves the sound in the vault
// and embeds it at the end of the note that was open when it started.
import { createRoot, createSignal } from "solid-js";
import { t } from "../i18n";
import { attachFolder, attachmentMarkdown, copyDroppedFiles } from "./dropFiles";
import { isModuleOn } from "./modules";
import { settings } from "./settings";
import { toast } from "./ui";
import { activePath, contents, ensureLoaded, markdownPaths, setContent } from "./vault";

export const recorderOn = () => isModuleOn("audio-recorder", settings);

/** Formats in order of preference, with the file ending each one gets (the ones Obsidian plays). */
const FORMATS: [string, string][] = [
  ["audio/mp4;codecs=mp4a.40.2", "m4a"], ["audio/webm;codecs=opus", "webm"], ["audio/webm", "webm"], ["audio/ogg;codecs=opus", "ogg"], ["audio/mp4", "m4a"],
];

const st = createRoot(() => {
  const [state, setState] = createSignal<"off" | "asking" | "on" | "paused" | "saving">("off");
  const [seconds, setSeconds] = createSignal(0);
  return { state, setState, seconds, setSeconds };
});
export const recorderState = st.state;
export const recordedSeconds = st.seconds;
export const isRecording = () => st.state() === "on" || st.state() === "paused";

let rec: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let chunks: Blob[] = [];
let note: string | null = null;
let ext = "webm";
let tick: ReturnType<typeof setInterval> | undefined;
let stopped: Promise<void> = Promise.resolve();

const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

function release(): void {
  clearInterval(tick);
  for (const tr of stream?.getTracks() ?? []) tr.stop();
  stream = null;
  rec = null;
  chunks = [];
}

export async function startRecording(): Promise<void> {
  if (st.state() !== "off") return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast(t("recorder-unsupported"), true); return; }
  const open = activePath();
  st.setState("asking");
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const format = FORMATS.find(([mime]) => MediaRecorder.isTypeSupported(mime));
    rec = new MediaRecorder(stream, format ? { mimeType: format[0] } : undefined);
    ext = format?.[1] ?? "webm";
  } catch (e) {
    release();
    st.setState("off");
    const name = (e as DOMException)?.name;
    toast(t(name === "NotFoundError" ? "recorder-no-mic" : name === "NotAllowedError" ? "recorder-denied" : "recorder-unsupported"), true);
    return;
  }
  note = open && /\.md$/i.test(open) ? open : null;
  chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  // The microphone was unplugged: keep what was recorded.
  stream.getAudioTracks()[0]?.addEventListener("ended", () => void stopRecording());
  st.setSeconds(0);
  tick = setInterval(() => { if (st.state() === "on") st.setSeconds((s) => s + 1); }, 1000);
  rec.start(1000);
  st.setState("on");
}

export function togglePause(): void {
  if (!rec) return;
  if (rec.state === "recording") { rec.pause(); st.setState("paused"); }
  else if (rec.state === "paused") { rec.resume(); st.setState("on"); }
}

/** Stop and throw the recording away. */
export function discardRecording(): void {
  if (!rec) return;
  rec.onstop = null;
  if (rec.state !== "inactive") rec.stop();
  release();
  st.setState("off");
}

/** One button for both: start, or stop and save. */
export const toggleRecording = (): void => void (isRecording() ? stopRecording() : startRecording());

/** Stop, save the sound and embed it. Resolves once it is saved. */
export function stopRecording(): Promise<void> {
  if (!rec || st.state() === "saving") return stopped;
  const r = rec;
  st.setState("saving");
  stopped = new Promise<void>((resolve) => {
    r.onstop = () => resolve();
    if (r.state === "inactive") resolve(); else r.stop();
  }).then(save).catch(() => toast(t("recorder-failed"), true)).finally(() => { release(); st.setState("off"); });
  return stopped;
}

async function save(): Promise<void> {
  if (!chunks.length) throw new Error("nothing recorded");
  const type = rec?.mimeType || "audio/webm";
  const file = new File([new Blob(chunks, { type })], `Recording ${stamp(new Date())}.${ext}`, { type });
  const paths = await copyDroppedFiles([file], attachFolder(), true);
  if (!paths.length) throw new Error("not saved");
  const { reloadAttachments } = await import("../lib/attachments");
  await reloadAttachments();
  const name = paths[0].split("/").pop()!;
  if (note && markdownPaths().includes(note)) {
    await ensureLoaded(note);
    const cur = contents[note] ?? "";
    setContent(note, `${cur}${cur && !cur.endsWith("\n") ? "\n" : ""}\n${await attachmentMarkdown(paths)}\n`);
  }
  toast(t("recorder-saved", { name }));
}
