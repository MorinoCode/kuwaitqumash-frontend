import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e_backdate";
const E2E_USER = process.env.E2E_OWNER_USER || "e2eowner";
const E2E_PASS = process.env.E2E_OWNER_PASS || "Password123!";

const getKuwaitYmdOffset = (daysBack = 0) => {
  const shifted = new Date(
    Date.now() + 3 * 60 * 60 * 1000 - daysBack * 24 * 60 * 60 * 1000,
  );
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

test.describe("Backdated Invoice Entry & Atomic Invoice Editing E2E (Item 9)", () => {
  test.setTimeout(90_000);

  test("creates backdated invoice for yesterday, verifies Shift Summary alignment, edits meters/payments atomically with stock reconciliation, and blocks sales_man from editing", async ({
    page,
  }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const yesterdayYmd = getKuwaitYmdOffset(1);
    const todayYmd = getKuwaitYmdOffset(0);

    // 1. Login as store_owner
    await page.goto("/login");
    const inputs = page.locator("form input");
    await expect(inputs.nth(0)).toBeVisible();
    await inputs.nth(0).fill(E2E_TENANT);
    await inputs.nth(1).fill(E2E_USER);
    await inputs.nth(2).fill(E2E_PASS);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/(home|dashboard)/, { timeout: 15_000 });

    // 2. Seed a 30m silk roll (10 KWD/m), a customer, and a sales_man user
    const fixture = await page.evaluate(async ({ tenant }) => {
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
              item_name: "Backdate Silk Roll",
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
              full_name: "Backdate Buyer",
              phone: "99665544",
              branch_id: branch.id,
            }),
          })
        ).json()
      ).data;

      await fetch("/api/manage/staff", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          full_name: "Cashier One",
          username: "cashier1",
          password: "Password123!",
          role: "sales_man",
          branch_id: branch.id,
        }),
      });

      return { branch, item, customer };
    }, { tenant: E2E_TENANT });

    // 3. Open /sales, pick YESTERDAY date, sell 10m (= 100 KWD Paid), verify stock drops 30m -> 20m
    await page.goto("/sales", { waitUntil: "networkidle" });
    await page.locator("button.sales-date-picker__pill").click();
    await expect(page.locator("#sales-invoice-date")).toHaveValue(yesterdayYmd);

    const searchInputs = page.locator(".sales-search__input");
    await searchInputs.nth(0).fill(fixture.item.barcode);
    await searchInputs.nth(0).press("Enter");
    const cartRow = page.locator(".sales-cart__table tbody tr").first();
    await expect(cartRow).toBeVisible({ timeout: 10_000 });
    await cartRow.locator('input[type="number"]').nth(1).fill("10");

    await searchInputs.nth(1).click();
    await searchInputs.nth(1).fill("Backdate Buyer");
    const custOpt = page.locator(".sales-dropdown__item").filter({ hasText: "Backdate Buyer" }).first();
    await expect(custOpt).toBeVisible({ timeout: 10_000 });
    await custOpt.click();

    const createPromise = page.waitForResponse(
      (res) => res.url().includes("/api/sales/create") && res.request().method() === "POST",
    );
    await page.locator("button.sales-btn--large.sales-btn--primary").click();
    const createRes = await createPromise;
    expect(createRes.status()).toBe(201);
    const createdJson = await createRes.json();
    const createdInv = createdJson.data?.invoice || createdJson.invoice;
    expect(createdInv.recorded_at).toBeTruthy();

    // Verify Shift Summary for YESTERDAY includes 100.000 KWD, while TODAY has 0.000 KWD
    const shiftCheck = await page.evaluate(
      async ({ tenant, yest, today, branchId }) => {
        const headers = { "x-tenant-id": tenant };
        const [yRes, tRes, invRes] = await Promise.all([
          fetch(`/api/sales/shift-summary?date=${yest}&branch_id=${branchId}`, { headers, credentials: "include" }).then((r) => r.json()),
          fetch(`/api/sales/shift-summary?date=${today}&branch_id=${branchId}`, { headers, credentials: "include" }).then((r) => r.json()),
          fetch(`/api/inventory?branch_id=${branchId}`, { headers, credentials: "include" }).then((r) => r.json()),
        ]);
        const roll = (invRes.data || []).find((i) => i.item_name === "Backdate Silk Roll");
        return {
          yNet: yRes.data.totals.net_sales,
          tNet: tRes.data.totals.net_sales,
          stockAfterSale: Number(roll?.length_m || 0) * Math.max(1, Number(roll?.quantity || 1)),
        };
      },
      { tenant: E2E_TENANT, yest: yesterdayYmd, today: todayYmd, branchId: fixture.branch.id },
    );
    expect(shiftCheck.yNet).toBe(100);
    expect(shiftCheck.tNet).toBe(0);
    expect(shiftCheck.stockAfterSale).toBeCloseTo(20, 2);

    // 4. Open /invoices, verify Backdated badge & Edit button, edit meters 10m -> 6m (60 KWD) + Match Total + reason
    await page.goto("/invoices", { waitUntil: "networkidle" });
    const row = page.locator("tr.invoices-row", { hasText: "Backdate Buyer" }).first();
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(row.locator(".invoices-row__audit-tag")).toBeVisible();

    await row.locator("button.invoices-btn--edit").click();
    const editModal = page.locator(".edit-inv-modal");
    await expect(editModal).toBeVisible({ timeout: 10_000 });

    // Change meters from 10 to 6 (= 60.000 KWD)
    const itemRow = editModal.locator(".edit-inv-item-row").first();
    await itemRow.locator('input[type="number"]').nth(0).fill("6");
    // Click Match Total to sync payment to 60.000 KWD
    await editModal.locator("button.edit-inv-mini-btn").first().click();
    // Fill edit reason
    await editModal.locator('.edit-inv-row-2').nth(1).locator('input').nth(1).fill("Corrected cut meters to 6m");

    const updatePromise = page.waitForResponse(
      (res) => res.url().includes(`/api/sales/invoices/${createdInv.id}`) && res.request().method() === "PUT",
    );
    await editModal.locator("button.invoices-btn--save-edit").click();
    const updateRes = await updatePromise;
    expect(updateRes.status()).toBe(200);
    await expect(editModal).toBeHidden({ timeout: 10_000 });

    // Verify updated total (60.000) & inventory stock reconciled back 20m -> 24m!
    await expect(row).toContainText("60.000");
    const stockAfterEdit = await page.evaluate(
      async ({ tenant, branchId }) => {
        const res = await fetch(`/api/inventory?branch_id=${branchId}`, {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        const roll = ((await res.json()).data || []).find(
          (i) => i.item_name === "Backdate Silk Roll",
        );
        return Number(roll?.length_m || 0) * Math.max(1, Number(roll?.quantity || 1));
      },
      { tenant: E2E_TENANT, branchId: fixture.branch.id },
    );
    expect(stockAfterEdit).toBeCloseTo(24, 2);

    // Re-open Edit modal and confirm Edit History log persisted
    await row.locator("button.invoices-btn--edit").click();
    await expect(page.locator(".edit-inv-history")).toContainText("Corrected cut meters to 6m");
    await page.locator(".edit-inv-modal .invoices-modal__close").click();

    // 5. Verify sales_man CANNOT see Edit button & gets 403 on PUT /api/sales/invoices/:id
    const salesmanCtx = await page.context().browser().newContext({
      baseURL: process.env.E2E_BASE_URL || "http://localhost:5173",
    });
    const salesmanPage = await salesmanCtx.newPage();
    await salesmanPage.goto("/login");
    const sInputs = salesmanPage.locator("form input");
    await sInputs.nth(0).fill(E2E_TENANT);
    await sInputs.nth(1).fill("cashier1");
    await sInputs.nth(2).fill("Password123!");
    await salesmanPage.locator('button[type="submit"]').click();
    await expect(salesmanPage).not.toHaveURL(/\/login/, { timeout: 15_000 });

    await salesmanPage.goto("/invoices", { waitUntil: "networkidle" });
    await expect(salesmanPage.locator("tr.invoices-row", { hasText: "Backdate Buyer" }).first()).toBeVisible({ timeout: 10_000 });
    expect(await salesmanPage.locator("button.invoices-btn--edit").count()).toBe(0);

    const apiBlockStatus = await salesmanPage.evaluate(
      async ({ tenant, invId }) => {
        const res = await fetch(`/api/sales/invoices/${invId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "x-tenant-id": tenant },
          credentials: "include",
          body: JSON.stringify({ notes: "unauthorized edit" }),
        });
        return res.status;
      },
      { tenant: E2E_TENANT, invId: createdInv.id },
    );
    expect(apiBlockStatus).toBe(403);
    await salesmanCtx.close();

    expect(pageErrors, `Page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });
});
