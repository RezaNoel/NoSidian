import { FIRST, type Template } from "./note";
import { loadPrefs, msg, savePrefs } from "./shared";
import { $, words } from "./dom";

const prefs = await loadPrefs();
let timer: ReturnType<typeof setTimeout> | undefined;
const save = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void savePrefs(prefs).then(() => { $("saved").textContent = msg("saved"); setTimeout(() => { $("saved").textContent = ""; }, 1500); }), 300);
};
function list(): void {
  $("templates").replaceChildren(...prefs.templates.map((t) => {
    const el = ($<HTMLTemplateElement>("one").content.cloneNode(true) as DocumentFragment).firstElementChild!;
    words(el);
    for (const x of el.querySelectorAll<HTMLInputElement>("[name]")) {
      const k = x.name as keyof Template;
      x.value = t[k];
      x.addEventListener("input", () => { (t as unknown as Record<string, string>)[k] = x.value; save(); });
    }
    if (!t.name) el.querySelector<HTMLInputElement>("[name=name]")!.placeholder = msg("template_first");
    const remove = el.querySelector("button")!;
    remove.hidden = prefs.templates.length < 2;
    remove.addEventListener("click", () => { prefs.templates = prefs.templates.filter((x) => x !== t); save(); list(); });
    return el;
  }));
}
words();
document.title = msg("settings_title");
$<HTMLTextAreaElement>("vaults").value = prefs.vaults.join("\n");
$("vaults").addEventListener("input", (e) => { prefs.vaults = (e.target as HTMLTextAreaElement).value.split("\n").map((x) => x.trim()).filter(Boolean); if (!prefs.vaults.includes(prefs.vault)) prefs.vault = ""; save(); });
$<HTMLInputElement>("silent").checked = prefs.silent;
$("silent").addEventListener("change", (e) => { prefs.silent = (e.target as HTMLInputElement).checked; save(); });
$("more").addEventListener("click", () => { prefs.templates.push({ ...FIRST, name: msg("template_new") }); save(); list(); });
list();
