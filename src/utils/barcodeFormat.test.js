import { describe, it, expect } from "vitest";
import {
  isValidEan13,
  isValidUpcA,
  isValidEan8,
  resolveBarcodeRenderConfig,
} from "./barcodeFormat";

describe("barcodeFormat", () => {
  it("validates EAN-13 check digits accurately", () => {
    expect(isValidEan13("5901234123457")).toBe(true);
    expect(isValidEan13("5901234123458")).toBe(false);
    expect(isValidEan13("12345")).toBe(false);
    expect(isValidEan13("")).toBe(false);
  });

  it("validates UPC-A check digits accurately", () => {
    expect(isValidUpcA("036000291452")).toBe(true);
    expect(isValidUpcA("036000291453")).toBe(false);
    expect(isValidUpcA("1234")).toBe(false);
  });

  it("validates EAN-8 check digits accurately", () => {
    expect(isValidEan8("96385074")).toBe(true);
    expect(isValidEan8("96385075")).toBe(false);
    expect(isValidEan8("123")).toBe(false);
  });

  it("resolves EAN-13, UPC-A, EAN-8, CODE-128, and NOCODE fallback", () => {
    expect(resolveBarcodeRenderConfig("5901234123457")).toEqual({
      format: "EAN13",
      value: "5901234123457",
      standardLabel: "EAN-13",
    });
    expect(resolveBarcodeRenderConfig("036000291452")).toEqual({
      format: "UPC",
      value: "036000291452",
      standardLabel: "UPC-A",
    });
    expect(resolveBarcodeRenderConfig("96385074")).toEqual({
      format: "EAN8",
      value: "96385074",
      standardLabel: "EAN-8",
    });
    expect(resolveBarcodeRenderConfig("SLK-NVY-001")).toEqual({
      format: "CODE128",
      value: "SLK-NVY-001",
      standardLabel: "CODE-128",
    });
    expect(resolveBarcodeRenderConfig("   ***   ")).toEqual({
      format: "CODE128",
      value: "NOCODE",
      standardLabel: "CODE-128",
    });
  });
});
