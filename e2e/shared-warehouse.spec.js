import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e-shared-qa";
const E2E_USER = process.env.E2E_OWNER_USER || "e2eowner";
const E2E_PASS = process.env.E2E_OWNER_PASS || "Password123!";
const API_BASE = process.env.E2E_API_URL || "http://localhost:4100/api";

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

test.describe("Multi-Branch Shared Warehouse E2E (Item 4.1)", () => {
  test.setTimeout(120_000);

  test("shares single inventory roll across branches without double-counting, enforces RBAC, and deducts stock on Branch 2 sale", async ({
    browser,
  }) => {
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();
    const ownerMonitor = attachStrictMonitors(ownerPage);

    // 1. Owner logs in
    await loginViaUI(ownerPage, E2E_USER, E2E_PASS);

    // 2. Owner creates Branch 2 and a Branch 2 salesman via authenticated API
    const setupData = await ownerPage.evaluate(
      async ({ tenant }) => {
        const headers = {
          "Content-Type": "application/json",
          "x-tenant-id": tenant,
        };
        const branchRes = await fetch("/api/manage/branches", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            name: "Salmiya Branch",
            location: "Salmiya",
            phone: "55551234",
          }),
        });
        const branchJson = await branchRes.json();
        if (!branchRes.ok) {
          throw new Error(`Branch creation failed: ${JSON.stringify(branchJson)}`);
        }
        const branch2 = branchJson.data;

        const staffRes = await fetch("/api/manage/staff", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            full_name: "Salmiya Seller",
            username: "salmiya_seller",
            password: "Password123!",
            role: "sales_man",
            branch_id: branch2.id,
          }),
        });
        const staffJson = await staffRes.json();
        if (!staffRes.ok) {
          throw new Error(`Staff creation failed: ${JSON.stringify(staffJson)}`);
        }

        // Also create a private item belonging only to Branch 1 (Main Branch)
        const privateRes = await fetch("/api/inventory", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            fabric_type: "Cotton",
            item_name: "Branch1 Private Roll",
            length_m: 15,
            cost_per_meter: 3,
            price_per_meter: 6,
            is_shared_all_branches: false,
            shared_branch_ids: [],
          }),
        });
        const privateJson = await privateRes.json();
        if (!privateRes.ok) {
          throw new Error(`Private item creation failed: ${JSON.stringify(privateJson)}`);
        }

        // Also create a customer in Branch 2 for completing the UI sale
        const customerRes = await fetch("/api/customers", {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            full_name: "Salmiya Buyer",
            phone: "66778899",
            branch_id: branch2.id,
          }),
        });
        const customerJson = await customerRes.json();
        if (!customerRes.ok) {
          throw new Error(`Customer creation failed: ${JSON.stringify(customerJson)}`);
        }

        return {
          branch2,
          privateItem: privateJson.data,
          customer: customerJson.data,
        };
      },
      { tenant: E2E_TENANT },
    );

    // 3. Owner goes to /inventory and creates a SHARED fabric item via AddItemModal UI
    await ownerPage.goto("/inventory");
    await ownerPage
      .locator(".inventory-header__actions button, button.inventory-btn--primary")
      .filter({ hasText: /افزودن|Add|إضافة/i })
      .first()
      .click();

    const modal = ownerPage.locator(".inventory-modal");
    await expect(modal).toBeVisible();

    // Branch sharing UI MUST appear since store now has 2 branches
    const shareBox = modal.locator(".inventory-share-box");
    await expect(shareBox).toBeVisible({ timeout: 10_000 });

    // Fill fabric fields
    await modal.locator(".suggestion-input input").first().fill("Silk");
    const itemNameInput = modal
      .locator('input[placeholder*="Italian"], input[placeholder*="ابریشم"], input[placeholder*="حرير"]')
      .first();
    if (await itemNameInput.isVisible().catch(() => false)) {
      await itemNameInput.fill("Shared Royal Silk");
    }

    const numberInputs = modal.locator('input[type="number"]');
    const numCount = await numberInputs.count();
    for (let i = 0; i < numCount; i += 1) {
      const val = await numberInputs.nth(i).inputValue();
      if (!val || val === "0") {
        await numberInputs.nth(i).fill("20");
      }
    }

    // Click "All branches (Shared)" (2nd mode button)
    await shareBox.locator(".inventory-share-box__mode").nth(1).click();

    const createRespPromise = ownerPage.waitForResponse(
      (res) => res.url().includes("/api/inventory") && res.request().method() === "POST",
    );
    await modal.locator('button[type="submit"]').click();
    const createResp = await createRespPromise;
    expect(createResp.status()).toBe(201);
    const sharedItem = (await createResp.json()).data;
    expect(sharedItem.is_shared_all_branches).toBe(true);
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // 4. Verify Owner "All Branches" table shows the shared item ONCE with shared badge
    const matchingRows = ownerPage
      .locator("tbody tr.inventory-item")
      .filter({ hasText: sharedItem.barcode });
    await expect(matchingRows).toHaveCount(1, { timeout: 10_000 });
    await expect(matchingRows.first().locator(".inventory-item__shared-badge")).toBeVisible();

    // 5. Open Branch 2 Salesman in a fresh browser context
    const sellerContext = await browser.newContext();
    const sellerPage = await sellerContext.newPage();
    const sellerMonitor = attachStrictMonitors(sellerPage);

    await loginViaUI(sellerPage, "salmiya_seller", "Password123!");

    // 5a. Branch 2 visits /inventory: sees Shared item, does NOT see Private item, and cannot Edit/Delete
    await sellerPage.goto("/inventory");
    const sellerSharedRow = sellerPage
      .locator("tbody tr.inventory-item")
      .filter({ hasText: sharedItem.barcode });
    await expect(sellerSharedRow).toHaveCount(1, { timeout: 10_000 });
    await expect(sellerSharedRow.first().locator(".inventory-item__shared-badge")).toBeVisible();

    // Private Branch 1 item must NOT be visible to Branch 2
    await expect(sellerPage.locator("tbody")).not.toContainText(
      setupData.privateItem.barcode,
    );

    // Non-owner in Branch 2 must NOT see Edit or Delete buttons on Branch 1's shared item
    await expect(
      sellerSharedRow.first().locator(".inventory-item__action-btn"),
    ).toHaveCount(1); // Only Print button!

    // 5b. Verify backend RBAC strictly returns 403 if Branch 2 tries PUT /api/inventory/:id
    const sellerCookies = await sellerContext.cookies();
    const cookieHeader = sellerCookies.map((c) => `${c.name}=${c.value}`).join("; ");
    const rbacRes = await sellerContext.request.put(
      `${API_BASE}/inventory/${sharedItem.id}`,
      {
        headers: {
          "x-tenant-id": E2E_TENANT,
          "Content-Type": "application/json",
          Cookie: cookieHeader,
        },
        data: { price_per_meter: 99 },
      },
    );
    expect(rbacRes.status()).toBe(403);

    // 5c. Branch 2 visits /sales, scans/searches the shared item by barcode, adds to cart & sells 5 meters!
    await sellerPage.goto("/sales");
    const searchInput = sellerPage
      .locator(".item-selector__search input, input[type='search'], input[placeholder*='Barcode'], input[placeholder*='بارکد'], input[placeholder*='باركود']")
      .first();
    await expect(searchInput).toBeVisible({ timeout: 10_000 });

    // Trigger barcode Enter scan on ItemSelector to add shared item to cart
    await searchInput.fill(sharedItem.barcode);
    await searchInput.press("Enter");

    // Verify item landed in cart table (hardware scanner Enter instant add worked!)
    const cartRow = sellerPage
      .locator(".sales-cart__table tbody tr")
      .filter({ hasText: sharedItem.barcode })
      .first();
    await expect(cartRow).toBeVisible({ timeout: 10_000 });

    // Change meters sold from 1 -> 5 directly in the UI cart row
    const metersInput = cartRow.locator('input[type="number"]').nth(1);
    await metersInput.fill("5");
    await expect(sellerPage.locator("body")).toContainText("100.000", {
      timeout: 5_000,
    });

    // Select customer in CustomerSelector
    const custSearch = sellerPage
      .locator('input[placeholder*="جست‌وجوی نام"], input[placeholder*="Search name"], input[placeholder*="بحث"]')
      .first();
    await custSearch.click();
    await custSearch.fill("Salmiya Buyer");
    const custOption = sellerPage
      .locator(".sales-dropdown__item")
      .filter({ hasText: "Salmiya Buyer" })
      .first();
    await expect(custOption).toBeVisible({ timeout: 10_000 });
    await custOption.click();

    // Click Complete Sale in UI and capture POST /api/sales response
    const saleRespPromise = sellerPage.waitForResponse(
      (res) => res.url().includes("/api/sales") && res.request().method() === "POST",
    );
    await sellerPage
      .locator("button")
      .filter({ hasText: /تکمیل فروش|Complete Sale|إتمام البيع/i })
      .first()
      .click();
    const saleResp = await saleRespPromise;
    expect(saleResp.status()).toBe(201);
    const saleJson = await saleResp.json();
    const createdInvoice = saleJson?.data?.invoice || saleJson?.invoice || saleJson?.data;
    expect(createdInvoice?.branch_id).toBe(setupData.branch2.id);

    // 6. Verify stock on the single shared roll decreased from 20m -> 15m!
    const refreshedItem = await ownerPage.evaluate(
      async ({ tenant, itemId }) => {
        const res = await fetch(`/api/inventory/${itemId}`, {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        const json = await res.json();
        return json.data;
      },
      { tenant: E2E_TENANT, itemId: sharedItem.id },
    );

    expect(parseFloat(refreshedItem.length_m)).toBeCloseTo(15, 2);

    ownerMonitor.assertClean();
    sellerMonitor.assertClean();

    await sellerContext.close();
    await ownerContext.close();
  });
});
