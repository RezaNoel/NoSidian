import { describe, expect, it } from "vitest";
import { contactBirthday, phoneKey, planContactSync, type PhoneContact } from "./contacts";

const contacts: PhoneContact[] = [
  { id: "1", name: "Sara Ahmadi", phones: ["+98 912 123 4567"], emails: [], birthday: "--05-14" },
  { id: "2", name: "Ali", phones: ["0912 765 4321"], emails: ["ali@x.com"], org: "Acme" },
  { id: "3", name: "New Friend", phones: ["0935 000 1111"], emails: [] },
];

describe("contact sync plan", () => {
  it("matches by name or phone and fills only empty fields", () => {
    const plan = planContactSync([
      { path: "People/Sara Ahmadi.md", name: "Sara Ahmadi", email: "sara@x.com" },
      { path: "People/Ali Rezaei.md", name: "Ali Rezaei", phone: "+989127654321", work: "Home" },
      { path: "People/Only Here.md", name: "Only Here", phone: "0911 222 3333" },
      { path: "People/No Number.md", name: "No Number" },
    ], contacts, "both");
    expect(plan.patches.map(({ path, patch }) => ({ path, patch }))).toEqual([
      { path: "People/Sara Ahmadi.md", patch: { "contact-id": "1", phone: "+98 912 123 4567", birthday: "05-14" } },
      { path: "People/Ali Rezaei.md", patch: { "contact-id": "2", email: "ali@x.com" } },
    ]);
    expect(plan.contactData).toEqual([{ contactId: "1", email: "sara@x.com" }]);
    expect(plan.newContacts.map((c) => c.name)).toEqual(["Only Here"]);
    expect(plan.newNotes.map((c) => c.name)).toEqual(["New Friend"]);
  });
  it("respects the direction", () => {
    const people = [{ path: "People/Only Here.md", name: "Only Here", phone: "0911 222 3333" }];
    expect(planContactSync(people, contacts, "to-notes").newContacts).toEqual([]);
    const toPhone = planContactSync(people, contacts, "to-phone");
    expect(toPhone.newNotes).toEqual([]);
    expect(toPhone.newContacts).toHaveLength(1);
  });
  it("uses the saved contact id first", () => {
    const plan = planContactSync([{ path: "People/S.md", name: "Someone else", contactId: "3", phone: "0935 000 1111" }], contacts, "both");
    expect(plan.patches).toEqual([]);
    expect(plan.newNotes.map((c) => c.id)).toEqual(["1", "2"]);
  });
  it("normalizes numbers and birthdays", () => {
    expect(phoneKey("+98 (912) 123-4567")).toBe(phoneKey("0912 123 4567"));
    expect(contactBirthday("1990-02-03")).toBe("1990-02-03");
    expect(contactBirthday("--12-31")).toBe("12-31");
    expect(contactBirthday("bad")).toBeUndefined();
  });
});

describe("contact details", () => {
  it("brings every detail over and fills only empty properties", async () => {
    const { contactProps } = await import("./contacts");
    const c = {
      id: "7", name: "Ali", phones: ["0912", "021"], emails: ["a@x.io"], nickname: "Ali jan", title: "Designer", department: "Studio",
      websites: ["ali.io"], ims: [{ service: "Telegram", handle: "@ali" }, { service: "Signal", handle: "ali" }],
      relations: [{ name: "Mina", type: "Sister" }], events: [{ date: "2010-05-01", type: "Anniversary" }],
    };
    const all = contactProps(c, () => false);
    expect(all).toMatchObject({ phone: "0912", "other-phones": ["021"], nickname: "Ali jan", title: "Designer, Studio", website: "ali.io", telegram: "@ali", messengers: ["Signal: ali"], relatives: ["Mina (Sister)"], dates: ["Anniversary: 2010-05-01"] });
    expect(contactProps(c, (k) => k === "phone").phone).toBeUndefined();
  });
});
