import { describe, it, expect } from "vitest";
import { parseInventoryTransferFile } from "./inventoryTransferFile";

describe("parseInventoryTransferFile", () => {
  it("parses qummash-b2b-v1 JSON invoice transfer files cleanly", () => {
    const json = JSON.stringify({
      schema: "qummash-b2b-v1",
      source_store: "Wholesale Store A",
      source_invoice_number: "INV-2026-009",
      items: [
        {
          item_name: "Italian Silk",
          fabric_type: "Silk",
          length_m: 25,
          cost_per_meter: 8.5,
          price_per_meter: 0,
          sku: "SI-FLO-BLK-4K9M",
        },
      ],
    });

    const parsed = parseInventoryTransferFile(json, "b2b-invoice-INV-2026-009.json");
    expect(parsed.format).toBe("json");
    expect(parsed.sourceStore).toBe("Wholesale Store A");
    expect(parsed.sourceInvoiceNumber).toBe("INV-2026-009");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].cost_per_meter).toBe(8.5);
    expect(parsed.items[0].sku).toBe("SI-FLO-BLK-4K9M");
  });

  it("parses CSV files with UTF-8 BOM, Persian headers, and Arabic digits", () => {
    const csv =
      "\uFEFFنام پارچه,نوع پارچه,متراژ,قیمت خرید,قیمت فروش,کد کالا\r\n" +
      "ابریشم ایتالیایی,Silk,۱۵.۵,۶,۱۲,SI-IT-001\r\n";

    const parsed = parseInventoryTransferFile(csv, "fabrics.csv");
    expect(parsed.format).toBe("csv");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].item_name).toBe("ابریشم ایتالیایی");
    expect(parsed.items[0].length_m).toBe(15.5);
    expect(parsed.items[0].cost_per_meter).toBe(6);
    expect(parsed.items[0].price_per_meter).toBe(12);
    expect(parsed.items[0].sku).toBe("SI-IT-001");
  });

  it("skips zero-meter rows and strips Excel formula escape prefix", () => {
    const csv = "item_name,fabric_type,length_m\n'=Royal,Silk,10\nEmpty,Cotton,0\n";
    const parsed = parseInventoryTransferFile(csv, "test.csv");
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].item_name).toBe("=Royal");
    expect(parsed.skippedCount).toBe(1);
  });
});
