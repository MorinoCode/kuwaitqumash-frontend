import { describe, it, expect } from "vitest";
import {
  parseVcfContacts,
  parseCsvContacts,
  parseContactsFile,
  canonicalizePhoneKey,
} from "./contactImportParser";

describe("contactImportParser", () => {
  it("canonicalizes Kuwait local, +965, 00965, and Arabic-Indic numbers identically", () => {
    expect(canonicalizePhoneKey("99887766")).toBe("96599887766");
    expect(canonicalizePhoneKey("+965 9988-7766")).toBe("96599887766");
    expect(canonicalizePhoneKey("0096599887766")).toBe("96599887766");
    expect(canonicalizePhoneKey("٩٩٨٨٧٧٦٦")).toBe("96599887766");
  });

  it("parses Android vCard 2.1 Quoted-Printable Persian/Arabic names, prioritizes mobile, and puts extra phones in notes", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:2.1",
      "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=A7=D8=AD=D9=85=D8=AF=20=D8=AE=DB=8C=D8=A7=D8=B7",
      "TEL;WORK:+965 2244 5566",
      "TEL;CELL:+965 9988 7766",
      "NOTE:VIP fabric tailor",
      "END:VCARD",
    ].join("\r\n");

    const res = parseVcfContacts(vcf);
    expect(res.contacts).toHaveLength(1);
    expect(res.contacts[0].full_name).toBe("احمد خیاط");
    expect(res.contacts[0].phone).toBe("+96599887766");
    expect(res.contacts[0].extra_phones).toEqual(["+96522445566"]);
    expect(res.contacts[0].notes).toContain("VIP fabric tailor");
    expect(res.contacts[0].notes).toContain("Other phones: +96522445566");
  });

  it("parses iPhone vCard 3.0 item1.TEL, strips base64 PHOTO blocks, and skips invalid/duplicate contacts", () => {
    const vcf = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Sara Al-Mutairi",
      "item1.TEL;type=CELL;type=pref:+965 5511 2233",
      "ADR;TYPE=HOME:;;Block 4;Salmiya;;;Kuwait",
      "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQAAAQABAAD",
      " /9j/continuedbase64data1234567890",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Duplicate Sara",
      "TEL:55112233",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Email Only Contact",
      "EMAIL:no-phone@example.com",
      "END:VCARD",
    ].join("\n");

    const res = parseContactsFile("iphone-contacts.vcf", vcf);
    expect(res.format).toBe("vcf");
    expect(res.contacts).toHaveLength(1);
    expect(res.contacts[0].full_name).toBe("Sara Al-Mutairi");
    expect(res.contacts[0].address).toBe("Block 4, Salmiya, Kuwait");
    expect(res.intraFileDuplicateCount).toBe(1);
    expect(res.invalidCount).toBe(1);
  });

  it("parses Google Contacts CSV and Persian/Arabic semicolon CSVs with multiple phones", () => {
    const googleCsv = [
      "\uFEFFFirst Name,Last Name,Phone 1 - Value,Phone 2 - Value,Notes",
      'Khaled,Al-Sabah,+965 6600 1122,22334455,"Prefers silk, winter"',
    ].join("\n");

    const gRes = parseCsvContacts(googleCsv);
    expect(gRes.contacts).toHaveLength(1);
    expect(gRes.contacts[0].full_name).toBe("Khaled Al-Sabah");
    expect(gRes.contacts[0].phone).toBe("+96566001122");
    expect(gRes.contacts[0].notes).toContain("Prefers silk, winter");
    expect(gRes.contacts[0].notes).toContain("Other phones: 22334455");

    const persianCsv = [
      "نام;موبایل;تلفن منزل;آدرس",
      "رضا محمدی;۹۹۷۷۶۶۵۵;۲۲۱۱۰۰۹۹;حولی",
    ].join("\n");

    const pRes = parseContactsFile("contacts.csv", persianCsv);
    expect(pRes.format).toBe("csv");
    expect(pRes.contacts).toHaveLength(1);
    expect(pRes.contacts[0].full_name).toBe("رضا محمدی");
    expect(pRes.contacts[0].phone).toBe("99776655");
    expect(pRes.contacts[0].notes).toContain("Other phones: 22110099");
    expect(pRes.contacts[0].address).toBe("حولی");
  });
});
