export const isValidEan13 = (value) => {
  const str = String(value || "").trim();
  if (!/^\d{13}$/.test(str)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = str.charCodeAt(i) - 48;
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const check = String((10 - (sum % 10)) % 10);
  return check === str[12];
};

export const isValidUpcA = (value) => {
  const str = String(value || "").trim();
  if (!/^\d{12}$/.test(str)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i += 1) {
    const digit = str.charCodeAt(i) - 48;
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  const check = String((10 - (sum % 10)) % 10);
  return check === str[11];
};

export const isValidEan8 = (value) => {
  const str = String(value || "").trim();
  if (!/^\d{8}$/.test(str)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i += 1) {
    const digit = str.charCodeAt(i) - 48;
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  const check = String((10 - (sum % 10)) % 10);
  return check === str[7];
};

export const resolveBarcodeRenderConfig = (rawValue) => {
  const raw = String(rawValue || "").trim();
  if (isValidEan13(raw)) {
    return { format: "EAN13", value: raw, standardLabel: "EAN-13" };
  }
  if (isValidUpcA(raw)) {
    return { format: "UPC", value: raw, standardLabel: "UPC-A" };
  }
  if (isValidEan8(raw)) {
    return { format: "EAN8", value: raw, standardLabel: "EAN-8" };
  }
  const asciiOnly = raw.replace(/[^A-Za-z0-9._-]/g, "");
  return {
    format: "CODE128",
    value: asciiOnly.length > 0 ? asciiOnly : "NOCODE",
    standardLabel: "CODE-128",
  };
};
