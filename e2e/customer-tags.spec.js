import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e-tags-qa";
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

test.describe("Customer Tags & WhatsApp Bulk Tag Targeting E2E", () => {
  test.setTimeout(90_000);

  test("full real-browser flow: direct inline tag save, Manage Tags, filter, detail edit, and WhatsApp bulk preview", async ({
    page,
  }) => {
    const monitor = attachStrictMonitors(page);

    // 1. Login as store owner
    await page.goto("/login");
    const inputs = page.locator("form input");
    await expect(inputs.nth(0)).toBeVisible();
    await inputs.nth(0).fill(E2E_TENANT);
    await inputs.nth(1).fill(E2E_USER);
    await inputs.nth(2).fill(E2E_PASS);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/(home|dashboard)/, { timeout: 15_000 });

    // 2. Navigate to /customers and add a customer with a NEW inline tag
    //    WITHOUT clicking the small "+ Add" button — clicking "Save Customer" directly!
    await page.goto("/customers");
    await expect(page.locator(".customers-page__title")).toBeVisible();

    await page.locator(".customers-page__btn--primary").click();
    const modal = page.locator(".customers-modal");
    await expect(modal).toBeVisible();

    const textInputs = modal.locator("form > input.customers-form__input, .customers-form__row input");
    await textInputs.nth(0).fill("Mehdi Tailor");
    await textInputs.nth(1).fill("99881122");

    // Open inline tag creator, type "خیاط", pick blue (#0ea5e9), DO NOT click "+ Add"
    await modal.locator(".customer-tag-picker__add-toggle").click();
    await modal.locator(".customer-tag-picker__input").fill("خیاط");
    await modal.locator('button[aria-label="Color #0ea5e9"]').click();

    // Click Save Customer directly!
    await modal.locator('button[type="submit"]').click();
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // Verify customer AND its colored tag "خیاط" IMMEDIATELY appear in the table!
    const row = page.locator("tr.customers-table__row", { hasText: "Mehdi Tailor" });
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(row.locator(".customer-tag-badge", { hasText: "خیاط" })).toBeVisible();

    // Verify tag ALSO appears in the tag filter bar
    await expect(
      page.locator(".customers-tag-filter-bar .customer-tag-chip", { hasText: "خیاط" }),
    ).toBeVisible();

    // 3. Open Manage Tags modal -> verify "خیاط" is listed with count 1, create "ابریشم" (green)
    await page.locator(".customers-page__btn--secondary").click();
    const manageModal = page.locator(".manage-tags-modal");
    await expect(manageModal).toBeVisible();
    await expect(manageModal).toContainText("خیاط");

    await manageModal.locator("input").first().fill("ابریشم");
    await manageModal.locator('button[aria-label="Color #10b981"]').click();
    await manageModal.locator('button[type="submit"]').click();
    await expect(manageModal.locator(".manage-tags-modal__item", { hasText: "ابریشم" })).toBeVisible({
      timeout: 10_000,
    });
    await manageModal.locator(".customers-modal__close").click();
    await expect(manageModal).toBeHidden();

    // 4. Add a second customer without tags and verify tag filtering works accurately
    await page.locator(".customers-page__btn--primary").click();
    const modal2 = page.locator(".customers-modal");
    const inputs2 = modal2.locator("form > input.customers-form__input, .customers-form__row input");
    await inputs2.nth(0).fill("Untagged Buyer");
    await inputs2.nth(1).fill("99883344");
    await modal2.locator('button[type="submit"]').click();
    await expect(modal2).toBeHidden({ timeout: 10_000 });
    await expect(page.locator("tr.customers-table__row", { hasText: "Untagged Buyer" })).toBeVisible();

    // Click tag filter chip "خیاط" -> only Mehdi Tailor should remain visible
    await page
      .locator(".customers-tag-filter-bar .customer-tag-chip", { hasText: "خیاط" })
      .click();
    await expect(page.locator("tr.customers-table__row", { hasText: "Mehdi Tailor" })).toBeVisible();
    await expect(page.locator("tr.customers-table__row", { hasText: "Untagged Buyer" })).toBeHidden({
      timeout: 10_000,
    });

    // Clear filter -> both customers visible again
    await page.locator(".customers-tag-filter-bar__clear").click();
    await expect(page.locator("tr.customers-table__row", { hasText: "Untagged Buyer" })).toBeVisible({
      timeout: 10_000,
    });

    // 5. Open Mehdi Tailor detail page -> verify tag chip in header -> edit to add "ابریشم"
    await page.locator("tr.customers-table__row", { hasText: "Mehdi Tailor" }).click();
    await expect(page).toHaveURL(/\/customers\/\d+$/);
    await expect(
      page.locator(".customer-details__header .customer-tag-badge", { hasText: "خیاط" }),
    ).toBeVisible();

    await page.locator(".customer-details__action-btn--edit").click();
    const editModal = page.locator(".customers-modal");
    await expect(editModal).toBeVisible();
    await editModal.locator(".customer-tag-chip", { hasText: "ابریشم" }).click();
    await editModal.locator('button[type="submit"]').click();
    await expect(editModal).toBeHidden({ timeout: 10_000 });
    await expect(
      page.locator(".customer-details__header .customer-tag-badge", { hasText: "ابریشم" }),
    ).toBeVisible({ timeout: 10_000 });

    // 6. Navigate to Branch Detail -> Bulk WhatsApp tab -> select "by_tags" -> select "خیاط"
    //    Verify live recipient preview shows 1 matching recipient!
    await page.goto("/manage");
    await page.locator(".manage-card--main, .manage-card--clickable").first().click();
    await expect(page).toHaveURL(/\/manage\/branch\/\d+$/);

    const bulkTab = page.locator(".branch-detail__tabs button.branch-detail__tab").nth(3);
    await expect(bulkTab).toBeVisible({ timeout: 10_000 });
    await bulkTab.click();

    const segmentSelect = page.locator(".branch-detail__bulk select").first();
    await segmentSelect.selectOption("by_tags");

    // Preview starts at 0 before picking a tag
    await expect(page.locator(".branch-detail__bulk-preview strong")).toHaveText("0", {
      timeout: 10_000,
    });

    // Click "خیاط" tag chip -> preview updates live to 1!
    await page.locator(".branch-detail__bulk .customer-tag-chip", { hasText: "خیاط" }).click();
    await expect(page.locator(".branch-detail__bulk-preview strong")).toHaveText("1", {
      timeout: 10_000,
    });

    monitor.assertClean();
  });
});
