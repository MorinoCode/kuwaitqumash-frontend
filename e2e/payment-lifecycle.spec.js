import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e-paylife-qa";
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

test.describe("Proforma, Credit/Unpaid, Partial Payments & Settlement E2E (Item 6)", () => {
  test.setTimeout(120_000);

  test("issues Proforma without deducting stock, converts to Partial (deducting stock), settles via UI modal to Paid, and verifies Unpaid credit flow", async ({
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

    // 2. Seed a 30m silk roll (10 KWD/m) and a customer
    const fixture = await page.evaluate(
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
                item_name: "Credit Test Silk",
                length_m: 30,
                cost_per_meter: 4,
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
                full_name: "Credit Buyer",
                phone: "66112233",
                branch_id: branch.id,
              }),
            })
          ).json()
        ).data;

        return { branch, item, customer };
      },
      { tenant: E2E_TENANT },
    );

    // 3. Go to /sales, scan item (5m = 50 KWD), select customer, choose Proforma mode, issue Proforma!
    await page.goto("/sales");
    const searchInput = page
      .locator(".item-selector__search input, input[placeholder*='Barcode'], input[placeholder*='بارکد'], input[placeholder*='باركود']")
      .first();
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill(fixture.item.barcode);
    await searchInput.press("Enter");

    const cartRow = page.locator(".sales-cart__table tbody tr").first();
    await expect(cartRow).toBeVisible({ timeout: 10_000 });
    await cartRow.locator('input[type="number"]').nth(1).fill("5");

    // Select customer
    const custSearch = page
      .locator('input[placeholder*="جست‌وجوی نام"], input[placeholder*="Search name"], input[placeholder*="بحث"]')
      .first();
    await custSearch.click();
    await custSearch.fill("Credit Buyer");
    const custOpt = page
      .locator(".sales-dropdown__item")
      .filter({ hasText: "Credit Buyer" })
      .first();
    await expect(custOpt).toBeVisible({ timeout: 10_000 });
    await custOpt.click();

    // Click "Proforma" pill (4th pill in .sales-payment__modes)
    await page.locator(".sales-payment__mode-btn").nth(3).click();

    const proformaRespPromise = page.waitForResponse(
      (res) => res.url().includes("/api/sales/create") && res.request().method() === "POST",
    );
    await page.locator("button.sales-btn--primary.sales-btn--large").click();
    const proformaResp = await proformaRespPromise;
    expect(proformaResp.status()).toBe(201);
    const proformaJson = await proformaResp.json();
    const proformaInv =
      proformaJson.data?.invoice || proformaJson.invoice || proformaJson.data;
    expect(proformaInv.status).toBe("Proforma");
    expect(proformaInv.invoice_number).toMatch(/^PRF-/);

    // Verify stock was NOT deducted (still 30m!)
    const stockAfterProforma = await page.evaluate(
      async ({ tenant, id }) => {
        const r = await fetch(`/api/inventory/${id}`, {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return parseFloat((await r.json()).data.length_m);
      },
      { tenant: E2E_TENANT, id: fixture.item.id },
    );
    expect(stockAfterProforma).toBeCloseTo(30, 2);

    // 4. Open /invoices -> Convert Proforma to Partially Paid (20 KWD paid, 30 KWD due)
    await page.goto("/invoices");
    const prfRow = page
      .locator("tbody tr.invoices-row")
      .filter({ hasText: proformaInv.invoice_number })
      .first();
    await expect(prfRow).toBeVisible({ timeout: 10_000 });
    await expect(prfRow.locator(".inv-status-badge--proforma")).toBeVisible();

    await prfRow.locator(".invoices-btn--convert").click();
    const convertModal = page.locator(".inv-pay-modal");
    await expect(convertModal).toBeVisible();

    // Select Partial Payment (2nd mode button), enter 20
    await convertModal.locator(".inv-pay-modal__mode").nth(1).click();
    await convertModal.locator('input[type="number"]').fill("20");

    const convertPromise = page.waitForResponse(
      (res) => res.url().includes(`/api/sales/invoices/${proformaInv.id}/convert-proforma`),
    );
    await convertModal.locator('button[type="submit"]').click();
    const convertRes = await convertPromise;
    expect(convertRes.status()).toBe(200);
    const convertedInv = (await convertRes.json()).data;
    expect(convertedInv.status).toBe("Partially Paid");
    expect(convertedInv.invoice_number).toMatch(/^INV-/);
    expect(convertedInv.paid_amount).toBeCloseTo(20, 2);
    expect(convertedInv.balance_due).toBeCloseTo(30, 2);
    await expect(convertModal).toBeHidden({ timeout: 10_000 });

    // Verify stock dropped atomically from 30m -> 25m!
    const stockAfterConvert = await page.evaluate(
      async ({ tenant, id }) => {
        const r = await fetch(`/api/inventory/${id}`, {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return parseFloat((await r.json()).data.length_m);
      },
      { tenant: E2E_TENANT, id: fixture.item.id },
    );
    expect(stockAfterConvert).toBeCloseTo(25, 2);

    // Verify Outstanding Balance badge shows 30.000
    await expect(page.locator(".invoices-outstanding-badge")).toContainText("30.000", {
      timeout: 10_000,
    });

    // 5. Click "Pay / تسویه" on the Partially Paid row -> pre-filled 30.000 -> confirm full settlement!
    const partialRow = page
      .locator("tbody tr.invoices-row")
      .filter({ hasText: convertedInv.invoice_number })
      .first();
    await expect(partialRow.locator(".inv-status-badge--partially_paid")).toBeVisible({
      timeout: 10_000,
    });
    await partialRow.locator(".invoices-btn--pay").click();

    const payModal = page.locator(".inv-pay-modal");
    await expect(payModal).toBeVisible();
    await expect(payModal.locator('input[type="number"]')).toHaveValue("30.000");

    const settlePromise = page.waitForResponse(
      (res) => res.url().includes(`/api/sales/invoices/${proformaInv.id}/payments`),
    );
    await payModal.locator('button[type="submit"]').click();
    const settleRes = await settlePromise;
    expect(settleRes.status()).toBe(200);
    const settledInv = (await settleRes.json()).data;
    expect(settledInv.status).toBe("Paid");
    expect(settledInv.balance_due).toBeCloseTo(0, 2);
    await expect(payModal).toBeHidden({ timeout: 10_000 });
    await expect(partialRow.locator(".inv-status-badge--paid")).toBeVisible({
      timeout: 10_000,
    });

    // 6. Verify Unpaid credit sale (4m = 40 KWD -> stock 25m -> 21m, status Unpaid -> 15 KWD partial -> 25 KWD Paid)
    const unpaidLifecycle = await page.evaluate(
      async ({ tenant, branchId, customerId, itemId }) => {
        const headers = {
          "Content-Type": "application/json",
          "x-tenant-id": tenant,
        };
        const createRes = await fetch("/api/sales/create", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            customer_id: customerId,
            branch_id: branchId,
            payment_mode: "unpaid",
            items: [{ id: itemId, meters: 4, quantity: 1, price_per_meter: 10, discount: 0, total_price: 40 }],
            payments: [],
          }),
        });
        const createJson = await createRes.json();
        const inv = createJson.data?.invoice || createJson.invoice || createJson.data;

        const p1 = (
          await (
            await fetch(`/api/sales/invoices/${inv.id}/payments`, {
              method: "POST",
              headers,
              credentials: "include",
              body: JSON.stringify({ method: "Cash", amount: 15 }),
            })
          ).json()
        ).data;

        const p2 = (
          await (
            await fetch(`/api/sales/invoices/${inv.id}/payments`, {
              method: "POST",
              headers,
              credentials: "include",
              body: JSON.stringify({ method: "K-Net", amount: 25 }),
            })
          ).json()
        ).data;

        const itemNow = (
          await (await fetch(`/api/inventory/${itemId}`, { headers, credentials: "include" })).json()
        ).data;

        return {
          initialStatus: inv.status,
          afterP1Status: p1.status,
          afterP1Due: p1.balance_due,
          afterP2Status: p2.status,
          afterP2Due: p2.balance_due,
          finalMeters: parseFloat(itemNow.length_m),
        };
      },
      {
        tenant: E2E_TENANT,
        branchId: fixture.branch.id,
        customerId: fixture.customer.id,
        itemId: fixture.item.id,
      },
    );

    expect(unpaidLifecycle.initialStatus).toBe("Unpaid");
    expect(unpaidLifecycle.afterP1Status).toBe("Partially Paid");
    expect(unpaidLifecycle.afterP1Due).toBeCloseTo(25, 2);
    expect(unpaidLifecycle.afterP2Status).toBe("Paid");
    expect(unpaidLifecycle.afterP2Due).toBeCloseTo(0, 2);
    expect(unpaidLifecycle.finalMeters).toBeCloseTo(21, 2);

    monitor.assertClean();
  });
});
