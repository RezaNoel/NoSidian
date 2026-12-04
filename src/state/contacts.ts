// Phone contacts and People notes (Android): read the address book through
// the device plugin, plan with core/contacts and apply both sides.
import { invoke } from "@tauri-apps/api/core";
import { planContactSync, type ContactDirection, type PersonInfo, type PhoneContact } from "../core/contacts";
import { parseFrontmatter } from "../core/markdown";
import { createPerson, peoplePaths, personFrontmatter, readPerson } from "./people";
import { contents, ensureLoaded, ensureLoadedMany, setContent } from "./vault";
import { flushAll } from "./flush";

export interface ContactSyncResult { notesAdded: number; notesUpdated: number; contactsAdded: number; contactsUpdated: number }

function personInfo(path: string): PersonInfo {
  const p = readPerson(path);
  const { props } = parseFrontmatter(contents[path] ?? "");
  const id = props["contact-id"];
  return {
    path, name: p.name, contactId: id ? String(id) : undefined,
    phone: p.fields.phone, email: p.fields.email, birthday: p.fields.birthday, work: p.fields.work, address: p.fields.address,
  };
}

const patchNote = (path: string, patch: Record<string, string>) => setContent(path, personFrontmatter(contents[path] ?? "", patch));

export async function syncPhoneContacts(direction: ContactDirection): Promise<ContactSyncResult> {
  const paths = peoplePaths();
  await ensureLoadedMany(paths);
  const people = paths.map(personInfo);
  const { contacts } = await invoke<{ contacts: PhoneContact[] }>("plugin:nosidian-device|contacts_list");
  const plan = planContactSync(people, contacts, direction);
  const res: ContactSyncResult = { notesAdded: 0, notesUpdated: 0, contactsAdded: 0, contactsUpdated: 0 };

  for (const { path, patch } of plan.patches) { patchNote(path, patch); res.notesUpdated++; }
  for (const c of plan.newNotes) {
    const path = await createPerson(c.name, false);
    if (!path) continue;
    await ensureLoaded(path);
    const patch: Record<string, string> = { "contact-id": c.id };
    if (c.phones[0]) patch.phone = c.phones[0];
    if (c.emails[0]) patch.email = c.emails[0];
    if (c.org) patch.work = c.org;
    if (c.address) patch.address = c.address;
    const b = c.birthday?.match(/^(\d{4}-)?-?(\d{2})-(\d{2})$/);
    if (b) patch.birthday = `${b[1] ?? ""}${b[2]}-${b[3]}`;
    patchNote(path, patch);
    res.notesAdded++;
  }
  if (plan.newContacts.length) {
    const { ids } = await invoke<{ ids: (string | null)[] }>("plugin:nosidian-device|contacts_add", {
      contacts: plan.newContacts.map(({ name, phone, email, birthday }) => ({ name, phone: phone ?? null, email: email ?? null, birthday: birthday ?? null })),
    });
    plan.newContacts.forEach((c, i) => { if (ids[i]) { patchNote(c.path, { "contact-id": ids[i]! }); res.contactsAdded++; } });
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
