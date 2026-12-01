import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e-barcode-qa";
const E2E_USER = process.env.E2E_OWNER_USER || "e2eowner";
const E2E_PASS = process.env.E2E_OWNER_PASS || "Password123!";

function attachStrictMonitors(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const serverErrors = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });

  return {
    assertClean: () => {
      expect(pageErrors, `Page errors:\n${pageErrors.join("\n")}`).toEqual([]);
      expect(serverErrors, `HTTP 5xx errors:\n${serverErrors.join("\n")}`).toEqual([]);
      expect(consoleErrors, `Console errors:\n${consoleErrors.join("\n")}`).toEqual([]);
    },
  };
}

test.describe("GS1 EAN-13 Barcode & E-Commerce SKU E2E", () => {
  test.setTimeout(90_000);

  test("auto-generates GS1 EAN-13 + readable SKU, renders EAN-13 SVG label, and finds item by both barcode and SKU", async ({
    page,
  }) => {
    const monitor = attachStrictMonitors(page);

    // 1. Login
    await page.goto("/login");
    const inputs = page.locator("form input");
    await expect(inputs.nth(0)).toBeVisible();
    await inputs.nth(0).fill(E2E_TENANT);
    await inputs.nth(1).fill(E2E_USER);
    await inputs.nth(2).fill(E2E_PASS);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/(home|dashboard)/, { timeout: 15_000 });

    // 2. Navigate to /inventory and add a new fabric item leaving Barcode & SKU empty
    await page.goto("/inventory");
    await page
      .locator(".inventory-header__actions button, button.inventory-btn--primary")
      .filter({ hasText: /افزودن|Add|إضافة/i })
      .first()
      .click();

    const modal = page.locator(".inventory-modal");
    await expect(modal).toBeVisible();

    // Fill required fabric fields via suggestion/inputs
    const itemNameInput = modal.locator('input[placeholder*="Italian"], input[placeholder*="ابریشم"], input[placeholder*="حرير"]').first();
    if (await itemNameInput.isVisible().catch(() => false)) {
      await itemNameInput.fill("Italian Silk Royal");
    }

    // Select fabric_type (first SuggestionInput or input inside form)
    const fabricInput = modal.locator(".suggestion-input input").first();
    await fabricInput.fill("Silk");

    // Fill price_per_meter and length_m
    const numberInputs = modal.locator('input[type="number"]');
    const count = await numberInputs.count();
    for (let i = 0; i < count; i += 1) {
      const val = await numberInputs.nth(i).inputValue();
      if (!val || val === "0") {
        await numberInputs.nth(i).fill("15");
      }
    }

    const createRespPromise = page.waitForResponse(
      (res) => res.url().includes("/api/inventory") && res.request().method() === "POST",
    );
    await modal.locator('button[type="submit"]').click();
    const createResp = await createRespPromise;
    expect(createResp.status()).toBe(201);
    const createdJson = await createResp.json();
    const createdItem = createdJson.data;

    // Verify GS1 In-Store EAN-13 (13 digits starting with 200) and E-Commerce SKU generated!
    expect(createdItem.barcode).toMatch(/^200\d{10}$/);
    expect(createdItem.barcode_format).toBe("EAN13");
    expect(createdItem.sku).toMatch(/^SI-[A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]{4}$/);

    await expect(modal).toBeHidden({ timeout: 10_000 });

    // 3. Open Item Details page -> verify EAN-13 badge, SKU value, and rendered SVG label!
    await page.goto(`/inventory/item/${createdItem.id}`);
    await expect(page.locator("body")).toContainText(createdItem.barcode, {
      timeout: 10_000,
    });
    await expect(page.locator("body")).toContainText("EAN-13");
    await expect(page.locator("body")).toContainText(createdItem.sku);

    // Open Print Barcode Preview modal -> verify rendered EAN-13 SVG and SKU on label
    await page.locator(".item-details__actions .item-action-btn").first().click();
    await expect(
      page.locator(".print-preview-area .barcode-label__barcode-wrapper svg"),
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      page.locator(".print-preview-area .barcode-label__sku"),
    ).toContainText(createdItem.sku);

    // 4. Verify lookup by BOTH EAN-13 barcode AND SKU via live API in browser context!
    const lookupResult = await page.evaluate(
      async ({ barcode, sku, tenant }) => {
        const headers = { "x-tenant-id": tenant };
        const [r1, r2] = await Promise.all([
          fetch(`/api/inventory/barcode/${encodeURIComponent(barcode)}`, {
            headers,
            credentials: "include",
          }).then((r) => r.json()),
          fetch(`/api/inventory/barcode/${encodeURIComponent(sku)}`, {
            headers,
            credentials: "include",
          }).then((r) => r.json()),
        ]);
        return { byBarcodeId: r1?.data?.id, bySkuId: r2?.data?.id };
      },
      { barcode: createdItem.barcode, sku: createdItem.sku, tenant: E2E_TENANT },
    );

    expect(lookupResult.byBarcodeId).toBe(createdItem.id);
    expect(lookupResult.bySkuId).toBe(createdItem.id);

    monitor.assertClean();
  });
});
