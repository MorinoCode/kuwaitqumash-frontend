import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e_email";
const E2E_USER = process.env.E2E_OWNER_USER || "e2eowner";
const E2E_PASS = process.env.E2E_OWNER_PASS || "Password123!";

test.describe("Invoice Email Notifications & Optional Customer Email E2E (Item 7)", () => {
  test.setTimeout(90_000);

  test("saves optional customer email, persists branch owner email settings, and tests Send Email UI in Sales preview and Invoices", async ({
    page,
  }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Login
    await page.goto("/login");
    const inputs = page.locator("form input");
    await expect(inputs.nth(0)).toBeVisible();
    await inputs.nth(0).fill(E2E_TENANT);
    await inputs.nth(1).fill(E2E_USER);
    await inputs.nth(2).fill(E2E_PASS);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/(home|dashboard)/, { timeout: 15_000 });

    // 2. Seed an inventory item via authenticated browser fetch
    const { branch: mainBranch, item: seededItem } = await page.evaluate(async ({ tenant }) => {
      const headers = {
        "Content-Type": "application/json",
        "x-tenant-id": tenant,
      };
      const branchRes = await fetch("/api/manage/branches", {
        headers,
        credentials: "include",
      });
      const branch = (await branchRes.json()).data[0];

      const itemRes = await fetch("/api/inventory", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          fabric_type: "Cotton",
          pattern: "Plain",
          color: "White",
          length_m: 30,
          quantity: 1,
          cost_per_meter: 1.5,
          price_per_meter: 4.0,
          unit: "meter",
          branch_id: branch.id,
        }),
      });
      if (!itemRes.ok) {
        throw new Error(`Seed inventory failed: ${await itemRes.text()}`);
      }
      const item = (await itemRes.json()).data;
      return { branch, item };
    }, { tenant: E2E_TENANT });

    // 3. Create a customer WITH optional email via UI on /customers
    await page.goto("/customers", { waitUntil: "networkidle" });
    await page.locator(".customers-page__btn--primary").click();
    const modal = page.locator(".customers-modal");
    await expect(modal).toBeVisible();

    await modal.locator("input").nth(0).fill("E2E Email Buyer");
    await modal.locator("input").nth(1).fill("99554433");
    await modal.locator('input[type="email"]').fill("buyer.e2e@example.com");
    await modal.locator('button[type="submit"]').click();
    await expect(modal).toBeHidden({ timeout: 10_000 });

    await expect(page.locator("table")).toContainText("E2E Email Buyer");
    await expect(page.locator("table")).toContainText("buyer.e2e@example.com");

    // Open customer detail page and verify email displays
    await page.locator("tr", { hasText: "E2E Email Buyer" }).click();
    await expect(page).toHaveURL(/\/customers\/\d+/, { timeout: 10_000 });
    await expect(page.locator(".customer-profile")).toContainText("buyer.e2e@example.com");

    // 4. Configure Branch Email Settings (customer auto-email + store owner email)
    await page.goto(`/manage/branch/${mainBranch.id}`, { waitUntil: "networkidle" });
    await expect(page.locator(".branch-detail__title")).toBeVisible();

    const customerAutoCheckbox = page
      .locator(".branch-detail__store-toggle input[type='checkbox']")
      .nth(1);
    await customerAutoCheckbox.check();
    const saveInfoPromise = page.waitForResponse(
      (res) => res.url().includes(`/api/manage/branches/${mainBranch.id}`) && res.request().method() === "PUT",
    );
    await page.locator(".branch-detail__store-toggle button.branch-detail__btn--primary").click();
    expect((await saveInfoPromise).ok()).toBeTruthy();

    // Switch to Receive Invoices tab and configure Store Owner Email
    await page.locator(".branch-detail__tab").nth(1).click();
    const ownerEmailCard = page.locator("section.branch-detail__card").nth(1);
    const ownerEmailInput = ownerEmailCard.locator('input[type="email"]');
    await expect(ownerEmailInput).toBeVisible();
    await ownerEmailInput.fill("owner.e2e@store.kw");
    await ownerEmailCard.locator('input[type="checkbox"]').check();

    const saveOwnerPromise = page.waitForResponse(
      (res) => res.url().includes(`/api/manage/branches/${mainBranch.id}`) && res.request().method() === "PUT",
    );
    await ownerEmailCard.locator("button.branch-detail__btn--primary").click();
    expect((await saveOwnerPromise).ok()).toBeTruthy();

    // Reload and confirm PostgreSQL persistence
    await page.reload({ waitUntil: "networkidle" });
    await expect(
      page.locator(".branch-detail__store-toggle input[type='checkbox']").nth(1),
    ).toBeChecked();

    await page.locator(".branch-detail__tab").nth(1).click();
    const reloadedCard = page.locator("section.branch-detail__card").nth(1);
    await expect(reloadedCard.locator('input[type="email"]')).toHaveValue("owner.e2e@store.kw");
    await expect(reloadedCard.locator('input[type="checkbox"]')).toBeChecked();

    // 5. Create a Proforma Quote on /sales and verify Send Email in InvoicePreviewModal
    await page.goto("/sales", { waitUntil: "networkidle" });
    const searchInputs = page.locator(".sales-search__input");
    await searchInputs.nth(0).fill(seededItem.barcode);
    await searchInputs.nth(0).press("Enter");
    await expect(page.locator(".sales-cart__table tbody tr").first()).toBeVisible({ timeout: 10_000 });

    await searchInputs.nth(1).click();
    await searchInputs.nth(1).fill("E2E Email Buyer");
    const custOpt = page.locator(".sales-dropdown__item").filter({ hasText: "E2E Email Buyer" }).first();
    await expect(custOpt).toBeVisible({ timeout: 10_000 });
    await custOpt.click();

    // Select Proforma payment mode (4th button)
    await page.locator(".sales-payment__mode-btn").nth(3).click();
    await page.locator("button.sales-btn--large.sales-btn--primary").click();

    const previewModal = page.locator(".sales-modal");
    await expect(previewModal).toBeVisible({ timeout: 10_000 });
    await expect(previewModal.locator("button.sales-btn--email")).toBeVisible();

    await previewModal.locator("button.sales-btn--email").click();
    await expect(previewModal.locator('input[type="email"]')).toHaveValue(
      "buyer.e2e@example.com",
    );

    const previewSendPromise = page.waitForResponse(
      (res) => res.url().includes("/send-email") && res.request().method() === "POST",
    );
    await previewModal.locator('button[type="submit"]').click();
    const previewSendRes = await previewSendPromise;
    expect([200, 503]).toContain(previewSendRes.status());

    // 6. Open /invoices, click Email button on row, verify pre-filled modal & submit
    await page.goto("/invoices", { waitUntil: "networkidle" });
    const row = page.locator("tr.invoices-row", { hasText: "E2E Email Buyer" }).first();
    await expect(row).toBeVisible({ timeout: 10_000 });

    await row.locator("button.invoices-btn--email").click();
    const emailModal = page.locator(".invoices-modal");
    await expect(emailModal).toBeVisible();
    await expect(emailModal.locator('input[type="email"]')).toHaveValue(
      "buyer.e2e@example.com",
    );

    const rowSendPromise = page.waitForResponse(
      (res) => res.url().includes("/send-email") && res.request().method() === "POST",
    );
    await emailModal.locator("button.invoices-btn--email-send").click();
    const rowSendRes = await rowSendPromise;
    expect([200, 503]).toContain(rowSendRes.status());

    expect(pageErrors, `Page errors: ${pageErrors.join("; ")}`).toEqual([]);
    const unexpectedConsoleErrors = consoleErrors.filter(
      (msg) => !msg.includes("503") && !msg.includes("Service Unavailable"),
    );
    expect(
      unexpectedConsoleErrors,
      `Console errors: ${unexpectedConsoleErrors.join("; ")}`,
    ).toEqual([]);
  });
});
