import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e-import-qa";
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

test.describe("Bulk Contact Import (VCF & CSV) E2E", () => {
  test.setTimeout(90_000);

  test("imports VCF (Android v2.1 QP + iPhone v3.0 + extra phones + duplicate tagging + unchecked skip) and CSV", async ({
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

    // 2. Seed one existing customer manually to test real duplicate detection (+965 vs 8-digit)
    await page.goto("/customers");
    await page.locator(".customers-page__btn--primary").click();
    const createModal = page.locator(".customers-modal");
    const cInputs = createModal.locator(
      "form > input.customers-form__input, .customers-form__row input",
    );
    await cInputs.nth(0).fill("Existing Client");
    await cInputs.nth(1).fill("99112233");
    await createModal.locator('button[type="submit"]').click();
    await expect(createModal).toBeHidden({ timeout: 10_000 });
    await expect(
      page.locator("tr.customers-table__row", { hasText: "Existing Client" }),
    ).toBeVisible();

    // 3. Open Import Contacts modal and upload a multi-format real VCF buffer
    const vcfPayload = [
      "BEGIN:VCARD",
      "VERSION:2.1",
      // "احمد خیاط" in UTF-8 Quoted-Printable
      "FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=A7=D8=AD=D9=85=D8=AF=20=D8=AE=DB=8C=D8=A7=D8=B7",
      "TEL;WORK:+965 2244 5566",
      "TEL;CELL:+965 9988 7766",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Sara iPhone",
      "item1.TEL;type=CELL:+965 5544 3322",
      "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQAAAQABAAD",
      " /9j/fakebase64photo",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Mom Personal",
      "TEL:+965 6677 8899",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:Existing Duplicate Format",
      "TEL:+965 9911-2233",
      "END:VCARD",
      "BEGIN:VCARD",
      "VERSION:3.0",
      "FN:No Phone Person",
      "EMAIL:nophone@test.com",
      "END:VCARD",
    ].join("\r\n");

    await page
      .locator(".customers-page__actions button")
      .filter({ hasText: /ایمپورت|Import|استيراد/i })
      .first()
      .click();

    const importModal = page.locator(".import-contacts-modal");
    await expect(importModal).toBeVisible();

    await importModal.locator('input[type="file"]').setInputFiles({
      name: "phone-export.vcf",
      mimeType: "text/vcard",
      buffer: Buffer.from(vcfPayload, "utf-8"),
    });

    // Wait for preview step
    await expect(importModal.locator(".import-contacts__list")).toBeVisible({
      timeout: 10_000,
    });

    // Verify Persian QP name decoded, iPhone contact present, duplicate badged!
    await expect(importModal).toContainText("احمد خیاط");
    await expect(importModal).toContainText("Sara iPhone");
    await expect(importModal.locator(".import-contacts__dup-badge")).toHaveCount(1);

    // Uncheck personal contact "Mom Personal" so she is NOT imported
    await importModal
      .locator(".import-contacts__row", { hasText: "Mom Personal" })
      .locator('input[type="checkbox"]')
      .uncheck();

    // Create inline tag "مخاطبین گوشی" WITHOUT clicking + Add, AND check "tag existing duplicates"
    await importModal.locator(".customer-tag-picker__add-toggle").click();
    await importModal.locator(".customer-tag-picker__input").fill("مخاطبین گوشی");
    await importModal.locator('button[aria-label="Color #10b981"]').click();
    await importModal
      .locator(".import-contacts__checkbox-row input[type='checkbox']")
      .check();

    // Confirm import
    await importModal
      .locator(".import-contacts__footer .customers-page__btn--primary")
      .click();

    // Wait for Done summary
    await expect(importModal.locator(".import-contacts__done-step")).toBeVisible({
      timeout: 15_000,
    });
    const doneCounts = importModal.locator(".import-contacts__done-card strong");
    await expect(doneCounts.nth(0)).toHaveText("2"); // احمد خیاط + Sara iPhone
    await expect(doneCounts.nth(1)).toHaveText("1"); // Existing Client skipped
    await expect(doneCounts.nth(2)).toHaveText("1"); // Existing Client tagged!

    await importModal.locator(".import-contacts__done-step button").click();
    await expect(importModal).toBeHidden();

    // Verify table has احمد خیاط, Sara iPhone, Existing Client (ALL with green tag "مخاطبین گوشی"), and NO "Mom Personal"!
    const ahmadRow = page.locator("tr.customers-table__row", { hasText: "احمد خیاط" });
    await expect(ahmadRow).toBeVisible({ timeout: 10_000 });
    await expect(ahmadRow.locator(".customer-tag-badge", { hasText: "مخاطبین گوشی" })).toBeVisible();

    const existingRow = page.locator("tr.customers-table__row", { hasText: "Existing Client" });
    await expect(existingRow.locator(".customer-tag-badge", { hasText: "مخاطبین گوشی" })).toBeVisible();
    await expect(page.locator("tr.customers-table__row", { hasText: "Mom Personal" })).toHaveCount(0);

    // Open احمد خیاط detail page -> verify secondary phone "+96522445566" saved inside Notes!
    await ahmadRow.click();
    await expect(page).toHaveURL(/\/customers\/\d+$/);
    await expect(page.locator("body")).toContainText("Other phones: +96522445566");

    // 4. Go back to /customers and verify CSV import works too
    await page.goto("/customers");
    await page
      .locator(".customers-page__actions button")
      .filter({ hasText: /ایمپورت|Import|استيراد/i })
      .first()
      .click();

    const csvModal = page.locator(".import-contacts-modal");
    const csvPayload = "\uFEFFنام;موبایل;آدرس\nکریم پارچه‌فروش;99556677;السالمية\n";
    await csvModal.locator('input[type="file"]').setInputFiles({
      name: "customers.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvPayload, "utf-8"),
    });
    await expect(csvModal).toContainText("کریم پارچه‌فروش", { timeout: 10_000 });
    await csvModal
      .locator(".import-contacts__footer .customers-page__btn--primary")
      .click();
    await expect(csvModal.locator(".import-contacts__done-step")).toBeVisible({
      timeout: 15_000,
    });
    await csvModal.locator(".import-contacts__done-step button").click();
    await expect(
      page.locator("tr.customers-table__row", { hasText: "کریم پارچه‌فروش" }),
    ).toBeVisible({ timeout: 10_000 });

    monitor.assertClean();
  });
});
