import { normalizeToLatinDigits } from "./normalizeNumbers.js";

export const normalizePhoneDigits = (phone) => {
  if (!phone) return "";
  let normalized = normalizeToLatinDigits(String(phone)).replace(/[^0-9]/g, "");
  if (normalized.startsWith("00")) {
    normalized = normalized.substring(2);
  } else if (normalized.startsWith("0") && normalized.length >= 12) {
    normalized = normalized.substring(1);
  }
  return normalized;
};

export const canonicalizePhoneKey = (phone) => {
  const digits = normalizePhoneDigits(phone);
  if (!digits) return "";
  if (digits.length === 8 && /^[24569]/.test(digits)) {
    return `965${digits}`;
  }
  return digits;
};

export const isValidPhone = (phone) => {
  const digits = normalizePhoneDigits(phone);
  return digits.length >= 8 && digits.length <= 15 && /^[1-9]\d{7,14}$/.test(digits);
};

const cleanDisplayPhone = (raw) =>
  normalizeToLatinDigits(String(raw || ""))
    .replace(/[^0-9+]/g, "")
    .trim()
    .slice(0, 50);

const decodeQuotedPrintableUtf8 = (input) => {
  if (!input) return "";
  const cleaned = input.replace(/=\r?\n/g, "");
  const bytes = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    if (
      cleaned[i] === "=" &&
      i + 2 < cleaned.length &&
      /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))
    ) {
      bytes.push(Number.parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(cleaned.charCodeAt(i) & 0xff);
    }
  }
  try {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  } catch {
    return cleaned;
  }
};

const decodeBase64Utf8 = (input) => {
  try {
    const bin = atob(String(input || "").replace(/\s+/g, ""));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return String(input || "");
  }
};

const unescapeVcardText = (str) =>
  String(str || "")
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");

const decodeVcardValue = (rawValue, paramsUpper) => {
  if (paramsUpper.includes("QUOTED-PRINTABLE")) {
    return unescapeVcardText(decodeQuotedPrintableUtf8(rawValue));
  }
  if (
    paramsUpper.includes("ENCODING=B") ||
    paramsUpper.includes("ENCODING=BASE64") ||
    paramsUpper.includes(";BASE64")
  ) {
    return unescapeVcardText(decodeBase64Utf8(rawValue));
  }
  return unescapeVcardText(rawValue);
};

const scorePhonePriority = (meta = "") => {
  const upper = String(meta || "").toUpperCase();
  let score = 0;
  if (upper.includes("CELL") || upper.includes("MOBILE") || upper.includes("IPHONE")) {
    score += 100;
  }
  if (upper.includes("PREF") || upper.includes("MAIN")) {
    score += 30;
  }
  if (upper.includes("WORK") || upper.includes("BUSINESS")) {
    score += 10;
  }
  if (upper.includes("FAX") || upper.includes("PAGER")) {
    score -= 80;
  }
  return score;
};

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;

const cleanEmailValue = (raw) => {
  const cleaned = String(raw || "").trim().toLowerCase().slice(0, 255);
  return EMAIL_RE.test(cleaned) ? cleaned : "";
};

const buildContactRecord = ({
  index,
  fullName,
  phoneCandidates = [],
  email = "",
  address = "",
  notes = "",
}) => {
  const validPhones = [];
  const seenKeys = new Set();

  // Sort by mobile/primary priority while preserving original order on ties
  const ranked = phoneCandidates
    .map((entry, idx) => ({
      display: cleanDisplayPhone(entry.value),
      canonical: canonicalizePhoneKey(entry.value),
      score: scorePhonePriority(entry.meta),
      idx,
    }))
    .filter((entry) => entry.display && entry.canonical && isValidPhone(entry.display))
    .sort((a, b) => b.score - a.score || a.idx - b.idx);

  for (const entry of ranked) {
    if (seenKeys.has(entry.canonical)) continue;
    seenKeys.add(entry.canonical);
    validPhones.push(entry);
  }

  if (validPhones.length === 0) {
    return null;
  }

  const primary = validPhones[0];
  const extraPhones = validPhones.slice(1).map((p) => p.display);

  const cleanName = String(fullName || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 255);
  const finalName = cleanName || primary.display;

  const cleanAddress = String(address || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);

  const noteParts = [];
  const cleanNotes = String(notes || "").trim();
  if (cleanNotes) noteParts.push(cleanNotes);
  if (extraPhones.length > 0) {
    noteParts.push(`Other phones: ${extraPhones.join(", ")}`);
  }
  const finalNotes = noteParts.join("\n").slice(0, 2000);

  const cleanEmail = cleanEmailValue(email);

  return {
    tempId: `imp-${index}-${primary.canonical}`,
    full_name: finalName,
    phone: primary.display,
    email: cleanEmail,
    canonical_phone: primary.canonical,
    extra_phones: extraPhones,
    address: cleanAddress,
    notes: finalNotes,
    gender: "M",
    type: "Regular",
  };
};

/**
 * Parses vCard 2.1, 3.0, and 4.0 files (iOS/iCloud, Android, Samsung, Google Contacts).
 * Strips embedded binary PHOTO/LOGO/SOUND lines first for fast, low-memory parsing.
 */
export const parseVcfContacts = (rawText) => {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  const rawLines = text.split(/\r\n|\n|\r/);

  // Strip heavy binary properties (PHOTO/LOGO/SOUND/KEY) and unfold continuation lines
  const unfolded = [];
  let skippingBinary = false;

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i];
    const isContinuation = line.startsWith(" ") || line.startsWith("\t");

    if (skippingBinary) {
      if (isContinuation || !line.includes(":")) {
        continue;
      }
      skippingBinary = false;
    }

    if (
      !isContinuation &&
      /^(?:item\d+\.)?(?:PHOTO|LOGO|SOUND|KEY)(?:[;:])/i.test(line)
    ) {
      skippingBinary = true;
      continue;
    }

    if (isContinuation && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (
      unfolded.length > 0 &&
      unfolded[unfolded.length - 1].endsWith("=") &&
      /QUOTED-PRINTABLE/i.test(unfolded[unfolded.length - 1].split(":")[0] || "")
    ) {
      // vCard 2.1 Quoted-Printable soft line break
      unfolded[unfolded.length - 1] =
        unfolded[unfolded.length - 1].slice(0, -1) + line;
    } else {
      unfolded.push(line);
    }
  }

  const contacts = [];
  const seenCanonical = new Set();
  let invalidCount = 0;
  let intraFileDuplicateCount = 0;

  let inCard = false;
  let fn = "";
  let nFallback = "";
  let orgFallback = "";
  let nickFallback = "";
  let phones = [];
  let email = "";
  let address = "";
  let notes = [];

  const flushCard = (cardIdx) => {
    const fullName = fn || nFallback || orgFallback || nickFallback;
    const record = buildContactRecord({
      index: cardIdx,
      fullName,
      phoneCandidates: phones,
      email,
      address,
      notes: notes.join("\n"),
    });
    if (!record) {
      invalidCount += 1;
      return;
    }
    if (seenCanonical.has(record.canonical_phone)) {
      intraFileDuplicateCount += 1;
      return;
    }
    seenCanonical.add(record.canonical_phone);
    contacts.push(record);
  };

  let cardIndex = 0;
  for (const line of unfolded) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (/^BEGIN:VCARD$/i.test(trimmed)) {
      inCard = true;
      fn = "";
      nFallback = "";
      orgFallback = "";
      nickFallback = "";
      phones = [];
      email = "";
      address = "";
      notes = [];
      continue;
    }

    if (/^END:VCARD$/i.test(trimmed)) {
      if (inCard) {
        cardIndex += 1;
        flushCard(cardIndex);
      }
      inCard = false;
      continue;
    }

    if (!inCard) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;

    const rawHeader = line.slice(0, colonIdx);
    const rawValue = line.slice(colonIdx + 1);

    // Strip iOS group prefix like "item1.TEL;type=CELL"
    const cleanHeader = rawHeader.replace(/^item\d+\./i, "");
    const semiIdx = cleanHeader.indexOf(";");
    const propName = (
      semiIdx === -1 ? cleanHeader : cleanHeader.slice(0, semiIdx)
    )
      .trim()
      .toUpperCase();
    const paramsUpper =
      semiIdx === -1 ? "" : cleanHeader.slice(semiIdx).toUpperCase();

    if (propName === "FN") {
      const val = decodeVcardValue(rawValue, paramsUpper).trim();
      if (val && !fn) fn = val;
    } else if (propName === "N") {
      // N:Family;Given;Additional;Prefix;Suffix
      const parts = rawValue
        .split(";")
        .map((p) => decodeVcardValue(p, paramsUpper).trim());
      const [family = "", given = "", middle = ""] = parts;
      const joined = [given, middle, family].filter(Boolean).join(" ").trim();
      if (joined && !nFallback) nFallback = joined;
    } else if (propName === "ORG") {
      const val = decodeVcardValue(rawValue, paramsUpper)
        .replace(/;/g, " ")
        .trim();
      if (val && !orgFallback) orgFallback = val;
    } else if (propName === "NICKNAME") {
      const val = decodeVcardValue(rawValue, paramsUpper).trim();
      if (val && !nickFallback) nickFallback = val;
    } else if (propName === "TEL") {
      const val = decodeVcardValue(rawValue, paramsUpper).trim();
      if (val) {
        // Some Google/Android exports put multiple numbers separated by ":::"
        const splitVals = val.split(":::").map((v) => v.trim()).filter(Boolean);
        for (const v of splitVals) {
          phones.push({ value: v, meta: paramsUpper });
        }
      }
    } else if (propName === "EMAIL" && !email) {
      const val = cleanEmailValue(decodeVcardValue(rawValue, paramsUpper));
      if (val) email = val;
    } else if (propName === "ADR" && !address) {
      // ADR:PO;Ext;Street;City;Region;Postal;Country
      const parts = rawValue
        .split(";")
        .map((p) => decodeVcardValue(p, paramsUpper).trim())
        .filter(Boolean);
      if (parts.length > 0) address = parts.join(", ");
    } else if (propName === "NOTE") {
      const val = decodeVcardValue(rawValue, paramsUpper).trim();
      if (val) notes.push(val);
    }
  }

  return {
    contacts,
    invalidCount,
    intraFileDuplicateCount,
    format: "vcf",
  };
};

const detectCsvDelimiter = (headerLine) => {
  const counts = {
    ",": (headerLine.match(/,/g) || []).length,
    ";": (headerLine.match(/;/g) || []).length,
    "\t": (headerLine.match(/\t/g) || []).length,
  };
  if (counts["\t"] > counts[","] && counts["\t"] >= counts[";"]) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
};

const parseCsvRows = (rawText) => {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  const firstLineEnd = text.search(/\r?\n/);
  const headerSample =
    firstLineEnd === -1 ? text : text.slice(0, firstLineEnd);
  const delimiter = detectCsvDelimiter(headerSample);

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== "")) {
      rows.push(row);
    }
  }
  return rows;
};

const normHeader = (h) =>
  String(h || "")
    .trim()
    .toLowerCase()
    .replace(/[\u200c\u200f\u200e]/g, "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک");

/**
 * Parses CSV/TSV contact exports from Google Contacts, Outlook, Apple/Excel,
 * and custom English/Persian/Arabic spreadsheets.
 */
export const parseCsvContacts = (rawText) => {
  const rows = parseCsvRows(rawText);
  if (rows.length < 2) {
    return {
      contacts: [],
      invalidCount: 0,
      intraFileDuplicateCount: 0,
      format: "csv",
    };
  }

  const headers = rows[0].map(normHeader);

  const fullNameCols = [];
  const firstNameCols = [];
  const middleNameCols = [];
  const lastNameCols = [];
  const orgCols = [];
  const phoneCols = [];
  const emailCols = [];
  const addressCols = [];
  const notesCols = [];

  headers.forEach((h, idx) => {
    if (
      h === "name" ||
      h === "full name" ||
      h === "full_name" ||
      h === "display name" ||
      h === "contact name" ||
      h === "نام کامل" ||
      h === "نام و نام خانوادگی" ||
      h === "نام" ||
      h === "الاسم" ||
      h === "الاسم الكامل"
    ) {
      fullNameCols.push(idx);
    } else if (h === "first name" || h === "given name" || h === "الاسم الاول") {
      firstNameCols.push(idx);
    } else if (h === "middle name" || h === "additional name") {
      middleNameCols.push(idx);
    } else if (
      h === "last name" ||
      h === "family name" ||
      h === "نام خانوادگی" ||
      h === "اسم العائلة"
    ) {
      lastNameCols.push(idx);
    } else if (h.includes("organization") || h === "company" || h === "شرکت") {
      orgCols.push(idx);
    } else if (
      (h.includes("phone") && !h.includes("type") && !h.includes("label")) ||
      h.includes("mobile") ||
      h.includes("tel") ||
      h.includes("whatsapp") ||
      h.includes("موبایل") ||
      h.includes("تلفن") ||
      h.includes("شماره") ||
      h.includes("جوال") ||
      h.includes("هاتف") ||
      h.includes("رقم")
    ) {
      phoneCols.push({ idx, meta: h });
    } else if (
      (h.includes("email") || h.includes("e-mail") || h.includes("ایمیل") || h.includes("البريد")) &&
      !h.includes("type") &&
      !h.includes("label")
    ) {
      emailCols.push(idx);
    } else if (
      (h.includes("address") &&
        (h.includes("formatted") || h === "address" || h.includes("street"))) ||
      h.includes("آدرس") ||
      h.includes("نشانی") ||
      h.includes("عنوان")
    ) {
      addressCols.push(idx);
    } else if (
      h.includes("note") ||
      h.includes("description") ||
      h.includes("یادداشت") ||
      h.includes("توضیح") ||
      h.includes("ملاحظات")
    ) {
      notesCols.push(idx);
    }
  });

  const contacts = [];
  const seenCanonical = new Set();
  let invalidCount = 0;
  let intraFileDuplicateCount = 0;

  for (let r = 1; r < rows.length; r += 1) {
    const cols = rows[r];
    const pickFirst = (indices) => {
      for (const idx of indices) {
        const val = String(cols[idx] || "").trim();
        if (val) return val;
      }
      return "";
    };

    const combinedName = [
      pickFirst(firstNameCols),
      pickFirst(middleNameCols),
      pickFirst(lastNameCols),
    ]
      .filter(Boolean)
      .join(" ")
      .trim();

    const fullName =
      pickFirst(fullNameCols) || combinedName || pickFirst(orgCols);

    const phoneCandidates = [];
    for (const pCol of phoneCols) {
      const val = String(cols[pCol.idx] || "").trim();
      if (!val) continue;
      // Google Contacts CSV may pack multiple phones in one cell with " ::: "
      const parts = val.split(":::").map((v) => v.trim()).filter(Boolean);
      for (const part of parts) {
        phoneCandidates.push({ value: part, meta: pCol.meta });
      }
    }

    const address = addressCols
      .map((idx) => String(cols[idx] || "").trim())
      .filter(Boolean)
      .join(", ");
    const notes = notesCols
      .map((idx) => String(cols[idx] || "").trim())
      .filter(Boolean)
      .join("\n");

    const email = cleanEmailValue(pickFirst(emailCols));

    const record = buildContactRecord({
      index: r,
      fullName,
      phoneCandidates,
      email,
      address,
      notes,
    });

    if (!record) {
      invalidCount += 1;
      continue;
    }
    if (seenCanonical.has(record.canonical_phone)) {
      intraFileDuplicateCount += 1;
      continue;
    }
    seenCanonical.add(record.canonical_phone);
    contacts.push(record);
  }

  return {
    contacts,
    invalidCount,
    intraFileDuplicateCount,
    format: "csv",
  };
};

export const parseContactsFile = (fileName = "", rawText = "") => {
  const lower = String(fileName || "").toLowerCase();
  const sample = String(rawText || "").slice(0, 500);
  if (
    lower.endsWith(".vcf") ||
    lower.endsWith(".vcard") ||
    /BEGIN:VCARD/i.test(sample)
  ) {
    return parseVcfContacts(rawText);
  }
  return parseCsvContacts(rawText);
};
