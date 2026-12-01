import useTenantStore from "../store/tenantStore";
import {
  buildArabicInvoiceItemName,
  toArabicPaymentMethod,
} from "./inventoryCategories";

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatKwd = (amount) => {
  const num = Number.parseFloat(amount);
  return Number.isFinite(num) ? num.toFixed(3) : "0.000";
};

const formatMeters = (value) => {
  const num = Number.parseFloat(value);
  return Number.isFinite(num) ? num.toFixed(2) : "0.00";
};

const RECEIPT_LABELS = {
  en: {
    invoice: "Invoice",
    date: "Date",
    customer: "Customer",
    phone: "Phone",
    branch: "Branch",
    cashier: "Cashier",
    item: "Item",
    qty: "Qty / M",
    total: "Total",
    subtotal: "Subtotal",
    discount: "Discount",
    netTotal: "Net Total (KWD)",
    payments: "Payments",
    thanks: "Thank you for shopping with us!",
    kwd: "KWD",
    meterAbbr: "m",
  },
  fa: {
    invoice: "فاکتور",
    date: "تاریخ",
    customer: "مشتری",
    phone: "تلفن",
    branch: "شعبه",
    cashier: "صندوق‌دار",
    item: "کالا",
    qty: "تعداد / متراژ",
    total: "جمع",
    subtotal: "مجموع اقلام",
    discount: "تخفیف",
    netTotal: "مبلغ نهایی (دینار)",
    payments: "پرداخت‌ها",
    thanks: "از خرید شما سپاسگزاریم!",
    kwd: "د.ک",
    meterAbbr: "متر",
  },
  ar: {
    invoice: "فاتورة",
    date: "التاريخ",
    customer: "العميل",
    phone: "الهاتف",
    branch: "الفرع",
    cashier: "الكاشير",
    item: "الصنف",
    qty: "الكمية / المتر",
    total: "المجموع",
    subtotal: "المجموع الفرعي",
    discount: "الخصم",
    netTotal: "الصافي (د.ك)",
    payments: "المدفوعات",
    thanks: "شكراً لتسوقكم معنا!",
    kwd: "د.ك",
    meterAbbr: "م",
  },
};

export const buildThermalReceiptHtml = (
  invoice,
  { storeName = "" } = {},
) => {
  // Kuwait MOCI regulation: customer-facing thermal receipts are always issued in Arabic (RTL)
  const normalizedLang = "ar";
  const labels = RECEIPT_LABELS.ar;
  const isRtl = true;

  const effectiveStoreName =
    storeName ||
    (typeof useTenantStore !== "undefined" && useTenantStore.getState?.()?.tenantName) ||
    (typeof useTenantStore !== "undefined" && useTenantStore.getState?.()?.tenantId) ||
    invoice?.tenant_name ||
    invoice?.branch?.name ||
    "";

  const items = Array.isArray(invoice?.items) ? invoice.items : [];
  const payments = Array.isArray(invoice?.payments) ? invoice.payments : [];
  const dateStr = invoice?.createdAt || invoice?.created_at
    ? new Date(invoice.createdAt || invoice.created_at).toLocaleString("ar-KW")
    : new Date().toLocaleString("ar-KW");

  let calculatedSubtotal = 0;

  const itemRows = items
    .map((item) => {
      const arabicName = buildArabicInvoiceItemName(item);
      const name = escapeHtml(arabicName);

      const metersVal = Number(item.meters_sold ?? item.meters ?? 0);
      const qtyVal = Number(item.quantity_sold ?? item.quantity ?? 1);

      let lineMetric = "";
      if (metersVal > 0) {
        if (qtyVal > 1) {
          lineMetric = `${escapeHtml(qtyVal)}x ${formatMeters(metersVal)}${labels.meterAbbr}`;
        } else {
          lineMetric = `${formatMeters(metersVal)}${labels.meterAbbr}`;
        }
      } else {
        lineMetric = `x${escapeHtml(qtyVal)}`;
      }

      let lineTotalVal = null;
      if (item.total_price != null && !Number.isNaN(Number(item.total_price))) {
        lineTotalVal = Number(item.total_price);
      } else if (item.line_total != null && !Number.isNaN(Number(item.line_total))) {
        lineTotalVal = Number(item.line_total);
      } else if (item.subtotal != null && !Number.isNaN(Number(item.subtotal))) {
        lineTotalVal = Number(item.subtotal);
      } else {
        const unitRate = Number(item.price_per_meter || item.unit_price || 0);
        const basis = metersVal > 0 ? metersVal : qtyVal;
        lineTotalVal = Math.max(0, unitRate * basis - Number(item.discount || 0));
      }

      calculatedSubtotal += lineTotalVal;
      const lineTotalStr = formatKwd(lineTotalVal);

      const unitRate = Number(item.price_per_meter || item.unit_price || 0);
      const rateSubtitle =
        unitRate > 0
          ? `<div class="sub-rate">@ ${formatKwd(unitRate)} /${labels.meterAbbr}</div>`
          : "";

      return `
        <tr>
          <td class="col-item">
            <div class="item-name">${name}</div>
            ${rateSubtitle}
          </td>
          <td class="col-qty">${lineMetric}</td>
          <td class="col-total">${lineTotalStr}</td>
        </tr>`;
    })
    .join("");

  const paymentRows = payments
    .map(
      (p) =>
        `<div class="row"><span>${escapeHtml(toArabicPaymentMethod(p.method || "Cash"))}${p.reference_number ? ` (#${escapeHtml(p.reference_number)})` : ""}</span><span>${formatKwd(p.amount)} ${labels.kwd}</span></div>`,
    )
    .join("");

  const discountVal = Number.parseFloat(invoice?.total_discount || 0);
  const netTotalVal = Number.parseFloat(invoice?.total_amount ?? calculatedSubtotal);
  const grossSubtotal = discountVal > 0 ? netTotalVal + discountVal : calculatedSubtotal;
  const isProforma = invoice?.status === "Proforma";
  const paidSum = payments.reduce((sum, p) => sum + (Number.parseFloat(p.amount) || 0), 0);
  const balanceDue =
    !isProforma && ["Unpaid", "Partially Paid"].includes(invoice?.status)
      ? Math.max(0, netTotalVal - paidSum)
      : 0;

  return `<!DOCTYPE html>
<html lang="${escapeHtml(normalizedLang)}" dir="${isRtl ? "rtl" : "ltr"}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(invoice?.invoice_number || "Receipt")}</title>
  <style>
    @page { size: 80mm auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body {
      width: 74mm;
      margin: 0 auto;
      padding: 4px 2px;
      font-family: 'Cairo', 'Tajawal', Tahoma, Arial, sans-serif;
      font-size: 11px;
      color: #000;
      background: #fff;
    }
    .center { text-align: center; }
    .store { font-size: 15px; font-weight: bold; margin-bottom: 2px; }
    .meta { font-size: 10px; line-height: 1.45; margin-bottom: 6px; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    th, td { padding: 3px 2px; vertical-align: top; }
    th { border-bottom: 1px solid #000; text-align: start; font-weight: bold; }
    .col-item { width: 48%; word-break: break-word; }
    .col-qty { width: 24%; text-align: center; white-space: nowrap; }
    .col-total { width: 28%; text-align: end; white-space: nowrap; }
    .item-name { font-weight: 500; }
    .sub-rate { font-size: 9px; color: #444; margin-top: 1px; }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    .grand { font-size: 13px; font-weight: bold; margin-top: 4px; border-top: 1px solid #000; padding-top: 4px; }
    .footer { margin-top: 10px; text-align: center; font-size: 10px; }
    .brand-tag { font-size: 8px; color: #666; margin-top: 3px; }
    @media print {
      body { width: 74mm; }
    }
  </style>
</head>
<body>
  <div class="center store">${escapeHtml(effectiveStoreName || invoice?.branch?.name || "")}</div>
  ${isProforma ? `<div class="center" style="font-weight:bold; font-size:12px; margin:2px 0;">فاتورة مبدئية (عرض سعر)</div>` : ""}
  ${
    invoice?.branch?.name && invoice.branch.name !== effectiveStoreName
      ? `<div class="center" style="font-size: 10.5px; color: #333; margin-bottom: 2px;">${escapeHtml(invoice.branch.name)}</div>`
      : ""
  }
  <div class="center meta">
    ${invoice?.branch?.location ? `${escapeHtml(invoice.branch.location)}<br/>` : ""}
    ${escapeHtml(labels.invoice)}: <strong>${escapeHtml(invoice?.invoice_number || "-")}</strong><br/>
    ${escapeHtml(labels.date)}: ${escapeHtml(dateStr)}
    ${invoice?.branch?.phone ? `<br/>${escapeHtml(labels.phone)}: ${escapeHtml(invoice.branch.phone)}` : ""}
    ${invoice?.creator?.full_name ? `<br/>${escapeHtml(labels.cashier)}: ${escapeHtml(invoice.creator.full_name)}` : ""}
    ${invoice?.customer?.full_name ? `<br/>${escapeHtml(labels.customer)}: ${escapeHtml(invoice.customer.full_name)}` : ""}
    ${invoice?.customer?.phone ? `<br/>${escapeHtml(labels.phone)}: ${escapeHtml(invoice.customer.phone)}` : ""}
  </div>
  <div class="divider"></div>
  <table>
    <thead>
      <tr>
        <th class="col-item">${escapeHtml(labels.item)}</th>
        <th class="col-qty">${escapeHtml(labels.qty)}</th>
        <th class="col-total">${escapeHtml(labels.total)}</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
    </tbody>
  </table>
  <div class="divider"></div>
  ${
    discountVal > 0
      ? `
      <div class="row"><span>${escapeHtml(labels.subtotal)}</span><span>${formatKwd(grossSubtotal)} ${labels.kwd}</span></div>
      <div class="row"><span>${escapeHtml(labels.discount)}</span><span>-${formatKwd(discountVal)} ${labels.kwd}</span></div>`
      : ""
  }
  <div class="row grand">
    <span>${escapeHtml(labels.netTotal)}</span>
    <span>${formatKwd(netTotalVal)} ${labels.kwd}</span>
  </div>
  ${paymentRows ? `<div class="divider"></div><div style="font-weight:bold;margin-bottom:2px;">${escapeHtml(labels.payments)}</div>${paymentRows}` : ""}
  ${
    balanceDue > 0.001
      ? `<div class="divider"></div>
         <div class="row"><span>المدفوع</span><span>${formatKwd(paidSum)} ${labels.kwd}</span></div>
         <div class="row grand"><span>المبلغ المتبقي</span><span>${formatKwd(balanceDue)} ${labels.kwd}</span></div>`
      : ""
  }
  <div class="divider"></div>
  <div class="footer">
    ${escapeHtml(labels.thanks)}
    ${effectiveStoreName ? `<div class="brand-tag">${escapeHtml(effectiveStoreName)}</div>` : ""}
  </div>
</body>
</html>`;
};

export const printThermalReceipt = (invoice, options = {}) => {
  if (!invoice || typeof document === "undefined") return false;

  const resolvedOptions = {
    lang: "ar",
    ...options,
  };

  const html = buildThermalReceiptHtml(invoice, resolvedOptions);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");

  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };

  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
  } else {
    iframe.srcdoc = html;
  }

  return true;
};

const SHIFT_LABELS = {
  en: {
    title: "END-OF-SHIFT Z-REPORT",
    branch: "Branch",
    date: "Date",
    shift: "Shift",
    preparedBy: "Prepared By",
    invoices: "Invoices",
    meters: "Meters Sold",
    grossSales: "Gross Sales",
    discounts: "Discounts",
    netSales: "Net Sales",
    collected: "Total Collected",
    refunds: "Refunds",
    netCollected: "Net Collected",
    unpaid: "New Unpaid",
    proforma: "Proforma Quotes",
    paymentMethods: "PAYMENT METHODS (NET)",
    cashCheck: "CASH RECONCILIATION",
    expectedCash: "Expected Cash",
    countedCash: "Counted Cash",
    variance: "Difference",
    itemsSold: "ITEMS SOLD",
    kwd: "KWD",
    meterAbbr: "m",
  },
  fa: {
    title: "گزارش پایان شیفت",
    branch: "شعبه",
    date: "تاریخ",
    shift: "بازه شیفت",
    preparedBy: "تنظیم‌کننده",
    invoices: "تعداد فاکتور",
    meters: "متراژ کل",
    grossSales: "فروش ناخالص",
    discounts: "تخفیف‌ها",
    netSales: "فروش خالص",
    collected: "کل دریافتی",
    refunds: "مرجوعی‌ها",
    netCollected: "خالص دریافتی",
    unpaid: "مانده نسیه امروز",
    proforma: "پیش‌فاکتورها",
    paymentMethods: "تفکیک روش‌های پرداخت (خالص)",
    cashCheck: "تطبیق صندوق نقدی",
    expectedCash: "نقدی سیستم",
    countedCash: "نقدی شمارش‌شده",
    variance: "اختلاف صندوق",
    itemsSold: "اقلام فروخته‌شده",
    kwd: "د.ک",
    meterAbbr: "متر",
  },
  ar: {
    title: "تقرير نهاية الوردية",
    branch: "الفرع",
    date: "التاريخ",
    shift: "فترة الوردية",
    preparedBy: "أُعد بواسطة",
    invoices: "عدد الفواتير",
    meters: "الأمتار المباعة",
    grossSales: "إجمالي المبيعات",
    discounts: "الخصومات",
    netSales: "صافي المبيعات",
    collected: "إجمالي التحصيل",
    refunds: "المرتجعات",
    netCollected: "صافي التحصيل",
    unpaid: "آجل اليوم",
    proforma: "عروض الأسعار",
    paymentMethods: "تفصيل طرق الدفع (الصافي)",
    cashCheck: "مطابقة الصندوق النقدي",
    expectedCash: "النقد المتوقع",
    countedCash: "النقد الفعلي",
    variance: "الفرق",
    itemsSold: "الأصناف المباعة",
    kwd: "د.ك",
    meterAbbr: "م",
  },
};

export const buildShiftSummaryThermalHtml = (summary, options = {}) => {
  const lang = options.lang === "fa" || options.lang === "en" ? options.lang : "ar";
  const isRtl = lang === "ar" || lang === "fa";
  const L = SHIFT_LABELS[lang] || SHIFT_LABELS.ar;
  const totals = summary?.totals || {};
  const methods = Array.isArray(summary?.payment_methods) ? summary.payment_methods : [];
  const items = Array.isArray(summary?.items_sold) ? summary.items_sold : [];
  const rec = summary?.cash_reconciliation || null;

  const pmRows = methods
    .map(
      (pm) => `
      <div class="row">
        <span>${escapeHtml(lang === "ar" ? pm.method_ar || pm.method : pm.method)}</span>
        <span dir="ltr">${formatKwd(pm.net)} ${L.kwd}</span>
      </div>`,
    )
    .join("");

  const itemRows = items
    .map(
      (it) => `
      <div class="item-row">
        <div class="item-name">${escapeHtml(lang === "ar" ? it.item_name_ar || it.item_name : it.item_name || it.item_name_ar)}</div>
        <div class="row sub">
          <span dir="ltr">${formatMeters(it.meters_sold)} ${L.meterAbbr} × ${Number(it.qty_sold || 0)}</span>
          <span dir="ltr">${formatKwd(it.total_amount)} ${L.kwd}</span>
        </div>
      </div>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(L.title)} ${escapeHtml(summary?.date || "")}</title>
<style>
  @page { size: 80mm auto; margin: 2mm; }
  * { box-sizing: border-box; }
  body {
    width: 74mm;
    margin: 0 auto;
    padding: 4px;
    font-family: 'Tahoma', 'Arial', sans-serif;
    font-size: 11px;
    color: #000;
    line-height: 1.45;
  }
  .center { text-align: center; }
  .store { font-size: 15px; font-weight: bold; }
  .title { font-size: 12px; font-weight: bold; margin-top: 2px; }
  .divider { border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .grand { font-size: 13px; font-weight: bold; }
  .section-head { font-weight: bold; margin-bottom: 3px; font-size: 11px; }
  .item-row { margin-bottom: 4px; }
  .item-name { font-weight: 600; }
  .sub { font-size: 10px; }
</style>
</head>
<body>
  <div class="center store">${escapeHtml(summary?.store_name || "")}</div>
  <div class="center title">${escapeHtml(L.title)}</div>
  <div class="divider"></div>
  <div class="row"><span>${escapeHtml(L.branch)}:</span><span>${escapeHtml(summary?.branch_name || "-")}</span></div>
  <div class="row"><span>${escapeHtml(L.date)}:</span><span dir="ltr">${escapeHtml(summary?.date || "-")}</span></div>
  <div class="row"><span>${escapeHtml(L.shift)}:</span><span dir="ltr">${escapeHtml(summary?.start_time || "00:00")} - ${escapeHtml(summary?.end_time || "23:59")}</span></div>
  <div class="row"><span>${escapeHtml(L.preparedBy)}:</span><span>${escapeHtml(summary?.generated_by || "-")}</span></div>
  <div class="divider"></div>
  <div class="row"><span>${escapeHtml(L.invoices)}:</span><span dir="ltr">${Number(totals.invoices_count || 0)}</span></div>
  <div class="row"><span>${escapeHtml(L.meters)}:</span><span dir="ltr">${formatMeters(totals.total_meters)} ${L.meterAbbr}</span></div>
  <div class="row"><span>${escapeHtml(L.grossSales)}:</span><span dir="ltr">${formatKwd(totals.gross_sales)} ${L.kwd}</span></div>
  ${Number(totals.total_discount || 0) > 0 ? `<div class="row"><span>${escapeHtml(L.discounts)}:</span><span dir="ltr">-${formatKwd(totals.total_discount)} ${L.kwd}</span></div>` : ""}
  <div class="row grand"><span>${escapeHtml(L.netSales)}:</span><span dir="ltr">${formatKwd(totals.net_sales)} ${L.kwd}</span></div>
  <div class="row"><span>${escapeHtml(L.collected)}:</span><span dir="ltr">${formatKwd(totals.total_collected)} ${L.kwd}</span></div>
  <div class="row"><span>${escapeHtml(L.refunds)} (${Number(totals.refund_count || 0)}):</span><span dir="ltr">-${formatKwd(totals.total_refunded)} ${L.kwd}</span></div>
  <div class="row grand"><span>${escapeHtml(L.netCollected)}:</span><span dir="ltr">${formatKwd(totals.net_collected)} ${L.kwd}</span></div>
  ${Number(totals.outstanding_created_today || 0) > 0 ? `<div class="row"><span>${escapeHtml(L.unpaid)}:</span><span dir="ltr">${formatKwd(totals.outstanding_created_today)} ${L.kwd}</span></div>` : ""}
  ${Number(totals.proforma_count || 0) > 0 ? `<div class="row"><span>${escapeHtml(L.proforma)}:</span><span dir="ltr">${Number(totals.proforma_count)}</span></div>` : ""}
  <div class="divider"></div>
  <div class="section-head">${escapeHtml(L.paymentMethods)}</div>
  ${pmRows}
  ${
    rec
      ? `<div class="divider"></div>
         <div class="section-head">${escapeHtml(L.cashCheck)}</div>
         <div class="row"><span>${escapeHtml(L.expectedCash)}:</span><span dir="ltr">${formatKwd(rec.expected_cash)} ${L.kwd}</span></div>
         <div class="row"><span>${escapeHtml(L.countedCash)}:</span><span dir="ltr">${formatKwd(rec.counted_cash)} ${L.kwd}</span></div>
         <div class="row grand"><span>${escapeHtml(L.variance)}:</span><span dir="ltr">${rec.variance > 0 ? "+" : ""}${formatKwd(rec.variance)} ${L.kwd}</span></div>`
      : ""
  }
  ${
    itemRows
      ? `<div class="divider"></div>
         <div class="section-head">${escapeHtml(L.itemsSold)} (${items.length})</div>
         ${itemRows}`
      : ""
  }
  <div class="divider"></div>
</body>
</html>`;
};

export const printShiftSummaryThermal = (summary, options = {}) => {
  if (!summary || typeof document === "undefined") return false;
  const html = buildShiftSummaryThermalHtml(summary, options);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };

  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
  } else {
    iframe.srcdoc = html;
  }
  return true;
};
