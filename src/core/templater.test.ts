import { describe, expect, it, vi } from "vitest";
import { compileTemplater, hasTemplater, parseTemplater, runTemplater, type TemplaterHost } from "./templater";

const host = (over: Partial<TemplaterHost> = {}): TemplaterHost => ({
  title: "2026-12-21", folder: "Journals", templatePath: "Templates/Daily.md",
  prompt: async (_q, initial) => initial || "answer",
  suggest: async () => 1,
  clipboard: async () => "clip",
  readNote: async (link) => (link === "Part" ? { path: "Templates/Part.md", text: "part <% 1 + 1 %>" } : null),
  paths: () => ["Journals/2026-12-20.md", "Templates/Part.md"],
  rename: async (_p, to) => `Journals/${to}.md`,
  createNote: async (name, folder) => `${folder}/${name}.md`,
  ...over,
});

// Reza's daily template, as written for Obsidian's Templater.
const DAILY = `<%*
// ۱. date from the title, or today
let noteDate = window.moment(tp.file.title, "YYYY-MM-DD");
if (!noteDate.isValid()) {
  noteDate = window.moment();
}

const createdDate = noteDate.format("YYYY-MM-DD");
const createdTime = window.moment().format("HH:mm");
const dayClass = noteDate.format("dddd").toLowerCase();

const birthDate = window.moment("2004-02-03", "YYYY-MM-DD");
const dayNumber = noteDate.diff(birthDate, "days") + 1;

const weekday = noteDate.format("dddd");
const monthDay = noteDate.format("MMM DD");

const newTitle = \`Day \${dayNumber} · \${weekday} · \${monthDay}\`;

tR += \`---
cssclasses: \${dayClass}
created: \${createdDate} \${createdTime}
last_modified: \${createdDate} \${createdTime}
date: \${createdDate}
aliases: ["\${createdDate}"]
---
\`;

setTimeout(async () => {
  await tp.file.rename(newTitle);
}, 100);
-%>
# <%* tR += createdDate %>
# Todo
#todo

## ✍️ یادداشت روزانه
`;

describe("templater", () => {
  it("splits tags and trims white space", () => {
    expect(hasTemplater("a <% 1 %> b")).toBe(true);
    expect(hasTemplater("a {{date}}")).toBe(false);
    expect(parseTemplater("a\n<%* x -%>\nb")).toEqual([{ kind: "text", value: "a\n" }, { kind: "exec", value: "x" }, { kind: "text", value: "b" }]);
    expect(parseTemplater("a  \n <%_ 1 _%>  \n b")).toEqual([{ kind: "text", value: "a" }, { kind: "out", value: "1" }, { kind: "text", value: "b" }]);
    expect(compileTemplater(parseTemplater("x<% 1 %>"))).toContain("tR += __str(await (1");
  });

  it("runs expressions, code, prompts, suggesters, includes and dates", async () => {
    const r = await runTemplater(
      `<%* const n = 2 -%>\n<% n * 3 %> <% tp.file.title %> <% await tp.system.prompt("Q", "def") %> <% tp.system.suggester(["a","b"], ["A","B"]) %> <% tp.file.include("[[Part]]") %> <% tp.date.now("YYYY", 0, "2020-05-01", "YYYY-MM-DD") %> <% tp.date.now("YYYY-MM-DD", 1, "2020-05-01", "YYYY-MM-DD") %> <% tp.file.cursor() %>`,
      host(),
    );
    expect(r.text).toBe("6 2026-12-21 def B part 2 2020 2020-05-02 {{cursor}}");
  });

  it("runs Reza's daily template and renames the note once it exists", async () => {
    const rename = vi.fn(async (_p: string, to: string) => `Journals/${to}.md`);
    const r = await runTemplater(DAILY, host({ rename }));
    expect(r.text).toMatch(/^---\ncssclasses: monday\ncreated: 2026-12-21 \d\d:\d\d\n/);
    expect(r.text).toContain('date: 2026-12-21\naliases: ["2026-12-21"]\n---\n# 2026-12-21\n# Todo\n#todo\n\n## ✍️ یادداشت روزانه\n');
    expect(r.title).toBeUndefined();
    r.created("Journals/2026-12-21.md");
    await new Promise((ok) => setTimeout(ok, 200));
    expect(rename).toHaveBeenCalledWith("Journals/2026-12-21.md", "Day 8358 · Monday · Dec 21", false);
  });

  it("uses a rename made while running as the new note's name", async () => {
    const r = await runTemplater(`<%* await tp.file.rename("Better name") %>x`, host());
    expect(r.title).toBe("Better name");
    const m = await runTemplater(`<%* await tp.file.move("Inbox/Moved") %><% tp.file.folder(true) %>`, host());
    expect(m).toMatchObject({ title: "Moved", folder: "Inbox", text: "Inbox" });
  });

  it("uses the note's day for today's date when one is given", async () => {
    const r = await runTemplater(
      `<% tp.date.now() %> <% tp.date.tomorrow() %> <% moment().format("YYYY-MM-DD") %> <% window.moment().format("YYYY-MM-DD") %> <% tp.file.creation_date("YYYY-MM-DD") %> <% moment("2020-01-02").format("YYYY") %> <% moment.duration(1, "day").asHours() %>`,
      host({ date: new Date(2025, 2, 4) }),
    );
    expect(r.text).toBe("2025-03-04 2025-03-05 2025-03-04 2025-03-04 2025-03-04 2020 24");
  });

  it("reports errors with the code's message", async () => {
    await expect(runTemplater("<% nope.x %>", host())).rejects.toThrow(/nope/);
  });
});
