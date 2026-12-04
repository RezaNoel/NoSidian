// Keeping People notes and the phone's contacts in step. Matching goes by the
// contact id saved in the note, then by name, then by phone number. Nothing
// the person wrote is overwritten: only empty fields are filled, and missing
// numbers or e-mails are added on the phone.

export interface PhoneContact {
  id: string;
  name: string;
  phones: string[];
  emails: string[];
  /** "YYYY-MM-DD" or "--MM-DD" as Android keeps it. */
  birthday?: string;
  org?: string;
  address?: string;
  nickname?: string;
  /** Job title and department. */
  title?: string;
  department?: string;
  note?: string;
  websites?: string[];
  /** People named in the contact ("Mother", "Spouse"...). */
  relations?: { name: string; type: string }[];
  /** Dates other than the birthday (anniversary...). */
  events?: { date: string; type: string }[];
  /** Messenger handles. */
  ims?: { handle: string; service: string }[];
  hasPhoto?: boolean;
}

/** Social fields a messenger handle can fill, by service name. */
const IM_FIELDS: [RegExp, string][] = [[/telegram/i, "telegram"], [/whats\s*app/i, "whatsapp"], [/instagram/i, "instagram"], [/linkedin/i, "linkedin"], [/github/i, "github"], [/^(x|twitter)$/i, "x"]];

/**
 * Note properties for everything the phone knows about a contact. Only the
 * keys in `empty` are filled (pass every key for a new note).
 */
export function contactProps(c: PhoneContact, has: (key: string) => boolean): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  const put = (k: string, v: string | string[] | undefined) => {
    if (v === undefined || (Array.isArray(v) ? !v.length : !v.trim())) return;
    if (!has(k)) out[k] = v;
  };
  put("phone", c.phones[0]);
  put("email", c.emails[0]);
  put("other-phones", c.phones.slice(1));
  put("other-emails", c.emails.slice(1));
  put("birthday", contactBirthday(c.birthday));
  put("work", c.org);
  put("title", [c.title, c.department].filter(Boolean).join(", ") || undefined);
  put("nickname", c.nickname);
  put("address", c.address);
  put("website", c.websites?.[0]);
  put("other-websites", c.websites?.slice(1));
  const ims = [...(c.ims ?? [])];
  for (const [re, field] of IM_FIELDS) {
    const i = ims.findIndex((x) => re.test(x.service.trim()));
    if (i >= 0) { put(field, ims[i].handle); ims.splice(i, 1); }
  }
  put("messengers", ims.map((x) => (x.service ? `${x.service}: ${x.handle}` : x.handle)));
  put("relatives", (c.relations ?? []).map((r) => (r.type ? `${r.name} (${r.type})` : r.name)));
  put("dates", (c.events ?? []).map((e) => (e.type ? `${e.type}: ${contactBirthday(e.date) ?? e.date}` : contactBirthday(e.date) ?? e.date)));
  return out;
}

export interface PersonInfo {
  path: string;
  name: string;
  contactId?: string;
  phone?: string;
  email?: string;
  birthday?: string;
  work?: string;
  address?: string;
  /** Every property the note already has a value for. */
  filled?: Set<string>;
}

export type ContactDirection = "both" | "to-notes" | "to-phone";

export interface ContactPlan {
  /** Phone contacts with no note yet. */
  newNotes: PhoneContact[];
  /** Notes to update: fields to fill and the contact id to remember. */
  patches: { path: string; patch: Record<string, string | string[]>; contact?: PhoneContact }[];
  /** People with no contact on the phone yet. */
  newContacts: { path: string; name: string; phone?: string; email?: string; birthday?: string }[];
  /** Numbers or e-mails the phone contact is missing. */
  contactData: { contactId: string; phone?: string; email?: string }[];
}

/** Digits only (with a leading + kept), and the last 10 digits for matching. */
export function phoneKey(s: string): string {
  const digits = s.replace(/[^\d]/g, "").replace(/^00/, "");
  return digits.slice(-10);
}

const nameKey = (s: string) => s.normalize("NFKC").replace(/[ي]/g, "ی").replace(/[ك]/g, "ک").replace(/\s+/g, " ").trim().toLocaleLowerCase();
const emailKey = (s: string) => s.trim().toLowerCase();

/** "--05-14" (no year) becomes "05-14"; full dates stay. */
export function contactBirthday(b: string | undefined): string | undefined {
  if (!b) return undefined;
  const full = b.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (full) return `${full[1]}-${full[2]}-${full[3]}`;
  const short = b.match(/^--(\d{2})-(\d{2})$/);
  return short ? `${short[1]}-${short[2]}` : undefined;
}

export function planContactSync(people: PersonInfo[], contacts: PhoneContact[], direction: ContactDirection): ContactPlan {
  const plan: ContactPlan = { newNotes: [], patches: [], newContacts: [], contactData: [] };
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const byName = new Map<string, PhoneContact>();
  const byPhone = new Map<string, PhoneContact>();
  for (const c of contacts) {
    if (!byName.has(nameKey(c.name))) byName.set(nameKey(c.name), c);
    for (const p of c.phones) { const k = phoneKey(p); if (k.length >= 7 && !byPhone.has(k)) byPhone.set(k, c); }
  }
  const used = new Set<string>();
  const toNotes = direction !== "to-phone";
  const toPhone = direction !== "to-notes";

  for (const p of people) {
    const c = (p.contactId && byId.get(p.contactId))
      || byName.get(nameKey(p.name))
      || (p.phone && phoneKey(p.phone).length >= 7 ? byPhone.get(phoneKey(p.phone)) : undefined);
    if (!c || used.has(c.id)) {
      if (toPhone && !c && (p.phone || p.email)) plan.newContacts.push({ path: p.path, name: p.name, phone: p.phone, email: p.email, birthday: p.birthday && /^\d{4}-\d{2}-\d{2}$/.test(p.birthday) ? p.birthday : undefined });
      continue;
    }
    used.add(c.id);
    if (toNotes) {
      const filled = p.filled ?? new Set(Object.entries({ phone: p.phone, email: p.email, birthday: p.birthday, work: p.work, address: p.address }).filter(([, v]) => v).map(([k]) => k));
      const patch: Record<string, string | string[]> = contactProps(c, (k) => filled.has(k));
      if (p.contactId !== c.id) patch["contact-id"] = c.id;
      if (Object.keys(patch).length || c.hasPhoto) plan.patches.push({ path: p.path, patch, contact: c });
    } else if (p.contactId !== c.id) {
      plan.patches.push({ path: p.path, patch: { "contact-id": c.id } });
    }
    if (toPhone) {
      const phone = p.phone && !c.phones.some((x) => phoneKey(x) === phoneKey(p.phone!)) ? p.phone : undefined;
      const email = p.email && !c.emails.some((x) => emailKey(x) === emailKey(p.email!)) ? p.email : undefined;
      if (phone || email) plan.contactData.push({ contactId: c.id, phone, email });
    }
  }
  if (toNotes) for (const c of contacts) if (!used.has(c.id)) plan.newNotes.push(c);
  return plan;
}
