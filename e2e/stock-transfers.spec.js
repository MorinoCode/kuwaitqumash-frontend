import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e-transfer-qa";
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

async function loginViaUI(page, username, password) {
  await page.goto("/login");
  const inputs = page.locator("form input");
  await expect(inputs.nth(0)).toBeVisible();
  await inputs.nth(0).fill(E2E_TENANT);
  await inputs.nth(1).fill(username);
  await inputs.nth(2).fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/(home|dashboard)/, { timeout: 15_000 });
}

test.describe("Inter-Branch Stock Transfers E2E (Item 4.2)", () => {
  test.setTimeout(120_000);

  test("salesmen dispatch, receive with SKU deduplication, and cancel transfers atomically across branches", async ({
    browser,
  }) => {
    // 1. Owner provisions Branch 2, two salesmen (one per branch), and a 30m fabric roll in Branch 1
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();
    await loginViaUI(ownerPage, E2E_USER, E2E_PASS);

    const fixture = await ownerPage.evaluate(
      async ({ tenant }) => {
        const headers = {
          "Content-Type": "application/json",
          "x-tenant-id": tenant,
        };
        const branchesRes = await fetch("/api/manage/branches", {
          headers,
          credentials: "include",
        });
        const mainBranch = (await branchesRes.json()).data[0];

        const b2Res = await fetch("/api/manage/branches", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            name: "Hawally Branch",
            location: "Hawally",
            phone: "55112233",
          }),
        });
        const branch2 = (await b2Res.json()).data;

        await fetch("/api/manage/staff", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            full_name: "Main Seller",
            username: "main_seller",
            password: "Password123!",
            role: "sales_man",
            branch_id: mainBranch.id,
          }),
        });

        await fetch("/api/manage/staff", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            full_name: "Hawally Seller",
            username: "hawally_seller",
            password: "Password123!",
            role: "sales_man",
            branch_id: branch2.id,
          }),
        });

        const itemRes = await fetch("/api/inventory", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            fabric_type: "Velvet",
            item_name: "Royal Velvet Roll",
            pattern: "Plain",
            color: "Navy",
            length_m: 30,
            cost_per_meter: 4,
            price_per_meter: 9,
            branch_id: mainBranch.id,
          }),
        });
        const item = (await itemRes.json()).data;
        return { mainBranch, branch2, item };
      },
      { tenant: E2E_TENANT },
    );
    await ownerContext.close();

    // 2. Main Branch SALESMAN logs in and dispatches 10m to Hawally Branch via UI modal
    const mainContext = await browser.newContext();
    const mainPage = await mainContext.newPage();
    const mainMonitor = attachStrictMonitors(mainPage);
    await loginViaUI(mainPage, "main_seller", "Password123!");
    await mainPage.goto("/inventory");

    // Click "Transfer Stock" button
    const transferBtn = mainPage
      .locator(".inventory-page__actions button")
      .filter({ hasText: /انتقال بین شعب|Transfer Stock|نقل بين الفروع/i })
      .first();
    await expect(transferBtn).toBeVisible({ timeout: 10_000 });
    await transferBtn.click();

    const modal = mainPage.locator(".transfer-modal");
    await expect(modal).toBeVisible();

    // Add Royal Velvet Roll from picker list
    const pickerRow = modal
      .locator(".transfer-modal__picker-row")
      .filter({ hasText: fixture.item.barcode })
      .first();
    await expect(pickerRow).toBeVisible({ timeout: 10_000 });
    await pickerRow.locator(".transfer-modal__add-btn").click();

    // Set meters to 10 and dispatch
    const metersInput = modal.locator(".transfer-modal__meters-input").first();
    await metersInput.fill("10");

    const createTrPromise = mainPage.waitForResponse(
      (res) => res.url().includes("/api/inventory/transfers") && res.request().method() === "POST",
    );
    await modal.locator('button[type="submit"]').click();
    const createTrRes = await createTrPromise;
    expect(createTrRes.status()).toBe(201);
    const tr1 = (await createTrRes.json()).data;
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Verify source item stock dropped immediately from 30m -> 20m
    const afterDispatch1 = await mainPage.evaluate(
      async ({ tenant, id }) => {
        const r = await fetch(`/api/inventory/${id}`, {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return (await r.json()).data;
      },
      { tenant: E2E_TENANT, id: fixture.item.id },
    );
    expect(parseFloat(afterDispatch1.length_m)).toBeCloseTo(20, 2);

    // 3. Hawally Branch SALESMAN logs in, opens Transfers tab, and clicks "Receive Stock"
    const hawallyContext = await browser.newContext();
    const hawallyPage = await hawallyContext.newPage();
    const hawallyMonitor = attachStrictMonitors(hawallyPage);
    await loginViaUI(hawallyPage, "hawally_seller", "Password123!");
    await hawallyPage.goto("/inventory");

    const transfersTab = hawallyPage
      .locator(".inventory-tabs__tab")
      .filter({ hasText: /انتقال|Transfers|تحويلات/i })
      .first();
    await expect(transfersTab).toBeVisible({ timeout: 10_000 });
    await transfersTab.click();

    const trCard = hawallyPage
      .locator(".transfer-card")
      .filter({ hasText: tr1.transfer_number })
      .first();
    await expect(trCard).toBeVisible({ timeout: 10_000 });

    const receivePromise = hawallyPage.waitForResponse(
      (res) => res.url().includes(`/api/inventory/transfers/${tr1.id}/receive`) && res.request().method() === "POST",
    );
    await trCard.locator(".transfer-card__btn--receive").click();
    const receiveRes = await receivePromise;
    expect(receiveRes.status()).toBe(200);

    // Verify Branch 2 now has 1 roll with 10m and same SKU
    const b2ItemsAfter1 = await hawallyPage.evaluate(
      async ({ tenant }) => {
        const r = await fetch("/api/inventory", {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return (await r.json()).data;
      },
      { tenant: E2E_TENANT },
    );
    expect(b2ItemsAfter1.length).toBe(1);
    expect(parseFloat(b2ItemsAfter1[0].length_m)).toBeCloseTo(10, 2);
    expect(b2ItemsAfter1[0].sku).toBe(fixture.item.sku);
    expect(b2ItemsAfter1[0].barcode).not.toBe(fixture.item.barcode);

    // 4. Smart Deduplication: Main Branch sends 5m more of SAME roll; Hawally receives -> merges into 15m (still 1 item!)
    const tr2 = await mainPage.evaluate(
      async ({ tenant, toBranchId, itemId }) => {
        const r = await fetch("/api/inventory/transfers", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-tenant-id": tenant },
          credentials: "include",
          body: JSON.stringify({
            to_branch_id: toBranchId,
            items: [{ inventory_item_id: itemId, meters: 5 }],
          }),
        });
        return (await r.json()).data;
      },
      { tenant: E2E_TENANT, toBranchId: fixture.branch2.id, itemId: fixture.item.id },
    );

    const rec2Status = await hawallyPage.evaluate(
      async ({ tenant, tid }) => {
        const r = await fetch(`/api/inventory/transfers/${tid}/receive`, {
          method: "POST",
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return r.status;
      },
      { tenant: E2E_TENANT, tid: tr2.id },
    );
    expect(rec2Status).toBe(200);

    const b2ItemsAfter2 = await hawallyPage.evaluate(
      async ({ tenant }) => {
        const r = await fetch("/api/inventory", {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return (await r.json()).data;
      },
      { tenant: E2E_TENANT },
    );
    expect(b2ItemsAfter2.length).toBe(1);
    expect(parseFloat(b2ItemsAfter2[0].length_m)).toBeCloseTo(15, 2);

    // 5. Atomic Cancel: Main Branch dispatches 4m (15m -> 11m), then cancels -> stock restores back to 15m!
    const tr3 = await mainPage.evaluate(
      async ({ tenant, toBranchId, itemId }) => {
        const r = await fetch("/api/inventory/transfers", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-tenant-id": tenant },
          credentials: "include",
          body: JSON.stringify({
            to_branch_id: toBranchId,
            items: [{ inventory_item_id: itemId, meters: 4 }],
          }),
        });
        return (await r.json()).data;
      },
      { tenant: E2E_TENANT, toBranchId: fixture.branch2.id, itemId: fixture.item.id },
    );

    const cancelStatus = await mainPage.evaluate(
      async ({ tenant, tid }) => {
        const r = await fetch(`/api/inventory/transfers/${tid}/cancel`, {
          method: "POST",
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return r.status;
      },
      { tenant: E2E_TENANT, tid: tr3.id },
    );
    expect(cancelStatus).toBe(200);

    const finalMainItem = await mainPage.evaluate(
      async ({ tenant, id }) => {
        const r = await fetch(`/api/inventory/${id}`, {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        return (await r.json()).data;
      },
      { tenant: E2E_TENANT, id: fixture.item.id },
    );
    expect(parseFloat(finalMainItem.length_m)).toBeCloseTo(15, 2);

    mainMonitor.assertClean();
    hawallyMonitor.assertClean();

    await hawallyContext.close();
    await mainContext.close();
  });
});
