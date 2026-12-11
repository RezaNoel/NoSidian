import { backend } from "../../backend";
// The people network: everyone in the People folder, with a profile per
// person (photo, contact details, socials, traits, places, connections) and
// everything in the vault that points at them: notes that link to them and
// books or films they recommended. Edits go straight to the person's note.
import { For, Show, createEffect, createMemo, createSignal, createUniqueId, onCleanup, type JSX } from "solid-js";
import { Portal } from "solid-js/web";
import { ArrowLeft, AtSign, BookOpen, Camera, ChevronRight, Clapperboard, ExternalLink, FileText, Globe, Mail, MapPin, Phone, Plus, Search, Sparkles, UserPlus, Users, X, Contact, RefreshCw, Briefcase } from "lucide-solid";
import { Modal } from "../Modal";
import { inTauri } from "../../state/backend";
import { isAndroid } from "../../state/androidFolders";
import type { ContactDirection } from "../../core/contacts";
import type { ContactProgress, ContactSyncResult } from "../../state/contacts";
import { parseFrontmatter } from "../../core/markdown";
import { t, type MessageKey } from "../../i18n";
import { backlinks } from "../../lib/links";
import { resolveLink } from "../../lib/markdown";
import { copyDroppedFiles } from "../../state/dropFiles";
import { media, openMediaEntry } from "../../state/media";
import { PERSON_FIELDS, createPerson, linkTo, peoplePaths, recentPeople, personFrontmatter, readPerson, type Person, type PersonField } from "../../state/people";
import { pref } from "../../state/prefs";
import { askText, toast } from "../../state/ui";
import { contents, ensureLoaded, markdownPaths, openNote, setContent } from "../../state/vault";
import { Avatar } from "./Avatar";
import { cropImage, pickAndCropImage } from "../ImageCropper";
import { DatePicker } from "../DatePicker";
import { mapUrl, telUrl } from "../../lib/platformLinks";
import "./people.css";

const SOCIAL: Partial<Record<PersonField, (v: string) => string>> = {
  phone: telUrl,
  email: (v) => `mailto:${v.trim()}`,
  address: mapUrl,
  city: mapUrl,
  website: (v) => (/^https?:/i.test(v) ? v : `https://${v}`),
  instagram: (v) => `https://instagram.com/${v.replace(/^@/, "")}`,
  telegram: (v) => `https://t.me/${v.replace(/^@/, "")}`,
  whatsapp: (v) => `https://wa.me/${v.replace(/\D/g, "")}`,
  x: (v) => `https://x.com/${v.replace(/^@/, "")}`,
  linkedin: (v) => `https://linkedin.com/in/${v.replace(/^@/, "")}`,
  github: (v) => `https://github.com/${v.replace(/^@/, "")}`,
  youtube: (v) => `https://www.youtube.com/${v.startsWith("@") ? v : `@${v}`}`,
};
const urlOf = (f: PersonField, v: string) => (/^https?:/i.test(v.trim()) && f !== "phone" && f !== "email" ? v.trim() : SOCIAL[f]?.(v.trim()));
const nameOf = (p: string) => p.split("/").pop()!.replace(/\.md$/i, "");

function fieldIcon(f: PersonField) {
  if (f === "phone" || f === "whatsapp") return <Phone aria-hidden="true" />;
  if (f === "email") return <Mail aria-hidden="true" />;
  if (f === "address" || f === "city") return <MapPin aria-hidden="true" />;
  if (f === "website" || f === "linkedin" || f === "github" || f === "youtube") return <Globe aria-hidden="true" />;
  if (f === "instagram" || f === "telegram" || f === "x") return <AtSign aria-hidden="true" />;
  if (f === "work" || f === "title") return <Briefcase aria-hidden="true" />;
  return <Sparkles aria-hidden="true" />;
}

const EXTRA_KEYS = ["other-phones", "other-emails", "other-websites", "messengers", "relatives", "dates"] as const;

function patchPerson(path: string, patch: Record<string, string | string[]>) {
  setContent(path, personFrontmatter(contents[path] ?? "", patch));
}

/**
 * Pick a photo (or adjust the current one) in the cropper, save the cropped
 * square in the people attachments folder and return its vault path.
 */
async function pickPhoto(current: string | undefined, name: string): Promise<string | null> {
  const file = current
    ? await cropImage({ src: current, aspect: 1, round: true, title: t("people-photo"), name })
    : await pickAndCropImage({ aspect: 1, round: true, title: t("people-photo"), name });
  if (!file) return null;
  const folder = pref("attachmentFolder").trim().replace(/^\/+|\/+$/g, "");
  const [path] = await copyDroppedFiles([file], `${folder ? `${folder}/` : ""}attachments/people`, true);
  return path ?? null;
}

/** Chips with an add box; used for traits, places and connections. */
function ChipList(props: { items: string[]; label: string; onRemove: (x: string) => void; onAdd: (x: string) => void; render?: (x: string) => any; options?: string[]; option?: (x: string) => any }) {
  const [v, setV] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [hi, setHi] = createSignal(0);
  // Never add the same item twice (Enter and leaving the field can both fire, or the item is already there).
  let last = { x: "", at: 0 };
  const add = (x = v().trim()) => {
    setV(""); setHi(0);
    if (!x) return;
    const now = performance.now();
    if (last.x === x && now - last.at < 800) return;
    last = { x, at: now };
    if (props.items.some((y) => nameOf(y).toLowerCase() === x.toLowerCase() || y.toLowerCase() === x.toLowerCase())) return;
    props.onAdd(x);
  };
  // Themed suggestion list (no browser datalist): every option, filtered as you type.
  const matches = createMemo(() => {
    if (!props.options) return [];
    const q = v().trim().toLowerCase();
    const have = new Set(props.items.map((x) => nameOf(x).toLowerCase()));
    return props.options.filter((o) => !have.has(o.toLowerCase()) && (!q || o.toLowerCase().includes(q))).slice(0, 50);
  });
  const key = (e: KeyboardEvent) => {
    const n = matches().length;
    if (!open() || !n) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((i) => (i + 1) % n); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => (i - 1 + n) % n); }
    else if (e.key === "Enter" && v().trim() === "" ) { e.preventDefault(); add(matches()[hi()]); }
    else if (e.key === "Enter" && matches()[hi()]?.toLowerCase().includes(v().trim().toLowerCase())) { e.preventDefault(); add(matches()[hi()]); }
    else if (e.key === "Escape") { setOpen(false); }
  };
  return (
    <div class="person-chips">
      <For each={props.items}>{(x) => (
        <span class="chip person-chip">{props.render ? props.render(x) : <span dir="auto">{x}</span>}
          <button class="icon-btn xs" aria-label={t("action-delete")} onClick={() => props.onRemove(x)}><X /></button>
        </span>
      )}</For>
      <form class="person-chip-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input class="input sm" dir="auto" placeholder={props.label} aria-label={props.label} value={v()} autocomplete="off"
          role={props.options ? "combobox" : undefined} aria-expanded={props.options ? open() : undefined}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={key}
          onInput={(e) => { setV(e.currentTarget.value); setHi(0); setOpen(true); }}
          onBlur={() => { setOpen(false); if (!props.options) add(); }} />
        <Show when={props.options && open() && matches().length}>
          <ul class="person-suggest" role="listbox">
            <For each={matches()}>{(o, i) => (
              <li role="option" aria-selected={i() === hi()} classList={{ hi: i() === hi() }}
                onMouseDown={(e) => { e.preventDefault(); add(o); }} onMouseEnter={() => setHi(i())}>
                {props.option ? props.option(o) : <span dir="auto">{o}</span>}
              </li>
            )}</For>
          </ul>
        </Show>
      </form>
    </div>
  );
}

/**
 * "Link a person": a button that opens a themed list with a search box. "New
 * person" comes first; without a search only the five people added last are
 * listed, and typing searches everyone. Works with mouse, touch and keyboard.
 */
export function PersonPicker(props: { exclude: string[]; onPick: (name: string) => void; label?: string; icon?: JSX.Element; class?: string }) {
  const [open, setOpen] = createSignal(false);
  const [q, setQ] = createSignal("");
  const [hi, setHi] = createSignal(0);
  const listId = createUniqueId();
  let box!: HTMLDivElement;
  let field: HTMLInputElement | undefined;
  const list = createMemo(() => {
    const s = q().trim().toLowerCase();
    if (!s) return recentPeople(5, props.exclude);
    const skip = new Set(props.exclude);
    return peoplePaths().filter((p) => !skip.has(p) && nameOf(p).toLowerCase().includes(s));
  });
  const exact = () => peoplePaths().some((p) => nameOf(p).toLowerCase() === q().trim().toLowerCase());
  // First row: make a new person (the typed name, or ask for one).
  const options = () => [...(!exact() ? [{ name: q().trim(), path: null as string | null }] : []), ...list().map((p) => ({ name: nameOf(p), path: p as string | null }))];
  const close = () => { setOpen(false); btn.focus(); };
  const choose = async (name: string) => {
    close();
    const n = name || (await askText(t("media-person-new"), "", t("action-add")))?.trim() || "";
    if (n) props.onPick(n);
    setQ(""); setHi(0);
  };
  let pop: HTMLDivElement | undefined;
  const onDoc = (e: PointerEvent) => { if (!box.contains(e.target as Node) && !pop?.contains(e.target as Node)) setOpen(false); };
  createEffect(() => {
    if (open()) { document.addEventListener("pointerdown", onDoc, true); queueMicrotask(() => field?.focus()); }
    else document.removeEventListener("pointerdown", onDoc, true);
  });
  onCleanup(() => document.removeEventListener("pointerdown", onDoc, true));
  const key = (e: KeyboardEvent) => {
    const n = options().length;
    if (e.key === "ArrowDown" && n) { e.preventDefault(); setHi((i) => (i + 1) % n); }
    else if (e.key === "ArrowUp" && n) { e.preventDefault(); setHi((i) => (i - 1 + n) % n); }
    else if (e.key === "Enter") { e.preventDefault(); const o = options()[hi()]; if (o) void choose(o.name); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  };
  // The list floats over the page (never clipped by a scrolling panel), below the
  // button or above it when there is no room below.
  let btn!: HTMLButtonElement;
  const [pos, setPos] = createSignal<Record<string, string>>({});
  const place = () => {
    const r = btn.getBoundingClientRect();
    const w = Math.min(360, window.innerWidth - 24);
    const left = Math.max(12, Math.min(getComputedStyle(btn).direction === "rtl" ? r.right - w : r.left, window.innerWidth - w - 12));
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const below = bottom - r.bottom;
    const above = r.top - top;
    setPos(below >= 300 || below >= above
      ? { left: `${left}px`, top: `${r.bottom + 4}px`, width: `${w}px`, "max-height": `${Math.max(0, below - 16)}px` }
      : { left: `${left}px`, bottom: `${window.innerHeight - r.top + 4}px`, width: `${w}px`, "max-height": `${Math.max(0, above - 16)}px` });
  };
  createEffect(() => {
    if (!open()) return;
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    onCleanup(() => { window.removeEventListener("resize", place); window.visualViewport?.removeEventListener("resize", place); });
  });
  createEffect(() => {
    const id = `${listId}-${hi()}`;
    if (open()) queueMicrotask(() => document.getElementById(id)?.scrollIntoView({ block: "nearest" }));
  });
  return (
    <div class="person-picker" ref={box}>
      <button ref={btn} type="button" class={props.class ?? "btn sm"} aria-haspopup="dialog" aria-expanded={open()} onClick={() => { place(); setOpen(!open()); }}>{props.icon ?? <UserPlus />}<span dir="auto">{props.label ?? t("people-add-connection")}</span></button>
      <Show when={open()}>
        <Portal><div class="person-suggest person-picker-pop" style={pos()} ref={(el) => { pop = el; }} role="dialog" aria-label={props.label ?? t("people-add-connection")}>
          <div class="person-picker-head">
            <strong>{props.label ?? t("people-add-connection")}</strong>
            <button type="button" class="icon-btn sm" aria-label={t("action-close")} onClick={close}><X aria-hidden="true" /></button>
          </div>
          <label class="search-field"><Search aria-hidden="true" />
            <input ref={field} class="input sm" dir="auto" autocomplete="off" role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={options()[hi()] ? `${listId}-${hi()}` : undefined}
              placeholder={t("people-picker-search")} aria-label={t("people-picker-search")} value={q()}
              onInput={(e) => { setQ(e.currentTarget.value); setHi(0); }} onKeyDown={key} />
          </label>
          <ul id={listId} role="listbox">
            <For each={options()} fallback={<li class="muted sm person-picker-empty">{t("no-results")}</li>}>
              {(o, i) => (
                <li id={`${listId}-${i()}`} role="option" aria-selected={i() === hi()}
                  classList={{ hi: i() === hi(), "person-picker-new": !o.path }}
                  onPointerDown={(e) => e.preventDefault()} onClick={() => void choose(o.name)} onMouseEnter={() => setHi(i())}>
                  <Show when={o.path} fallback={<><Plus aria-hidden="true" /><span dir="auto">{o.name ? t("people-picker-create", { name: o.name }) : t("media-person-new")}</span></>}>
                    {(p) => <><Avatar path={p()} photo={readPerson(p()).photo} size="sm" /><span dir="auto">{o.name}</span></>}
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </div></Portal>
      </Show>
    </div>
  );
}

function Profile(props: { path: string; onBack: () => void; select: (p: string) => void }) {
  const person = createMemo<Person>(() => readPerson(props.path));
  const paths = () => markdownPaths();
  const mentions = createMemo(() => backlinks(props.path, contents, paths()));
  const books = () => media.state.books.filter((b) => b.recommendedBy === props.path);
  const movies = () => media.state.movies.filter((m) => m.recommendedBy === props.path);
  // Connections both ways: people this note lists, and people whose note lists this one.
  const connected = createMemo(() => {
    const out = new Set(person().related);
    for (const p of peoplePaths()) if (p !== props.path && readPerson(p).related.includes(props.path)) out.add(p);
    return [...out];
  });
  const setRelated = (list: string[]) => patchPerson(props.path, { related: list.map(linkTo) });
  /** Details brought over from the phone that have no field of their own. */
  const extras = createMemo(() => {
    const { props: fm } = parseFrontmatter(contents[props.path] ?? "");
    return EXTRA_KEYS.map((k) => [k, Array.isArray(fm[k]) ? (fm[k] as string[]).map(String) : fm[k] ? [String(fm[k])] : []] as [string, string[]]).filter(([, v]) => v.length && v.some((x) => x.trim()));
  });
  const placeVal = (y: string) => (resolveLink(y, paths()) ? `"[[${y}]]"` : y);
  // Handles are stored without "@" (it would break the note's YAML front matter).
  const setField = (f: PersonField, v: string) => patchPerson(props.path, { [f]: ["instagram", "telegram", "x", "github", "linkedin"].includes(f) ? v.trim().replace(/^@+/, "") : v.trim() });
  // Remove the link from both notes, whichever side listed it.
  const unlink = (p: string) => {
    if (person().related.includes(p)) setRelated(person().related.filter((y) => y !== p));
    const other = readPerson(p);
    if (other.related.includes(props.path)) patchPerson(p, { related: other.related.filter((y) => y !== props.path).map(linkTo) });
  };
  const addRelated = async (name: string) => {
    let p = peoplePaths().find((x) => nameOf(x).toLowerCase() === name.toLowerCase()) ?? null;
    if (!p) p = await createPerson(name, false);
    if (p && p !== props.path && !person().related.includes(p)) setRelated([...person().related, p]);
  };

  return (
    <article class="person-profile">
      <header class="person-head">
        <button class="icon-btn person-back" data-back aria-label={t("action-back")} onClick={props.onBack}><ArrowLeft class="flip-rtl" /></button>
        <button class="person-photo" title={t("people-photo")} aria-label={t("people-photo")} onClick={async () => { const p = await pickPhoto(person().photo, nameOf(props.path)); if (p) patchPerson(props.path, { photo: `"[[${p}]]"` }); }}>
          <Avatar path={props.path} photo={person().photo} size="lg" />
          <span class="person-photo-edit"><Camera aria-hidden="true" /></span>
        </button>
        <div class="stack person-title">
          <h2 dir="auto">{person().name}</h2>
          <input class="input sm person-relation" dir="auto" placeholder={t("people-field-relation")} aria-label={t("people-field-relation")} value={person().fields.relation ?? ""} onChange={(e) => setField("relation", e.currentTarget.value)} />
        </div>
        <button class="btn sm person-open-note" onClick={() => openNote(props.path)}><FileText />{t("people-open-note")}</button>
      </header>

      <section class="person-section">
        <h3 class="section-title">{t("people-contact")}</h3>
        <div class="person-fields">
          <For each={PERSON_FIELDS.filter((f) => f !== "relation")}>{(f) => (
            <label class="person-field">
              <span class="person-field-label">{fieldIcon(f)}{t(`people-field-${f}` as "people-field-phone")}</span>
              <Show when={f === "birthday"} fallback={<input class="input sm" type={f === "email" ? "email" : f === "phone" || f === "whatsapp" ? "tel" : "text"} dir={f === "address" || f === "city" || f === "work" ? "auto" : "ltr"} value={person().fields[f] ?? ""} onChange={(e) => setField(f, e.currentTarget.value)} />}>
                <DatePicker size="sm" clearable label={t("people-field-birthday")} value={person().fields.birthday ?? ""} onChange={(v) => setField("birthday", v)} />
              </Show>
              <Show when={person().fields[f] && urlOf(f, person().fields[f]!)}>
                {(href) => <a class="icon-btn sm" href={href()} target="_blank" rel="noopener" title={t("people-open-link")} aria-label={t("people-open-link")} onClick={(e) => { e.preventDefault(); void backend.openUrl(href()); }}><ExternalLink /></a>}
              </Show>
            </label>
          )}</For>
        </div>
      </section>

      <Show when={extras().length}>
        <section class="person-section">
          <h3 class="section-title">{t("people-more-details")}</h3>
          <dl class="person-extras">
            <For each={extras()}>{([k, v]) => (<><dt>{t(`people-extra-${k}` as MessageKey)}</dt><dd dir="auto">{v.join(" · ")}</dd></>)}</For>
          </dl>
        </section>
      </Show>

      <section class="person-section">
        <h3 class="section-title">{t("people-traits")}</h3>
        <ChipList items={person().traits} label={t("people-add-trait")} onAdd={(x) => patchPerson(props.path, { traits: [...new Set([...person().traits, x])] })} onRemove={(x) => { const list = [...person().traits]; list.splice(list.indexOf(x), 1); patchPerson(props.path, { traits: list }); }} />
      </section>

      <section class="person-section">
        <h3 class="section-title"><Users aria-hidden="true" />{t("people-connections")}</h3>
        <div class="person-chips">
          <For each={connected()}>{(p) => (
            <span class="chip person-chip">
              <button class="link-btn" onClick={() => props.select(p)}><Avatar path={p} photo={readPerson(p).photo} size="sm" /><span dir="auto">{nameOf(p)}</span></button>
              <button class="icon-btn xs" aria-label={t("action-delete")} onClick={() => unlink(p)}><X /></button>
            </span>
          )}</For>
          <PersonPicker exclude={[props.path, ...connected()]} onPick={(name) => void addRelated(name)} />
        </div>
      </section>

      <section class="person-section">
        <h3 class="section-title"><MapPin aria-hidden="true" />{t("people-places")}</h3>
        <ChipList
          items={person().places}
          label={t("people-add-place")}
          options={paths().map(nameOf)}
          render={(x) => { const p = resolveLink(x, paths()); return p ? <button class="link-btn" onClick={() => openNote(p)} dir="auto">{x}</button> : <span dir="auto">{x}</span>; }}
          onAdd={(x) => patchPerson(props.path, { places: [...person().places, x].map(placeVal) })}
          onRemove={(x) => patchPerson(props.path, { places: person().places.filter((y) => y !== x).map(placeVal) })}
        />
      </section>

      <Show when={books().length || movies().length}>
        <section class="person-section">
          <h3 class="section-title">{t("people-recommended")}</h3>
          <ul class="person-links">
            <For each={books()}>{(b) => <li><button class="link-btn" onClick={() => openMediaEntry(b.id)}><BookOpen aria-hidden="true" /><span dir="auto">{b.title}</span></button><span class="muted sm">{t(`media-book-${b.status}`)}</span></li>}</For>
            <For each={movies()}>{(m) => <li><button class="link-btn" onClick={() => openMediaEntry(m.id)}><Clapperboard aria-hidden="true" /><span dir="auto">{m.title}</span></button><span class="muted sm">{t(`media-status-${m.status}`)}</span></li>}</For>
          </ul>
        </section>
      </Show>

      <section class="person-section">
        <h3 class="section-title">{t("people-mentioned-in")}</h3>
        <ul class="person-links">
          <For each={mentions()} fallback={<li class="muted sm">{t("people-no-mentions")}</li>}>
            {(m) => <li><button class="link-btn" onClick={() => openNote(m.path)}><FileText aria-hidden="true" /><span dir="auto">{nameOf(m.path)}</span></button><span class="muted sm person-snippet" dir="auto">{m.snippet}</span></li>}
          </For>
        </ul>
      </section>
    </article>
  );
}

export default function People() {
  const [q, setQ] = createSignal("");
  const [sel, setSel] = createSignal<string | null>(null);
  const [contactsOpen, setContactsOpen] = createSignal(false);
  let page!: HTMLDivElement;
  let priorRow: HTMLButtonElement | undefined;
  const showProfile = (path: string) => {
    setSel(path);
    queueMicrotask(() => {
      const back = page.querySelector<HTMLButtonElement>(".person-back");
      if (back?.offsetParent) back.focus();
    });
  };
  const backToList = () => {
    setSel(null);
    queueMicrotask(() => {
      const target = priorRow?.isConnected ? priorRow : page.querySelector<HTMLInputElement>(".people-list input");
      target?.focus();
    });
  };
  // Person notes must be loaded to read their profiles.
  createEffect(() => { for (const p of peoplePaths()) void ensureLoaded(p); });
  const people = createMemo(() => {
    const s = q().trim().toLowerCase();
    return peoplePaths().map(readPerson).filter((p) => !s || [p.name, ...Object.values(p.fields), ...p.traits].some((x) => x?.toLowerCase().includes(s)));
  });
  createEffect(() => { const s = sel(); if (s && !peoplePaths().includes(s)) setSel(null); });
  const add = async () => {
    const name = await askText(t("people-new"), "", t("action-add"), { label: t("site-f-name"), class: "people-add-dialog" });
    if (!name?.trim()) return;
    const p = await createPerson(name, false);
    if (p) showProfile(p);
  };

  return (
    <div ref={page} class="people page people-directory" classList={{ "has-sel": !!sel() }}>
      <header class="page-head people-page-head">
        <h1>{t("view-people")}</h1>
        <div class="people-page-actions">
        <Show when={inTauri() && isAndroid()}>
          <button class="btn" onClick={() => setContactsOpen(true)}><Contact />{t("contacts-sync")}</button>
        </Show>
        <button class="btn primary" onClick={() => void add()}><UserPlus aria-hidden="true" />{t("people-new")}</button>
        </div>
      </header>
      <Show when={contactsOpen()}><ContactsDialog onClose={() => setContactsOpen(false)} /></Show>
      <div class="people-layout">
        <aside class="people-list" aria-label={t("view-people")}>
          <label class="search-field"><Search aria-hidden="true" /><input class="input sm" type="search" dir="auto" placeholder={t("people-search")} aria-label={t("people-search")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <ul>
            <For each={people()} fallback={<li class="empty-state"><Users /><p>{peoplePaths().length ? t("no-results") : t("people-empty")}</p><Show when={!peoplePaths().length}><button class="btn" onClick={() => void add()}><Plus aria-hidden="true" />{t("people-new")}</button></Show></li>}>
              {(p) => (
                <li><button class="person-row" aria-current={sel() === p.path} onClick={(e) => { priorRow = e.currentTarget; showProfile(p.path); }}>
                  <Avatar path={p.path} photo={p.photo} />
                  <span class="stack"><strong dir="auto">{p.name}</strong><span class="muted sm" dir="auto">{p.fields.relation || p.fields.work || p.fields.city || ""}</span></span>
                  <ChevronRight class="people-row-chevron flip-rtl" aria-hidden="true" />
                </button></li>
              )}
            </For>
          </ul>
        </aside>
        <Show when={sel()} fallback={<div class="people-empty muted"><Users aria-hidden="true" /><p>{t("people-pick")}</p></div>}>
          {(p) => <Profile path={p()} onBack={backToList} select={showProfile} />}
        </Show>
      </div>
    </div>
  );
}

/** Sync People with the phone's address book (Android). */
function ContactsDialog(props: { onClose: () => void }) {
  const [dir, setDir] = createSignal<ContactDirection>("both");
  const [busy, setBusy] = createSignal(false);
  const [done, setDone] = createSignal<ContactSyncResult | null>(null);
  const [prog, setProg] = createSignal<ContactProgress | null>(null);
  const percent = () => {
    const p = prog();
    if (!p) return 0;
    // Reading 0-10%, notes 10-70%, photos 70-95%, phone 95-100%.
    const span: Record<ContactProgress["stage"], [number, number]> = { read: [0, 10], notes: [10, 70], photos: [70, 95], phone: [95, 100] };
    const [a, b] = span[p.stage];
    return Math.round(a + (p.total ? (p.done / p.total) * (b - a) : 0));
  };
  const run = async () => {
    setBusy(true);
    setProg({ stage: "read", done: 0, total: 0 });
    try {
      const { syncPhoneContacts } = await import("../../state/contacts");
      setDone(await syncPhoneContacts(dir(), setProg));
    } catch (e) {
      toast(String((e as { message?: string })?.message ?? e).includes("denied") ? t("contacts-denied") : t("contacts-failed"), true);
    } finally {
      setBusy(false);
      setProg(null);
    }
  };
  return (
    <Modal title={t("contacts-sync")} onClose={props.onClose} class="wb-modal people-contacts-dialog">
      <Show when={done()} fallback={
        <div class="stack">
          <p class="hint">{t("contacts-about")}</p>
          <div class="choice-list" role="radiogroup" aria-label={t("contacts-direction")}>
            <For each={["both", "to-notes", "to-phone"] as ContactDirection[]}>{(d) => (
              <label class="choice-row"><input type="radio" name="contacts-dir" checked={dir() === d} onChange={() => setDir(d)} />
                <span class="stack"><strong>{t(`contacts-dir-${d}`)}</strong><span class="muted xs">{t(`contacts-dir-${d}-hint`)}</span></span>
              </label>
            )}</For>
          </div>
          <Show when={busy() && prog()}>
            {(p) => (
              <div class="sync-progress" role="progressbar" aria-label={t("contacts-sync")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent()}>
                <div class="sync-progress-bar"><i style={{ "inline-size": `${percent()}%` }} /></div>
                <span class="muted xs sync-progress-text"><strong dir="ltr">{percent()}%</strong>
                  <span>{t(`contacts-stage-${p().stage}`)}{p().total ? ` · ${p().done} / ${p().total}` : ""}</span></span>
              </div>
            )}
          </Show>
          <div class="modal-actions">
            <button class="btn" onClick={props.onClose}>{t("action-cancel")}</button>
            <button class="btn primary" disabled={busy()} onClick={() => void run()}><RefreshCw classList={{ spin: busy() }} />{t("contacts-run")}</button>
          </div>
        </div>
      }>
        {(r) => (
          <div class="stack">
            <ul class="wb-list">
              <li class="wb-list-row"><span class="wb-grow">{t("contacts-notes-added")}</span><strong>{r().notesAdded}</strong></li>
              <li class="wb-list-row"><span class="wb-grow">{t("contacts-notes-updated")}</span><strong>{r().notesUpdated}</strong></li>
              <li class="wb-list-row"><span class="wb-grow">{t("contacts-phone-added")}</span><strong>{r().contactsAdded}</strong></li>
              <li class="wb-list-row"><span class="wb-grow">{t("contacts-phone-updated")}</span><strong>{r().contactsUpdated}</strong></li>
              <li class="wb-list-row"><span class="wb-grow">{t("contacts-photos-saved")}</span><strong>{r().photos}</strong></li>
            </ul>
            <div class="modal-actions"><button class="btn primary" onClick={props.onClose}>{t("action-done")}</button></div>
          </div>
        )}
      </Show>
    </Modal>
  );
}
