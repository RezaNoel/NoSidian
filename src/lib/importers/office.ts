// Word files and .mht pages: what OneNote exports.
import { base64Bytes, latin, safeName, type InFile } from "./shared";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const kids = (n: Element, name: string) => [...n.children].filter((x) => x.localName === name);
const kid = (n: Element | undefined, name: string) => (n ? kids(n, name)[0] : undefined);
const val = (n: Element | undefined) => n?.getAttribute("w:val") ?? n?.getAttribute("val") ?? null;

/** The text, headings, lists, tables, links and pictures of a .docx as simple HTML. */
export async function docxToHtml(bytes: Uint8Array, mediaFolder: string): Promise<{ html: string; text: string; files: InFile[] }> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes);
  const xml = async (p: string) => { const s = await zip.file(p)?.async("string"); return s ? new DOMParser().parseFromString(s, "application/xml") : null; };
  const doc = await xml("word/document.xml");
  if (!doc) throw new Error("not a Word file");
  const rels = new Map([...((await xml("word/_rels/document.xml.rels"))?.getElementsByTagName("Relationship") ?? [])].map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const styles = new Map([...((await xml("word/styles.xml"))?.getElementsByTagName("w:style") ?? [])].map((s) => [s.getAttribute("w:styleId"), val(kid(s, "name")) ?? ""]));
  const numbering = await xml("word/numbering.xml");
  const abstracts = new Map([...(numbering?.getElementsByTagName("w:abstractNum") ?? [])].map((a) => [a.getAttribute("w:abstractNumId"), a]));
  const ordered = (num: string | null, level: number) => {
    const n = [...(numbering?.getElementsByTagName("w:num") ?? [])].find((x) => x.getAttribute("w:numId") === num);
    const lvl = n && kids(abstracts.get(val(kid(n, "abstractNumId"))) ?? n, "lvl")[level];
    return !!lvl && val(kid(lvl, "numFmt")) !== "bullet";
  };
  const files: InFile[] = [];
  const run = (r: Element): string => {
    let out = "";
    for (const x of r.children) {
      if (x.localName === "t") out += esc(x.textContent ?? "");
      else if (x.localName === "tab") out += " ";
      else if (x.localName === "br" || x.localName === "cr") out += "<br>";
      else if (x.localName === "drawing" || x.localName === "pict") {
        const pic = [...x.getElementsByTagName("*")].find((y) => y.localName === "blip" || y.localName === "imagedata");
        const target = rels.get(pic?.getAttribute("r:embed") ?? pic?.getAttribute("r:id") ?? "");
        if (target) { const name = target.split("/").pop()!; out += `<img src="${esc(`${mediaFolder}/${name}`)}">`; wanted.set(name, `word/${target.replace(/^\/?(word\/)?/, "")}`); }
      }
    }
    const p = kid(r, "rPr"), on = (n: string) => { const e = kid(p, n); return !!e && !/^(0|false|none)$/.test(val(e) ?? "1"); };
    if (!out.trim() || /^<img/.test(out)) return out;
    if (on("strike")) out = `<del>${out}</del>`;
    if (on("highlight")) out = `<mark>${out}</mark>`;
    if (on("i")) out = `<em>${out}</em>`;
    if (on("b")) out = `<strong>${out}</strong>`;
    return out;
  };
  const wanted = new Map<string, string>();
  const inline = (p: Element): string => [...p.children].map((x) => {
    if (x.localName === "r") return run(x);
    if (x.localName === "hyperlink") { const to = rels.get(x.getAttribute("r:id") ?? ""); const t = inline(x); return to ? `<a href="${esc(to)}">${t}</a>` : t; }
    return /^(ins|smartTag|sdt|sdtContent)$/.test(x.localName) ? inline(x) : "";
  }).join("").replace(/<\/(strong|em|del|mark)><\1>/g, "");
  const block = (body: Element): string => {
    let out = "", open: string[] = [];
    const close = (n: number) => { while (open.length > n) out += `</li></${open.pop()}>`; };
    for (const x of body.children) {
      if (x.localName === "sdt") { const c = kid(x, "sdtContent"); close(0); if (c) out += block(c); continue; }
      if (x.localName === "tbl") {
        close(0);
        out += `<table>${kids(x, "tr").map((tr, i) => `<tr>${kids(tr, "tc").map((tc) => { const t = i ? "td" : "th"; return `<${t}>${kids(tc, "p").map(inline).filter(Boolean).join("<br>")}</${t}>`; }).join("")}</tr>`).join("")}</table>`;
        continue;
      }
      if (x.localName !== "p") continue;
      const pr = kid(x, "pPr"), num = kid(pr, "numPr"), t = inline(x);
      const style = styles.get(val(kid(pr, "pStyle"))) ?? val(kid(pr, "pStyle")) ?? "";
      const head = /^heading ?(\d)/i.exec(style)?.[1] ?? (/^title$/i.test(style) ? "1" : null);
      if (num && !head) {
        const level = Number(val(kid(num, "ilvl")) ?? 0), tag = ordered(val(kid(num, "numId")), level) ? "ol" : "ul";
        if (open.length > level + 1) close(level + 1);
        if (open.length === level + 1) out += "</li><li>"; else while (open.length < level + 1) { out += `<${tag}><li>`; open.push(tag); }
        out += t;
        continue;
      }
      close(0);
      if (t) out += head ? `<h${head}>${t}</h${head}>` : `<p>${t}</p>`;
    }
    close(0);
    return out;
  };
  const html = block(doc.getElementsByTagName("w:body")[0]);
  for (const [name, path] of wanted) { const b = await zip.file(path)?.async("uint8array"); if (b) files.push({ path: `${mediaFolder}/${name}`, bytes: b }); }
  return { html, text: html.replace(/<[^>]+>/g, "\n").trim(), files };
}

/** The page and pictures of a "single file web page". */
export function mhtParts(bytes: Uint8Array, mediaFolder: string): { html: string; files: InFile[] } {
  const raw = latin(bytes);
  const boundary = /boundary="?([^"\r\n;]+)"?/i.exec(raw)?.[1];
  const parts = boundary ? raw.split(`--${boundary}`).slice(1) : [raw];
  let html = "";
  const files: InFile[] = [], byPlace: [string, string][] = [];
  for (const part of parts) {
    const at = part.search(/\r?\n\r?\n/);
    if (at < 0) continue;
    const head = part.slice(0, at).replace(/\r?\n[ \t]+/g, " "), body = part.slice(at).replace(/^\r?\n\r?\n/, "");
    const field = (n: string) => new RegExp(`^${n}:\\s*(.+)$`, "im").exec(head)?.[1].trim() ?? "";
    const type = field("Content-Type"), code = field("Content-Transfer-Encoding").toLowerCase();
    let data: Uint8Array;
    if (code === "base64") data = base64Bytes(body);
    else { const s = code === "quoted-printable" ? body.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : body; data = Uint8Array.from(s, (c) => c.charCodeAt(0)); }
    if (/^text\/html/i.test(type) && !html) {
      const charset = /charset="?([\w-]+)/i.exec(type)?.[1] ?? "utf-8";
      html = new TextDecoder(charset).decode(data);
    } else if (/^image\//i.test(type)) {
      const place = field("Content-Location"), id = field("Content-ID").replace(/[<>]/g, "");
      const ext = type.slice(6).split(/[;+ ]/)[0].replace("jpeg", "jpg");
      const own = safeName(decodeURIComponent(place.split("/").pop() || `image ${files.length + 1}`).replace(/\.\w+$/, ""), "image");
      const path = `${mediaFolder}/${own}.${ext}`;
      files.push({ path, bytes: data });
      if (place) byPlace.push([place, path], [place.split("/").slice(-2).join("/"), path], [place.split("/").pop()!, path]);
      if (id) byPlace.push([`cid:${id}`, path]);
    }
  }
  const find = new Map(byPlace.reverse());
  html = html.replace(/(<img\b[^>]*\bsrc\s*=\s*)(["'])(.*?)\2/gi, (all, a: string, q: string, src: string) => { const to = find.get(src) ?? find.get(src.split("/").pop()!); return to ? `${a}${q}${to}${q}` : all; });
  return { html, files };
}
