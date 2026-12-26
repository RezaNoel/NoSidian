// Phone contacts and People notes (Android): read the address book through
// the device plugin, plan with core/contacts and apply both sides.
import { invoke } from "@tauri-apps/api/core";
import { contactProps, planContactSync, type ContactDirection, type PersonInfo, type PhoneContact } from "../core/contacts";
import { backend } from "../backend";
import { sharedAttachFolder } from "./dropFiles";
import { parseFrontmatter } from "../core/markdown";
import { createPerson, peoplePaths, personFrontmatter, readPerson } from "./people";
import { contents, ensureLoaded, ensureLoadedMany, refresh, setContent } from "./vault";
import { flushAll } from "./flush";

export interface ContactSyncResult { notesAdded: number; notesUpdated: number; contactsAdded: number; contactsUpdated: number; photos: number }
/** "read" (the address book), "notes" (writing People notes), "photos", "phone" (adding to the phone). */
export interface ContactProgress { stage: "read" | "notes" | "photos" | "phone"; done: number; total: number }

function personInfo(path: string): PersonInfo {
  const p = readPerson(path);
  const { props } = parseFrontmatter(contents[path] ?? "");
  const id = props["contact-id"];
  const filled = new Set(Object.entries(props).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : String(v ?? "").trim() !== "")).map(([k]) => k));
  return {
    path, name: p.name, contactId: id ? String(id) : undefined,
    phone: p.fields.phone, email: p.fields.email, birthday: p.fields.birthday, work: p.fields.work, address: p.fields.address,
    filled,
  };
}

const patchNote = (path: string, patch: Record<string, string | string[]>) => setContent(path, personFrontmatter(contents[path] ?? "", patch));
const PHOTO_BATCH = 12;
// Lets the UI breathe between batches so the bar moves.
const tick = () => new Promise((r) => setTimeout(r, 0));

/**
 * Sync People notes with the phone's address book. Every detail the phone
 * has (numbers, e-mails, nickname, job, websites, messengers, relatives,
 * dates, the contact's note and photo) goes into the note; nothing already
 * written is replaced. `onProgress` drives the progress bar.
 */
export async function syncPhoneContacts(direction: ContactDirection, onProgress: (p: ContactProgress) => void = () => {}): Promise<ContactSyncResult> {
  onProgress({ stage: "read", done: 0, total: 0 });
  const paths = peoplePaths();
  await ensureLoadedMany(paths);
  const people = paths.map(personInfo);
  const { contacts } = await invoke<{ contacts: PhoneContact[] }>("plugin:nosidian-device|contacts_list");
  const plan = planContactSync(people, contacts, direction);
  const res: ContactSyncResult = { notesAdded: 0, notesUpdated: 0, contactsAdded: 0, contactsUpdated: 0, photos: 0 };
  /** Notes that should get the contact's photo. */
  const wantPhoto: { path: string; contact: PhoneContact }[] = [];

  const noteTotal = plan.patches.length + plan.newNotes.length;
  let done = 0;
  onProgress({ stage: "notes", done, total: noteTotal });
  for (const { path, patch, contact } of plan.patches) {
    if (Object.keys(patch).length) { patchNote(path, patch); res.notesUpdated++; }
    if (contact?.hasPhoto && !readPerson(path).photo) wantPhoto.push({ path, contact });
    if (++done % 20 === 0) { onProgress({ stage: "notes", done, total: noteTotal }); await tick(); }
  }
  for (const c of plan.newNotes) {
    const path = await createPerson(c.name, false);
    done++;
    if (!path) continue;
    await ensureLoaded(path);
    patchNote(path, { "contact-id": c.id, ...contactProps(c, () => false) });
    // The contact's own note goes into the note's text.
    if (c.note?.trim()) setContent(path, `${(contents[path] ?? "").replace(/\s*$/, "")}\n\n${c.note.trim()}\n`);
    if (c.hasPhoto) wantPhoto.push({ path, contact: c });
    res.notesAdded++;
    if (done % 10 === 0) { onProgress({ stage: "notes", done, total: noteTotal }); await tick(); }
  }

  if (wantPhoto.length) {
    const folder = `${sharedAttachFolder() ? `${sharedAttachFolder()}/` : ""}attachments/people`;
    onProgress({ stage: "photos", done: 0, total: wantPhoto.length });
    for (let i = 0; i < wantPhoto.length; i += PHOTO_BATCH) {
      const batch = wantPhoto.slice(i, i + PHOTO_BATCH);
      const { photos } = await invoke<{ photos: (string | null)[] }>("plugin:nosidian-device|contacts_photos", { ids: batch.map((x) => x.contact.id) }).catch(() => ({ photos: [] as (string | null)[] }));
      for (let j = 0; j < batch.length; j++) {
        const data = photos[j];
        if (!data) continue;
        const safe = batch[j].contact.name.replace(/[\\/:*?"<>|#^[\]]+/g, " ").trim() || "contact";
        try {
          const file = await backend.fileAdd(folder, `${safe}.jpg`, data);
          patchNote(batch[j].path, { photo: `"[[${file}]]"` });
          res.photos++;
        } catch { /* one photo failing does not stop the rest */ }
      }
      onProgress({ stage: "photos", done: Math.min(i + PHOTO_BATCH, wantPhoto.length), total: wantPhoto.length });
    }
    await refresh();
    const { reloadAttachments } = await import("../lib/attachments");
    await reloadAttachments();
  }

  const phoneTotal = (plan.newContacts.length ? 1 : 0) + (plan.contactData.length ? 1 : 0);
  if (phoneTotal) onProgress({ stage: "phone", done: 0, total: phoneTotal });
  if (plan.newContacts.length) {
    const { ids } = await invoke<{ ids: (string | null)[] }>("plugin:nosidian-device|contacts_add", {
      contacts: plan.newContacts.map(({ name, phone, email, birthday }) => ({ name, phone: phone ?? null, email: email ?? null, birthday: birthday ?? null })),
    });
    plan.newContacts.forEach((c, i) => { if (ids[i]) { patchNote(c.path, { "contact-id": ids[i]! }); res.contactsAdded++; } });
    onProgress({ stage: "phone", done: 1, total: phoneTotal });
  }
  if (plan.contactData.length) {
    const { updated } = await invoke<{ updated: number }>("plugin:nosidian-device|contacts_add_data", {
      items: plan.contactData.map((d) => ({ contactId: d.contactId, phone: d.phone ?? null, email: d.email ?? null })),
    });
    res.contactsUpdated = updated;
  }
  await flushAll();
  return res;
}
