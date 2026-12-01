import { normalizeToLatinDigits } from "./normalizeNumbers";

const round3 = (val) => Math.round((Number(val) || 0) * 1000) / 1000;

const toNum = (val, fallback = 0) => {
  if (val === null || val === undefined || String(val).trim() === "") return fallback;
  const n = parseFloat(normalizeToLatinDigits(String(val).trim()));
  return Number.isFinite(n) ? n : fallback;
};

const stripFormulaPrefix = (val) => {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  if (s.startsWith("'") && s.length > 1 && /^[=+\-@]/.test(s[1])) {
    return s.slice(1);
  }
  return s;
};

const HEADER_ALIASES = {
  item_name: ["item_name", "name", "product", "title", "نام", "نام پارچه", "اسم", "اسم القماش"],
  item_name_ar: ["item_name_ar", "name_ar", "arabic_name"],
  fabric_type: ["fabric_type", "fabric", "type", "material", "جنس", "نوع پارچه", "نوع القماش"],
  composition: ["composition", "ترکیب"],
  pattern: ["pattern", "طرح", "نقش"],
  color: ["color", "colour", "رنگ", "لون"],
  country_of_origin: ["country_of_origin", "country", "origin", "کشور", "کشور سازنده", "بلد المنشأ"],
  width_cm: ["width_cm", "width", "عرض"],
  unit: ["unit", "واحد"],
  roll_length_m: ["roll_length_m", "roll_length", "طول طاقه"],
  length_m: ["length_m", "length", "meters", "meter", "stock", "متراژ", "طول", "المخزون"],
  min_stock_level: ["min_stock_level", "min_stock", "حداقل موجودی"],
  cost_per_meter: ["cost_per_meter", "cost", "buy_price", "قیمت خرید", "سعر الشراء"],
  price_per_meter: ["price_per_meter", "price", "sell_price", "قیمت فروش", "سعر البيع"],
  sku: ["sku", "code", "کد کالا", "رمز"],
  description: ["description", "notes", "توضیحات", "وصف"],
  description_ar: ["description_ar", "notes_ar"],
};

const normalizeHeader = (raw) =>
  String(raw || "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const resolveFieldName = (header) => {
  const norm = normalizeHeader(header);
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.some((a) => normalizeHeader(a) === norm)) return field;
  }
  return null;
};

const parseCsvRows = (text) => {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/)[0] || "";
  const delimiter =
    (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length
      ? "\t"
      : (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length
        ? ";"
        : ",";

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
};

const normalizeRawItem = (raw) => {
  const fabricType = stripFormulaPrefix(raw.fabric_type) || "Fabric";
  const itemName = stripFormulaPrefix(raw.item_name) || fabricType;
  const lengthM = round3(toNum(raw.length_m, 0));
  if (!(lengthM > 0)) return null;

  const cost = Math.max(0, round3(toNum(raw.cost_per_meter, 0)));
  const price = Math.max(0, round3(toNum(raw.price_per_meter, 0)));
  const width =
    raw.width_cm !== undefined && raw.width_cm !== null && String(raw.width_cm).trim() !== ""
      ? Math.max(0, round3(toNum(raw.width_cm, 0)))
      : null;
  const rollLen =
    raw.roll_length_m !== undefined &&
    raw.roll_length_m !== null &&
    String(raw.roll_length_m).trim() !== ""
      ? Math.max(0, round3(toNum(raw.roll_length_m, 0)))
      : null;

  return {
    fabric_type: fabricType.substring(0, 100),
    item_name: itemName.substring(0, 255),
    item_name_ar: stripFormulaPrefix(raw.item_name_ar) || null,
    composition: stripFormulaPrefix(raw.composition) || null,
    pattern: stripFormulaPrefix(raw.pattern) || null,
    color: stripFormulaPrefix(raw.color) || null,
    country_of_origin: stripFormulaPrefix(raw.country_of_origin) || null,
    width_cm: width,
    unit: String(raw.unit || "").trim().toLowerCase() === "roll" ? "roll" : "meter",
    roll_length_m: rollLen,
    length_m: lengthM,
    min_stock_level: Math.max(0, Math.round(toNum(raw.min_stock_level, 5))),
    cost_per_meter: cost,
    price_per_meter: price,
    sku: stripFormulaPrefix(raw.sku) || null,
    description: stripFormulaPrefix(raw.description) || null,
    description_ar: stripFormulaPrefix(raw.description_ar) || null,
  };
};

/**
 * Parses a Qummash B2B JSON file or CSV/TSV spreadsheet into normalized inventory items.
 */
export const parseInventoryTransferFile = (content, filename = "") => {
  const trimmed = String(content || "").replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    throw new Error("The selected file is empty.");
  }

  const looksJson =
    filename.toLowerCase().endsWith(".json") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith("[");

  if (looksJson) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Invalid JSON file format.");
    }

    const rawItems = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.items)
        ? parsed.items
        : null;

    if (!rawItems) {
      throw new Error("JSON file does not contain a valid items list.");
    }

    const items = rawItems.map(normalizeRawItem).filter(Boolean);
    return {
      format: "json",
      sourceStore: parsed?.source_store || null,
      sourceInvoiceNumber: parsed?.source_invoice_number || null,
      items,
      skippedCount: rawItems.length - items.length,
    };
  }

  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) {
    throw new Error("CSV file must include a header row and at least one item row.");
  }

  const headers = rows[0].map(resolveFieldName);
  const rawItems = rows.slice(1).map((cols) => {
    const obj = {};
    headers.forEach((field, idx) => {
      if (field && cols[idx] !== undefined) {
        obj[field] = cols[idx];
      }
    });
    return obj;
  });

  const items = rawItems.map(normalizeRawItem).filter(Boolean);
  return {
    format: "csv",
    sourceStore: null,
    sourceInvoiceNumber: null,
    items,
    skippedCount: rawItems.length - items.length,
  };
};
