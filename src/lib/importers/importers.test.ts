// @vitest-environment jsdom
import JSZip from "jszip";
import { expect, test } from "vitest";
import { SOURCES, runImport, type InFile } from ".";
import { parseCsv } from "./csv";
import { md5 } from "./md5";
import { roamText } from "./apps";

const file = (path: string, text: string): InFile => ({ path, bytes: new TextEncoder().encode(text) });
const run = async (id: string, files: InFile[]) => {
  const r = await runImport(SOURCES.find((s) => s.id === id)!, files);
  return { ...r, text: Object.fromEntries(r.notes.map((n) => [n.path, n.text])), paths: r.files.map((f) => f.path) };
};

test("md5 and csv", () => {
  expect(md5(new TextEncoder().encode(""))).toBe("d41d8cd98f00b204e9800998ecf8427e");
  expect(md5(new TextEncoder().encode("The quick brown fox jumps over the lazy dog"))).toBe("9e107d9d372bb6826bd81d3542a419d6");
  expect(md5(new Uint8Array(64).fill(97))).toBe("014842d480b571495a4a0363793f7367");
  expect(parseCsv('a,b\n"x, ""y""","1\n2"\n')).toEqual([["a", "b"], ['x, "y"', "1\n2"]]);
  expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
});

test("a table becomes one note a row", async () => {
  const r = await run("csv", [file("Books.csv", "\uFEFFName,Author,Note\nDune,Herbert,\"a\nb\"\nDune,Other,\n")]);
  expect(r.text).toEqual({ "Books/Dune.md": "---\nName: Dune\nAuthor: Herbert\n---\n## Note\n\na\nb\n\n", "Books/Dune 2.md": "---\nName: Dune\nAuthor: Other\n---\n" });
});

test("Notion's zip: ids go, links and properties stay", async () => {
  const id = "0123456789abcdef0123456789abcdef", zip = new JSZip(), inner = new JSZip();
  inner.file(`Home ${id}.md`, `# Home\n\n[Task one](Tasks%20${id}/Task%20one%20${id}.md) ![x](Home%20${id}/pic.png) [web](https://x.org/a)\n`);
  inner.file(`Home ${id}/pic.png`, "png");
  inner.file(`Tasks ${id}/Task one ${id}.md`, "# Task one\n\nStatus: In progress\nTags: big job, home\nParent: [Home](../Home%20" + id + ".md)\n\nBody: not a property\n");
  inner.file(`Tasks ${id}.csv`, "Name,Status\nTask one,In progress\nOther,\n");
  inner.file(`Tasks ${id}_all.csv`, "Name,Status\nTask one,In progress\nOther,\n");
  zip.file("Export-Part-1.zip", await inner.generateAsync({ type: "uint8array" }));
  const r = await run("notion", [{ path: "x.zip", bytes: await zip.generateAsync({ type: "uint8array" }) }]);
  expect(Object.keys(r.text).sort()).toEqual(["Home.md", "Tasks.md", "Tasks/Task one.md"]);
  expect(r.text["Home.md"]).toBe("# Home\n\n[[Tasks/Task one]] ![[Home/pic.png]] [web](https://x.org/a)\n");
  expect(r.text["Tasks/Task one.md"]).toBe('---\nStatus: In progress\ntags: [big-job, home]\nParent: "[[Home]]"\n---\n# Task one\n\nBody: not a property\n');
  expect(r.text["Tasks.md"]).toContain("| [[Tasks/Task one]] | In progress |");
  expect(r.paths).toEqual(["Home/pic.png"]);
});

test("Evernote: tasks, files, tags and dates", async () => {
  const data = btoa("img"), hash = md5(new TextEncoder().encode("img"));
  const enex = `<?xml version="1.0"?><en-export><note><title>My/Note</title><content><![CDATA[<?xml version="1.0"?><!DOCTYPE en-note SYSTEM "x"><en-note><div>Hello <b>you</b></div><div><en-todo checked="true"/>done</div><div><en-todo checked="false"/>open</div><en-media type="image/png" hash="${hash}"/></en-note>]]></content><created>20260102T030405Z</created><tag>to read</tag><note-attributes><source-url>https://x.org</source-url></note-attributes><resource><data encoding="base64">${data}</data><mime>image/png</mime></resource></note></en-export>`;
  const r = await run("evernote", [file("Stack@@@Book.enex", enex)]);
  const text = r.text["Stack/Book/My Note.md"];
  expect(text).toContain("tags: [to-read]");
  expect(text).toMatch(/created: "?2026-01-02T/);
  expect(text).toContain("Hello **you**");
  expect(text).toContain("- [x] done\n- [ ] open");
  expect(text).toContain("![[Stack/Book/attachments/My Note.png]]");
  expect(r.paths).toEqual(["Stack/Book/attachments/My Note.png"]);
});

test("Google Keep: lists, labels, pictures; the bin stays behind", async () => {
  const r = await run("keep", [
    file("Takeout/Keep/a.json", JSON.stringify({ title: "Shop", listContent: [{ text: "milk", isChecked: true }, { text: "tea", isChecked: false }], labels: [{ name: "at home" }], attachments: [{ filePath: "p.jpeg" }], isTrashed: false, color: "RED" })),
    file("Takeout/Keep/b.json", JSON.stringify({ title: "Gone", textContent: "x", isTrashed: true })),
    file("Takeout/Keep/p.jpg", "jpg"), file("Takeout/Keep/a.html", "<p>x</p>"),
  ]);
  expect(r.text).toEqual({ "Shop.md": "---\ncolor: red\ntags: [at-home]\n---\n- [x] milk\n- [ ] tea\n\n![[attachments/p.jpg]]\n" });
  expect(r.skipped).toEqual(["Takeout/Keep/b.json"]);
});

test("Roam: outline, days and block references", async () => {
  expect(roamText("{{[[TODO]]}} see #[[big tag]] ^^hot^^ __soft__")).toBe("[ ] see #big-tag ==hot== *soft*");
  const r = await run("roam", [file("r.json", JSON.stringify([
    { title: "December 3rd, 2026", children: [{ string: "one [[A/B]]", uid: "abc_12345", children: [{ string: "two", uid: "zzz999999" }] }] },
    { title: "A/B", children: [{ string: "ref ((abc_12345)) on [[December 3rd, 2026]]", uid: "qqq999999" }] },
  ]))]);
  expect(r.text["2026-12-03.md"]).toBe("- one [[A/B]] ^abc-12345\n\t- two\n");
  expect(r.text["A/B.md"]).toBe("- ref [[2026-12-03#^abc-12345|one A/B]] on [[2026-12-03]]\n");
});

test("Logseq: properties, tasks, blocks and assets", async () => {
  const id = "11111111-2222-3333-4444-555555555555";
  const r = await run("logseq", [
    file("g/pages/Area___Topic.md", `tags:: [[big tag]], x\nalias:: T\n\n- TODO [#A] write #[[big tag]]\n  SCHEDULED: <2026-01-02 Fri>\n- target\n  id:: ${id}\n- ![p](../assets/p_1.png)\n- #+BEGIN_QUOTE\n  said\n  #+END_QUOTE\n`),
    file("g/journals/2026_12_03.md", `- see ((${id})) and {{embed ((${id}))}} [[Area/Topic]]\n`),
    file("g/assets/p_1.png", "x"), file("g/logseq/config.edn", "{}"),
  ]);
  expect(r.text["Area/Topic.md"]).toBe("---\ntags: [big-tag, x]\naliases: [T]\n---\n- [ ] 🔺 write #big-tag ⏳ 2026-01-02\n- target ^11111111\n- ![[assets/p_1.png]]\n- > [!quote]\n  > said\n");
  expect(r.text["Journals/2026-12-03.md"]).toBe("- see [[Area/Topic#^11111111|target]] and ![[Area/Topic#^11111111]] [[Area/Topic]]\n");
  expect(r.paths).toEqual(["assets/p_1.png"]);
});

test("Word files and single file web pages", async () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="r" xmlns:a="a"';
  const zip = new JSZip();
  zip.file("word/document.xml", `<w:document ${W}><w:body><w:p><w:pPr><w:pStyle w:val="H1"/></w:pPr><w:r><w:t>Top</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>bold</w:t></w:r><w:r><w:t xml:space="preserve"> text</w:t></w:r></w:p><w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>one</w:t></w:r></w:p><w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>in</w:t></w:r></w:p><w:p><w:r><w:drawing><a:blip r:embed="r1"/></w:drawing></w:r></w:p></w:body></w:document>`);
  zip.file("word/styles.xml", `<w:styles ${W}><w:style w:styleId="H1"><w:name w:val="heading 1"/></w:style></w:styles>`);
  zip.file("word/_rels/document.xml.rels", '<Relationships><Relationship Id="r1" Target="media/i.png"/></Relationships>');
  zip.file("word/media/i.png", "x");
  const mht = 'MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="B"\r\n\r\n--B\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n<html><head><title>P</title></head><body><p>caf=C3=A9 <b>x</b></p><img src=3D"a/i.png"></body></html>\r\n--B\r\nContent-Type: image/png\r\nContent-Location: file:///C:/a/i.png\r\nContent-Transfer-Encoding: base64\r\n\r\neA==\r\n--B--';
  const r = await run("onenote", [{ path: "Doc.docx", bytes: await zip.generateAsync({ type: "uint8array" }) }, file("Page.mht", mht), file("x.one", "")]);
  expect(r.text["Doc.md"]).toContain("# Top\n\n**bold** text\n\n- one\n    - in\n\n![[Doc files/i.png]]");
  expect(r.text["Page.md"]).toContain("# P\n\ncafé **x**\n\n![[Page files/i.png]]");
  expect(r.skipped).toEqual(["x.one"]);
});
