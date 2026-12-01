import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e-arabic-inv-qa";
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

test.describe("Kuwait MOCI Arabic Invoices & Thermal Receipt E2E (Item 5)", () => {
  test.setTimeout(90_000);

  test("auto-generates Arabic item_name_ar in UI & DB, issues valid Arabic PDF invoice, and prints 80mm receipt in Arabic even when UI is Persian", async ({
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

    // 2. Open AddItemModal on /inventory and verify live Arabic invoice name placeholder + persistence
    await page.goto("/inventory");
    await page
      .locator(".inventory-page__actions button.inventory-btn--primary")
      .first()
      .click();

    const modal = page.locator(".inventory-modal");
    await expect(modal).toBeVisible();

    const suggestionInputs = modal.locator(".suggestion-input input");
    await suggestionInputs.nth(0).fill("Silk");
    await suggestionInputs.nth(1).fill("Floral");
    await suggestionInputs.nth(2).fill("Black");

    // Verify Arabic invoice name input shows live Arabic auto-suggestion placeholder
    const arabicNameInput = modal.locator('input[dir="rtl"]').first();
    await expect(arabicNameInput).toBeVisible();
    const placeholder = await arabicNameInput.getAttribute("placeholder");
    expect(placeholder).toContain("حرير");
    expect(placeholder).toContain("زهري");
    expect(placeholder).toContain("أسود");

    const numberInputs = modal.locator('input[type="number"]');
    const numCount = await numberInputs.count();
    for (let i = 0; i < numCount; i += 1) {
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
    const createdItem = (await createResp.json()).data;
    expect(createdItem.item_name_ar).toContain("حرير");
    expect(createdItem.item_name_ar).toContain("زهري");
    expect(createdItem.item_name_ar).toContain("أسود");
    await expect(modal).toBeHidden({ timeout: 10_000 });

    // 3. Create a customer + invoice paid via K-Net, and verify InvoiceItem.item_name_ar & PDF endpoint
    const saleCheck = await page.evaluate(
      async ({ tenant, item }) => {
        const headers = {
          "Content-Type": "application/json",
          "x-tenant-id": tenant,
        };
        const branch = (
          await (await fetch("/api/manage/branches", { headers, credentials: "include" })).json()
        ).data[0];

        const customer = (
          await (
            await fetch("/api/customers", {
              method: "POST",
              headers,
              credentials: "include",
              body: JSON.stringify({
                full_name: "أحمد الكويتي",
                phone: "99887766",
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
                meters: 5,
                quantity: 1,
                price_per_meter: 15,
                discount: 0,
                total_price: 75,
              },
            ],
            payments: [{ method: "K-Net", amount: 75 }],
          }),
        });
        const saleJson = await saleRes.json();
        if (!saleRes.ok) throw new Error(JSON.stringify(saleJson));
        const invoice = saleJson.data?.invoice || saleJson.invoice || saleJson.data;

        const invDetails = (
          await (await fetch(`/api/sales/${invoice.id}`, { headers, credentials: "include" })).json()
        ).data;

        const pdfRes = await fetch(`/api/sales/invoices/${invoice.id}/pdf`, {
          headers: { "x-tenant-id": tenant },
          credentials: "include",
        });
        const pdfBuf = new Uint8Array(await pdfRes.arrayBuffer());
        const pdfHeader = String.fromCharCode(...pdfBuf.slice(0, 4));

        return {
          invoiceNumber: invoice.invoice_number,
          savedItemAr: invDetails?.items?.[0]?.item_name_ar,
          pdfStatus: pdfRes.status,
          pdfHeader,
          pdfSize: pdfBuf.length,
        };
      },
      { tenant: E2E_TENANT, item: createdItem },
    );

    expect(saleCheck.savedItemAr).toContain("حرير");
    expect(saleCheck.pdfStatus).toBe(200);
    expect(saleCheck.pdfHeader).toBe("%PDF");
    expect(saleCheck.pdfSize).toBeGreaterThan(5000);

    // 4. Open /invoices, intercept thermal 80mm iframe HTML, click 80mm button -> verify Arabic receipt!
    await page.goto("/invoices");
    const invRow = page
      .locator("tbody tr.invoices-row")
      .filter({ hasText: saleCheck.invoiceNumber })
      .first();
    await expect(invRow).toBeVisible({ timeout: 10_000 });

    await page.evaluate(() => {
      window.__capturedThermalHtml = "";
      const origAppend = document.body.appendChild.bind(document.body);
      document.body.appendChild = (node) => {
        const appended = origAppend(node);
        if (node && node.tagName === "IFRAME" && node.contentWindow) {
          node.contentWindow.print = () => {};
          const origWrite = node.contentWindow.document.write.bind(
            node.contentWindow.document,
          );
          node.contentWindow.document.write = (html) => {
            window.__capturedThermalHtml = String(html || "");
            return origWrite(html);
          };
        }
        return appended;
      };
    });

    await invRow.locator(".invoices-btn--thermal").click();
    await page.waitForFunction(
      () => typeof window.__capturedThermalHtml === "string" && window.__capturedThermalHtml.length > 100,
      { timeout: 10_000 },
    );

    const receiptHtml = await page.evaluate(() => window.__capturedThermalHtml);
    expect(receiptHtml).toContain('lang="ar"');
    expect(receiptHtml).toContain('dir="rtl"');
    expect(receiptHtml).toContain("فاتورة");
    expect(receiptHtml).toContain("حرير");
    expect(receiptHtml).toContain("كي نت");
    expect(receiptHtml).not.toContain("فاکتور"); // Persian UI must NOT bleed into customer receipt!

    monitor.assertClean();
  });
});
