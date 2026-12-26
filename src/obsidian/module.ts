// What `require()` gives a plugin: Obsidian's module, CodeMirror and moment.
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as cmAutocomplete from "@codemirror/autocomplete";
import * as cmCommands from "@codemirror/commands";
import * as cmLanguage from "@codemirror/language";
import * as cmLint from "@codemirror/lint";
import * as cmSearch from "@codemirror/search";
import * as cmState from "@codemirror/state";
import * as cmView from "@codemirror/view";
import * as lezerCommon from "@lezer/common";
import * as lezerHighlight from "@lezer/highlight";
import * as lezerLr from "@lezer/lr";
import DOMPurify from "dompurify";
import moment from "moment";
import { backend } from "../backend";
import { locale } from "../i18n";
import { bytesTo64 } from "../lib/base64";
import { hexToHsl, renderTex } from "./helpers";
import { isMobile } from "../state/ui";
import * as app from "./app";
import * as base from "./base";
import { installDom, makeEl } from "./dom";
import * as editor from "./editor";
import * as files from "./files";
import { watchTooltips } from "./tooltip";
import * as ui from "./ui";
import * as values from "./values";

type Any = any;
const VERSION = "1.13.0";
const ua = navigator.userAgent;
const mobile = isMobile(), phone = mobile && Math.min(screen.width, screen.height) < 600;
const Platform = {
  isDesktop: !mobile, isMobile: mobile, isDesktopApp: !mobile, isMobileApp: mobile, isIosApp: false, isAndroidApp: mobile && /Android/i.test(ua), isPhone: phone, isTablet: mobile && !phone,
  isMacOS: /Mac/i.test(ua), isWin: /Windows/i.test(ua), isLinux: /Linux/i.test(ua) && !/Android/i.test(ua), isSafari: /AppleWebKit/i.test(ua) && !/Chrome/i.test(ua), resourcePathPrefix: "app://nosidian/", canPopoutWindow: false,
};

/** Obsidian's request without the browser's rules about other sites. */
function requestUrl(r: Any): Any {
  const q = typeof r === "string" ? { url: r } : r;
  const run = (async () => {
    const headers: Record<string, string> = { ...q.headers };
    if (q.contentType) headers["Content-Type"] = q.contentType;
    const body = q.body === undefined ? undefined : bytesTo64(typeof q.body === "string" ? new TextEncoder().encode(q.body) : new Uint8Array(q.body));
    const a = await backend.webRequest({ url: q.url, method: q.method ?? "GET", headers, body });
    const arrayBuffer = base.base64ToArrayBuffer(a.body);
    let text: string | undefined;
    const res = { status: a.status, headers: a.headers, arrayBuffer, get text() { return (text ??= new TextDecoder().decode(arrayBuffer)); }, get json() { return JSON.parse(this.text); } };
    if (a.status >= 400 && q.throw !== false) throw Object.assign(new Error(`Request failed, status ${a.status}`), { status: a.status, headers: a.headers, response: res });
    return res;
  })();
  for (const k of ["arrayBuffer", "text", "json"] as const) Object.defineProperty(run, k, { get: () => run.then((x) => x[k]) });
  return run;
}

const sanitizeHTMLToDom = (html: string): DocumentFragment => document.importNode(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true, ADD_TAGS: ["iframe"], ADD_ATTR: ["target", "allow", "allowfullscreen"] }) as unknown as DocumentFragment, true);

let turndown: ((h: string) => string) | null = null;
void import("turndown").then(({ default: T }) => { const t = new T({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", hr: "---", emDelimiter: "*" }); turndown = (h) => t.turndown(h); });
const htmlToMarkdown = (h: Any): string => { const s = typeof h === "string" ? h : h instanceof HTMLElement ? h.outerHTML : makeEl("div", undefined, (d: HTMLElement) => d.append(h.cloneNode(true))).innerHTML; return turndown?.(s) ?? makeEl("div", undefined, (d: HTMLElement) => { d.append(sanitizeHTMLToDom(s)); }).textContent; };

const { settingTabOf: _tab, startApp: _start, withEditor: _with, ...appParts } = app;
const { infoFor: _info, ...editorParts } = editor;
const { follow: _follow, ourPath: _our, ...fileParts } = files;
const { current: _current, secrets: _secrets, ...uiParts } = ui;

/** Older plugins call classes as functions, which only works with a class that lets them. */
const callable = (C: Any): Any => new Proxy(C, { apply: (target, self, args) => Reflect.construct(target, args, self?.constructor ?? target) });
const isClass = (v: unknown) => typeof v === "function" && /^class\b/.test(Function.prototype.toString.call(v));

export const obsidian: Any = Object.fromEntries(Object.entries({
  ...base, ...uiParts, ...fileParts, ...editorParts, ...values, ...appParts,
  moment, Platform, requestUrl, request: (r: Any) => requestUrl(r).text, sanitizeHTMLToDom, htmlToMarkdown,
  apiVersion: VERSION, requireApiVersion: (v: string) => VERSION.localeCompare(v, undefined, { numeric: true }) >= 0, getLanguage: () => locale().toLowerCase() || "en",
  renderMath: renderTex, finishRenderMath: async () => undefined, loadMathJax: async () => undefined,
  loadMermaid: async () => (await import("mermaid")).default, loadPdfJs: async () => (await import("../lib/pdfjs")).loadPdfjs(), loadPrism: async () => (window as Any).Prism ?? { languages: {}, highlight: (s: string) => s, highlightElement: () => undefined },
  loadPixi: async () => { throw new Error("Pixi is not available in NoSidian"); },
  editorViewField: editor.editorInfoField, PopoverState: { Showing: 0, Shown: 1, Hiding: 2, Hidden: 3 }, hexToHsl,
  SecretStorage: base.Events, RenderContext: class { hoverPopover = null; }, QueryController: class extends base.Component {}, BasesView: class extends base.Component {}, BasesEntry: class {}, BasesEntryGroup: class {}, BasesQueryResult: class {}, BasesViewConfig: class {},
  parsePropertyId: (id: string) => { const i = id.indexOf("."); return { type: id.slice(0, i), name: id.slice(i + 1) }; },
}).map(([k, v]) => [k, isClass(v) ? callable(v) : v]));

/** Parts of the computer that a plugin may ask for and that only Obsidian's desktop app has. */
export class NotHere extends Error { constructor(public part: string) { super(`This plugin needs "${part}", which only Obsidian's desktop app has`); } }
const missing = (part: string): Any => new Proxy(function missing() { /* never called */ } as Any, {
  get: (o, k) => { if (k === "prototype" || k === "length" || k === "name") return o[k]; if (k === "then" || typeof k === "symbol" || k === "__esModule") return undefined; if (k === "default" || k === "promises") return missing(part); return missing(`${part}.${String(k)}`); },
  apply: () => { throw new NotHere(part); }, construct: () => { throw new NotHere(part); },
});
/** The parts of Node that need no computer around them. */
const util: Any = {
  promisify: (f: Any) => (...a: Any[]) => new Promise((ok, no) => f(...a, (e: unknown, v: unknown) => (e ? no(e) : ok(v)))), inherits: (c: Any, p: Any) => { Object.setPrototypeOf(c.prototype, p.prototype); Object.setPrototypeOf(c, p); },
  inspect: (x: unknown) => { try { return typeof x === "string" ? x : JSON.stringify(x); } catch { return String(x); } }, format: (...a: unknown[]) => a.map((x) => util.inspect(x)).join(" "), deprecate: (f: Any) => f, debuglog: () => () => undefined,
  isDeepStrictEqual: (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b), types: {}, TextEncoder, TextDecoder,
};
class EventEmitter {
  private heard = new Map<string, Any[]>();
  on(k: string, f: Any): this { this.heard.set(k, [...(this.heard.get(k) ?? []), f]); return this; }
  addListener(k: string, f: Any): this { return this.on(k, f); }
  once(k: string, f: Any): this { const g = (...a: Any[]) => { this.off(k, g); f(...a); }; return this.on(k, g); }
  off(k: string, f: Any): this { this.heard.set(k, (this.heard.get(k) ?? []).filter((x) => x !== f)); return this; }
  removeListener(k: string, f: Any): this { return this.off(k, f); }
  removeAllListeners(k?: string): this { if (k) this.heard.delete(k); else this.heard.clear(); return this; }
  emit(k: string, ...a: Any[]): boolean { const l = this.heard.get(k) ?? []; for (const f of l) f.apply(this, a); return l.length > 0; }
  listeners(k: string): Any[] { return this.heard.get(k) ?? []; }
  listenerCount(k: string): number { return this.listeners(k).length; }
  setMaxListeners(): this { return this; }
}
const events = Object.assign(EventEmitter, { EventEmitter, default: EventEmitter });
const os = { EOL: "\n", platform: () => (Platform.isWin ? "win32" : Platform.isMacOS ? "darwin" : "linux"), type: () => (Platform.isWin ? "Windows_NT" : Platform.isMacOS ? "Darwin" : "Linux"), arch: () => "x64", homedir: () => "/", tmpdir: () => "/tmp", hostname: () => "localhost", release: () => "", cpus: () => [], userInfo: () => ({ username: "" }) };
const electron: Any = new Proxy({ shell: { openExternal: (u: string) => backend.openUrl(u), openPath: async () => "", showItemInFolder: () => undefined }, clipboard: { writeText: (x: string) => void navigator.clipboard.writeText(x), readText: () => "" }, ipcRenderer: { on: () => undefined, send: () => undefined, invoke: async () => undefined, removeListener: () => undefined }, webFrame: { getZoomLevel: () => 0, getZoomFactor: () => 1, setZoomLevel: () => undefined } } as Any, { get: (o, k) => (k in o || typeof k === "symbol" || k === "__esModule" || k === "then" ? o[k] : missing(`electron.${String(k)}`)) });
const parts = (p: string) => p.replace(/\\/g, "/");
const pathModule: Any = {
  sep: "/", delimiter: ":", normalize: (p: string) => pathModule.join(p),
  join: (...a: string[]) => { const out: string[] = []; const s = parts(a.filter(Boolean).join("/")); for (const x of s.split("/")) { if (x === "..") out.pop(); else if (x && x !== ".") out.push(x); } return (s.startsWith("/") ? "/" : "") + out.join("/") || "."; },
  resolve: (...a: string[]) => pathModule.join(...a), basename: (p: string, ext = "") => { const b = parts(p).split("/").pop()!; return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; },
  dirname: (p: string) => parts(p).split("/").slice(0, -1).join("/") || ".", extname: (p: string) => /(?!^)\.[^./]*$/.exec(pathModule.basename(p))?.[0] ?? "", isAbsolute: (p: string) => /^(\/|[a-z]:)/i.test(p),
  relative: (a: string, b: string) => (b.startsWith(`${a}/`) ? b.slice(a.length + 1) : b), parse: (p: string) => { const base = pathModule.basename(p), ext = pathModule.extname(p); return { root: "", dir: pathModule.dirname(p), base, ext, name: ext ? base.slice(0, -ext.length) : base }; },
};
pathModule.posix = pathModule;

// Obsidian's build of CodeMirror marks its Markdown with class names; the marks are looked for, and found on nothing here.
const language = { ...cmLanguage, tokenClassNodeProp: new lezerCommon.NodeProp<string>(), lineClassNodeProp: new lezerCommon.NodeProp<string>() };
const MODULES: Record<string, Any> = {
  obsidian, moment, path: pathModule, util, events, os, electron, url: { URL, URLSearchParams, pathToFileURL: (p: string) => new URL(`file:///${parts(p).replace(/^\//, "")}`), fileURLToPath: (u: string) => decodeURIComponent(new URL(u).pathname) },
  "@codemirror/autocomplete": cmAutocomplete, "@codemirror/commands": cmCommands, "@codemirror/language": language, "@codemirror/lint": cmLint, "@codemirror/search": cmSearch, "@codemirror/state": cmState, "@codemirror/view": cmView,
  // Names from before CodeMirror 6 was final.
  "@codemirror/text": cmState, "@codemirror/rangeset": cmState, "@codemirror/history": cmCommands, "@codemirror/fold": cmLanguage, "@codemirror/gutter": cmView, "@codemirror/stream-parser": cmLanguage, "@codemirror/highlight": { ...lezerHighlight, ...cmLanguage }, "@codemirror/matchbrackets": cmLanguage, "@codemirror/closebrackets": cmAutocomplete, "@codemirror/tooltip": cmView, "@codemirror/panel": cmView,
  "@lezer/common": lezerCommon, "@lezer/highlight": lezerHighlight, "@lezer/lr": lezerLr,
};
export function requireFor(asked: Set<string>): (name: string) => Any {
  return (name) => {
    const n = name.replace(/^node:/, "");
    if (n in MODULES) return MODULES[n];
    asked.add(n);
    return missing(n);
  };
}

let ready = false;
/** Set up what plugins expect of the window itself; done once. */
export function prepareWindow(): void {
  if (ready) return;
  ready = true;
  installDom();
  watchTooltips();
  const w = window as Any;
  w.moment ??= moment;
  w.global ??= window;
  w.CodeMirrorAdapter ??= { commands: {} };
  // The editor from before version 6, which some plugins still add colours for code to.
  w.CodeMirror ??= new Proxy({ modes: {}, mimeModes: {} } as Any, { get: (o, k) => (k in o ? o[k] : () => ({ startState: () => ({}), token: (st: Any) => { st?.skipToEnd?.(); return null; } })) });
  w.process ??= { env: {}, platform: Platform.isWin ? "win32" : Platform.isMacOS ? "darwin" : "linux", versions: {}, cwd: () => "/", nextTick: (f: Any, ...a: Any[]) => queueMicrotask(() => f(...a)) };
}
