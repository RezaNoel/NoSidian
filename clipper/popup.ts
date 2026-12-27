import { draft, frontMatter, pickTemplate, propLines, fill, type Page, type Prefs, type Template } from "./note";
import { loadPrefs, msg, readPage, savePrefs, send, toggleMarker } from "./shared";
import { $, words } from "./dom";

words();
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const prefs: Prefs = await loadPrefs();
$("state").textContent = msg("reading");
$("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());

let page: Page, t: Template;
function show(): void {
  const d = draft(t, page, prefs);
  $<HTMLInputElement>("name").value = d.name;
  $<HTMLInputElement>("folder").value = d.folder;
  $<HTMLTextAreaElement>("text").value = fill(t.body, page);
  for (const id of ["name", "folder"]) $(id).hidden = t.to === "daily";
  $("props").replaceChildren(...propLines(t.props, page).map(([k, v]) => {
    const row = document.createElement("label"), name = document.createElement("span"), value = document.createElement("input");
    name.textContent = k; value.value = v; value.dir = "auto"; value.dataset.key = k;
    row.append(name, value);
    return row;
  }));
  document.querySelector("details")!.hidden = t.to === "daily";
}
const option = (value: string, text: string) => Object.assign(document.createElement("option"), { value, textContent: text });
try {
  page = await readPage(tab.id);
  t = pickTemplate(prefs.templates, page.url);
  const pick = $<HTMLSelectElement>("template"), vault = $<HTMLSelectElement>("vault");
  pick.append(...prefs.templates.map((x, i) => option(String(i), x.name || msg("template_first"))));
  pick.value = String(prefs.templates.indexOf(t));
  pick.hidden = prefs.templates.length < 2;
  pick.addEventListener("change", () => { t = prefs.templates[Number(pick.value)]; show(); });
  vault.append(option("", msg("vault_open")), ...prefs.vaults.map((v) => option(v, v)));
  vault.value = prefs.vaults.includes(prefs.vault) ? prefs.vault : "";
  vault.hidden = !prefs.vaults.length;
  vault.addEventListener("change", () => void savePrefs({ ...prefs, vault: vault.value }));
  $("marker").addEventListener("click", () => void toggleMarker(tab.id).then(() => window.close()));
  show();
  $("state").hidden = true;
  $("form").hidden = false;
  $("add").focus();
  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const props = [...document.querySelectorAll<HTMLInputElement>("#props input")].map((x): [string, string] => [x.dataset.key!, x.value.trim()]);
    const text = $<HTMLTextAreaElement>("text").value;
    void send(tab.id, { to: t.to, vault: vault.value, folder: $<HTMLInputElement>("folder").value, name: $<HTMLInputElement>("name").value, silent: prefs.silent, text: t.to === "daily" ? text : frontMatter(props) + text }, (s) => navigator.clipboard.writeText(s)).then(() => window.close());
  });
} catch { $("state").textContent = msg("cannot"); }
