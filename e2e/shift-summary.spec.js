import { test, expect } from "@playwright/test";

const E2E_TENANT = process.env.E2E_TENANT || "e2e_shift";
const E2E_USER = process.env.E2E_OWNER_USER || "e2eowner";
const E2E_PASS = process.env.E2E_OWNER_PASS || "Password123!";

test.describe("End-of-Shift / Daily Closing Summary E2E (Item 8)", () => {
  test.setTimeout(90_000);

  test("aggregates sales, payment methods, proforma exclusion, cash variance, thermal 80mm print, PDF & owner delivery modals", async ({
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

    // 2. Seed branch owner defaults, 2 items, 1 customer, and 3 sales (Paid Cash, Partial K-Net, Proforma)
    await page.evaluate(async ({ tenant }) => {
      const headers = {
        "Content-Type": "application/json",
        "x-tenant-id": tenant,
      };
      const branch = (
        await (await fetch("/api/manage/branches", { headers, credentials: "include" })).json()
      ).data[0];

      // Save branch owner email & WhatsApp phone
      await fetch(`/api/manage/branches/${branch.id}`, {
        method: "PUT",
        headers,
        credentials: "include",
        body: JSON.stringify({
          email_invoice_to_store_enabled: false,
          email_invoice_to_store_address: "owner.shift@store.kw",
          whatsapp_invoice_to_store_phone: "96599112233",
        }),
      });

      const silk = (
        await (
          await fetch("/api/inventory", {
            method: "POST",
            headers,
            credentials: "include",
            body: JSON.stringify({
              fabric_type: "Silk",
              item_name: "Royal Silk Shift",
              length_m: 40,
              cost_per_meter: 2,
              price_per_meter: 5,
              branch_id: branch.id,
            }),
          })
        ).json()
      ).data;

      const cotton = (
        await (
          await fetch("/api/inventory", {
            method: "POST",
            headers,
            credentials: "include",
            body: JSON.stringify({
              fabric_type: "Cotton",
              item_name: "White Cotton Shift",
              length_m: 40,
              cost_per_meter: 1,
              price_per_meter: 5,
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
              full_name: "Shift Test Buyer",
              phone: "99443322",
              branch_id: branch.id,
            }),
          })
        ).json()
      ).data;

      // Sale #1: Cash 50 KWD (10m Silk)
      const s1 = await fetch("/api/sales/create", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          customer_id: customer.id,
          branch_id: branch.id,
          payment_mode: "paid",
          items: [{ id: silk.id, meters: 10, price_per_meter: 5, discount: 0, total_price: 50, quantity: 1 }],
          payments: [{ method: "Cash", amount: 50 }],
        }),
      });
      if (!s1.ok) throw new Error(`Sale 1 failed: ${await s1.text()}`);

      // Sale #2: Partial 40 K-Net + 20 Unpaid (12m Cotton = 60 KWD)
      const s2 = await fetch("/api/sales/create", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          customer_id: customer.id,
          branch_id: branch.id,
          payment_mode: "partial",
          items: [{ id: cotton.id, meters: 12, price_per_meter: 5, discount: 0, total_price: 60, quantity: 1 }],
          payments: [{ method: "K-Net", amount: 40 }],
        }),
      });
      if (!s2.ok) throw new Error(`Sale 2 failed: ${await s2.text()}`);

      // Sale #3: Proforma 30 KWD (6m Silk) — must be excluded from Net Sales & Collected
      const s3 = await fetch("/api/sales/create", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          customer_id: customer.id,
          branch_id: branch.id,
          payment_mode: "proforma",
          items: [{ id: silk.id, meters: 6, price_per_meter: 5, discount: 0, total_price: 30, quantity: 1 }],
          payments: [],
        }),
      });
      if (!s3.ok) throw new Error(`Sale 3 failed: ${await s3.text()}`);
    }, { tenant: E2E_TENANT });

    // 3. Open sidebar drawer and click Shift Summary link
    const hamburger = page.locator("button.hamburger-btn");
    if (await hamburger.isVisible().catch(() => false)) {
      await hamburger.click();
    }
    const shiftLink = page.locator('a[href="/shift-summary"]').first();
    await expect(shiftLink).toBeVisible({ timeout: 10_000 });
    await shiftLink.click();
    await expect(page).toHaveURL(/\/shift-summary/, { timeout: 10_000 });
    await expect(page.locator(".shift-kpis")).toBeVisible({ timeout: 10_000 });

    // 4. Verify KPI totals & tables
    const kpiText = await page.locator(".shift-kpis").textContent();
    expect(kpiText).toContain("110.000"); // Net Sales (50 + 60, excluding 30 Proforma)
    expect(kpiText).toContain("90.000");  // Net Collected (50 Cash + 40 K-Net)
    expect(kpiText).toContain("20.000");  // New Unpaid Balance
    expect(kpiText).toContain("22.00 m"); // Total meters (10 + 12)

    const bodyText = await page.locator(".shift-page").textContent();
    expect(bodyText).toContain("Cash");
    expect(bodyText).toContain("50.000");
    expect(bodyText).toContain("K-Net");
    expect(bodyText).toContain("40.000");
    expect(bodyText).toContain("Royal Silk Shift");
    expect(bodyText).toContain("White Cotton Shift");

    // 5. Enter Counted Cash = 48.500 and verify live variance -1.500
    await page.locator("#counted-cash-input").fill("48.5");
    await expect(page.locator(".shift-cash-variance")).toContainText("-1.500");

    // 6. Test 80mm Thermal Print (capture iframe HTML synchronously without blocking native print dialog)
    await page.evaluate(() => {
      window.__capturedThermalHtml = "";
      const origAppend = document.body.appendChild.bind(document.body);
      document.body.appendChild = (node) => {
        const res = origAppend(node);
        if (node && String(node.tagName || "").toUpperCase() === "IFRAME" && node.contentWindow) {
          node.contentWindow.print = () => {};
          const doc = node.contentWindow.document;
          const origWrite = doc.write.bind(doc);
          doc.write = (html) => {
            window.__capturedThermalHtml = html;
            return origWrite(html);
          };
        }
        return res;
      };
    });
    await page.locator("button.shift-btn--thermal").click();
    await page.waitForTimeout(300);
    const thermalHtml = await page.evaluate(() => window.__capturedThermalHtml);
    expect(thermalHtml).toContain("110.000");
    expect(thermalHtml).toContain("48.500");
    expect(thermalHtml).toContain("-1.500");

    // 7. Test PDF download API returns 200 application/pdf
    const pdfPromise = page.waitForResponse(
      (res) => res.url().includes("/api/sales/shift-summary/pdf") && res.request().method() === "GET",
    );
    await page.locator("button.shift-btn--pdf").click();
    const pdfRes = await pdfPromise;
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");

    // 8. Test Send Email modal pre-fills branch owner email and submits
    await page.locator("button.shift-btn--email").click();
    const emailModal = page.locator(".shift-modal");
    await expect(emailModal).toBeVisible();
    await expect(emailModal.locator('input[type="email"]')).toHaveValue("owner.shift@store.kw");

    const emailPromise = page.waitForResponse(
      (res) => res.url().includes("/api/sales/shift-summary/send-email") && res.request().method() === "POST",
    );
    await emailModal.locator('button[type="submit"]').click();
    const emailRes = await emailPromise;
    expect([200, 503]).toContain(emailRes.status());
    await emailModal.locator(".shift-modal__close").click().catch(() => {});

    // 9. Test Send WhatsApp modal pre-fills branch owner phone
    await page.locator("button.shift-btn--wa").click();
    const waModal = page.locator(".shift-modal");
    await expect(waModal).toBeVisible();
    await expect(waModal.locator('input[type="tel"]')).toHaveValue("96599112233");
    await waModal.locator(".shift-modal__close").click();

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
