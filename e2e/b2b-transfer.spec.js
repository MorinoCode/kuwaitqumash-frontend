import fs from "fs";
import { test, expect } from "@playwright/test";

const SELLER_TENANT = process.env.E2E_SELLER_TENANT || "e2e-b2b-seller";
const BUYER_TENANT = process.env.E2E_BUYER_TENANT || "e2e-b2b-buyer";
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

async function loginViaUI(page, tenantSlug, username, password) {
  await page.goto("/login");
  const inputs = page.locator("form input");
  await expect(inputs.nth(0)).toBeVisible();
  await inputs.nth(0).fill(tenantSlug);
  await inputs.nth(1).fill(username);
  await inputs.nth(2).fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/(home|dashboard)/, { timeout: 15_000 });
}

test.describe("B2B Cross-Store Export & Import E2E (Item 4.3)", () => {
  test.setTimeout(120_000);

  test("Store A exports wholesale invoice as B2B file (hiding secret cost) and independent Store B imports it with auto-markup and SKU merge", async ({
    browser,
  }) => {
    // 1. Store A (Wholesale Seller) logs in, creates a fabric with secret cost 3.25 KWD, sells 12m at 10 KWD/m
    const sellerContext = await browser.newContext({ acceptDownloads: true });
    const sellerPage = await sellerContext.newPage();
    const sellerMonitor = attachStrictMonitors(sellerPage);

    await loginViaUI(sellerPage, SELLER_TENANT, E2E_USER, E2E_PASS);

    const sellerFixture = await sellerPage.evaluate(
      async ({ tenant }) => {
        const headers = {
          "Content-Type": "application/json",
          "x-tenant-id": tenant,
        };
        const branch = (
          await (await fetch("/api/manage/branches", { headers, credentials: "include" })).json()
        ).data[0];

        const item = (
          await (
            await fetch("/api/inventory", {
              method: "POST",
              headers,
              credentials: "include",
              body: JSON.stringify({
                fabric_type: "Silk",
                item_name: "Wholesale Damask Silk",
                pattern: "Floral",
                color: "Gold",
                length_m: 40,
                cost_per_meter: 3.25, // SECRET seller cost — MUST NOT leak in B2B export!
                price_per_meter: 10,
                branch_id: branch.id,
              }),
            })
          ).json()
        ).data;

        const customer = (
          await (
            await fetch("/api/customers", {
              method: "POST",
              headers,
              credentials: "include",
              body: JSON.stringify({
                full_name: "Independent Buyer Shop",
                phone: "55443322",
                branch_id: branch.id,
              }),
            })
          ).json()
        ).data;

        const saleRes = await fetch("/api/sales/create", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            customer_id: customer.id,
            branch_id: branch.id,
            items: [
              {
                id: item.id,
                meters: 12,
                quantity: 1,
                price_per_meter: 10,
                discount: 0,
                total_price: 120,
              },
            ],
            payments: [{ method: "Cash", amount: 120 }],
          }),
        });
        const saleJson = await saleRes.json();
        if (!saleRes.ok) {
          throw new Error(`Sale failed: ${JSON.stringify(saleJson)}`);
        }
        const invoice = saleJson.data?.invoice || saleJson.invoice || saleJson.data;
        return { item, invoice };
      },
      { tenant: SELLER_TENANT },
    );

    // 2. Store A navigates to /invoices and clicks the one-click B2B export button
    await sellerPage.goto("/invoices");
    const invRow = sellerPage
      .locator("tbody tr.invoices-row")
      .filter({ hasText: sellerFixture.invoice.invoice_number })
      .first();
    await expect(invRow).toBeVisible({ timeout: 10_000 });

    const downloadPromise = sellerPage.waitForEvent("download");
    await invRow.locator(".invoices-btn--b2b").click();
    const download = await downloadPromise;
    const suggestedFilename = download.suggestedFilename();
    expect(suggestedFilename).toMatch(/^b2b-invoice-.*\.json$/);

    const downloadedPath = await download.path();
    const rawFileText = fs.readFileSync(downloadedPath, "utf8");
    const b2bJson = JSON.parse(rawFileText);

    // CRITICAL PRIVACY & ACCURACY CHECKS
    expect(b2bJson.schema).toBe("qummash-b2b-v1");
    expect(b2bJson.source_invoice_number).toBe(sellerFixture.invoice.invoice_number);
    expect(rawFileText).not.toContain("3.25"); // Seller confidential cost MUST NOT leak!
    expect(b2bJson.items).toHaveLength(1);
    expect(b2bJson.items[0].length_m).toBe(12);
    expect(b2bJson.items[0].cost_per_meter).toBe(10); // Invoice unit price becomes Buyer cost!
    expect(b2bJson.items[0].price_per_meter).toBe(0);
    expect(b2bJson.items[0].sku).toBe(sellerFixture.item.sku);

    sellerMonitor.assertClean();
    await sellerContext.close();

    // 3. Independent Store B logs in, opens /inventory, uploads Store A's B2B file via ImportInventoryModal
    const buyerContext = await browser.newContext();
    const buyerPage = await buyerContext.newPage();
    const buyerMonitor = attachStrictMonitors(buyerPage);

    await loginViaUI(buyerPage, BUYER_TENANT, E2E_USER, E2E_PASS);
    await buyerPage.goto("/inventory");

    const importBtn = buyerPage
      .locator(".inventory-page__actions button")
      .filter({ hasText: /ورود فایل|Import File|استيراد ملف/i })
      .first();
    await expect(importBtn).toBeVisible({ timeout: 10_000 });

    // Verify all action buttons in header are laid out horizontally on the same row (not stacked vertically)
    const actionBoxes = await buyerPage
      .locator(".inventory-page__actions button")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().y));
    expect(actionBoxes.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < actionBoxes.length; i += 1) {
      expect(Math.abs(actionBoxes[i] - actionBoxes[0])).toBeLessThan(6);
    }

    await importBtn.click();

    const modal = buyerPage.locator(".b2b-import-modal");
    await expect(modal).toBeVisible();

    // Upload the real downloaded B2B file content from Store A
    await modal.locator('input[type="file"]').setInputFiles({
      name: suggestedFilename,
      mimeType: "application/json",
      buffer: Buffer.from(rawFileText, "utf8"),
    });

    // Preview table shows supplier invoice + cost 10
    await expect(modal.locator(".b2b-import-table tbody tr")).toHaveCount(1, {
      timeout: 10_000,
    });
    await expect(modal).toContainText(sellerFixture.invoice.invoice_number);

    // Click "+40%" quick retail markup -> 10 * 1.4 = 14
    await modal.locator(".b2b-import-markup-btn").filter({ hasText: "+40%" }).click();
    const priceInput = modal.locator(".b2b-import-num").nth(1);
    await expect(priceInput).toHaveValue("14");

    const importRespPromise = buyerPage.waitForResponse(
      (res) => res.url().includes("/api/inventory/import") && res.request().method() === "POST",
    );
    await modal.locator("button.inventory-btn--primary").click();
    const importResp = await importRespPromise;
    expect(importResp.status()).toBe(201);
    const importJson = await importResp.json();
    expect(importJson.data.created).toBe(1);
    expect(importJson.data.merged).toBe(0);
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Verify Store B's inventory row has 12m, cost 10, price 14, same SKU, fresh EAN-13 barcode
    const buyerItems1 = await buyerPage.evaluate(
      async ({ tenant }) => {
        const r = await fetch("/api/inventory", {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return (await r.json()).data;
      },
      { tenant: BUYER_TENANT },
    );
    expect(buyerItems1).toHaveLength(1);
    expect(parseFloat(buyerItems1[0].length_m)).toBeCloseTo(12, 2);
    expect(parseFloat(buyerItems1[0].cost_per_meter)).toBeCloseTo(10, 2);
    expect(parseFloat(buyerItems1[0].price_per_meter)).toBeCloseTo(14, 2);
    expect(buyerItems1[0].sku).toBe(sellerFixture.item.sku);
    expect(buyerItems1[0].barcode).not.toBe(sellerFixture.item.barcode);
    expect(buyerItems1[0].barcode).toMatch(/^200\d{10}$/);

    // 4. Re-import the same B2B file in Store B with merge_by_sku=true -> merges cleanly 12m -> 24m (still 1 item!)
    const mergeResp = await buyerPage.evaluate(
      async ({ tenant, item }) => {
        const r = await fetch("/api/inventory/import", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-tenant-id": tenant },
          credentials: "include",
          body: JSON.stringify({
            merge_by_sku: true,
            items: [{ ...item, price_per_meter: 14 }],
          }),
        });
        return { status: r.status, json: await r.json() };
      },
      { tenant: BUYER_TENANT, item: b2bJson.items[0] },
    );
    expect(mergeResp.status).toBe(201);
    expect(mergeResp.json.data.merged).toBe(1);

    const buyerItems2 = await buyerPage.evaluate(
      async ({ tenant }) => {
        const r = await fetch("/api/inventory", {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return (await r.json()).data;
      },
      { tenant: BUYER_TENANT },
    );
    expect(buyerItems2).toHaveLength(1);
    const mergedTotalMeters =
      parseFloat(buyerItems2[0].length_m) *
      Math.max(1, parseInt(buyerItems2[0].quantity, 10) || 1);
    expect(mergedTotalMeters).toBeCloseTo(24, 2);

    buyerMonitor.assertClean();
    await buyerContext.close();
  });
});
