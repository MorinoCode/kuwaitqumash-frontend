import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import api from "../../api/axios";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import useBranchStore from "../../store/branchStore";
import { useBranches } from "../../hooks/useBranches";
import { printShiftSummaryThermal } from "../../utils/thermalPrint";
import {
  ClipboardCheck,
  Calendar,
  Clock,
  Printer,
  Download,
  Mail,
  MessageCircle,
  Loader2,
  RefreshCw,
  Wallet,
  CreditCard,
  Package,
  Users,
  X,
  Send,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import "./ShiftSummaryPage.css";

const getKuwaitTodayYmd = () => {
  const shifted = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getKuwaitYesterdayYmd = () => {
  const shifted = new Date(Date.now() + 3 * 60 * 60 * 1000 - 24 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const fmtKwd = (v) => (Number(v) || 0).toFixed(3);
const fmtMeters = (v) => (Number(v) || 0).toFixed(2);

const ShiftSummaryPage = () => {
  const { theme } = useTheme();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { activeBranchId } = useBranchStore();
  const { data: branches = [] } = useBranches();
  const isOwner = user?.role === "store_owner";

  const [date, setDate] = useState(() => getKuwaitTodayYmd());
  const [startTime, setStartTime] = useState("00:00");
  const [endTime, setEndTime] = useState("23:59");
  const [selectedBranchId, setSelectedBranchId] = useState(() =>
    activeBranchId ? String(activeBranchId) : "all",
  );
  const [countedCash, setCountedCash] = useState("");

  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pdfLoading, setPdfLoading] = useState(false);

  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [emailSending, setEmailSending] = useState(false);

  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waPhoneInput, setWaPhoneInput] = useState("");
  const [waSending, setWaSending] = useState(false);

  const effectiveBranchParam = useMemo(() => {
    if (!isOwner) return user?.branch_id ? String(user.branch_id) : undefined;
    return selectedBranchId || "all";
  }, [isOwner, selectedBranchId, user?.branch_id]);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        date,
        start_time: startTime,
        end_time: endTime,
      });
      if (effectiveBranchParam) params.set("branch_id", effectiveBranchParam);
      const res = await api.get(`/sales/shift-summary?${params.toString()}`);
      setSummary(res.data?.data || null);
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          t("shift_summary_load_failed") ||
          "Failed to load shift summary",
      );
    } finally {
      setLoading(false);
    }
  }, [date, startTime, endTime, effectiveBranchParam, t]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const expectedCash = useMemo(() => {
    const cashRow = (summary?.payment_methods || []).find(
      (pm) => pm.method === "Cash",
    );
    return cashRow ? Number(cashRow.net || 0) : 0;
  }, [summary]);

  const liveCashReconciliation = useMemo(() => {
    if (countedCash === "" || countedCash === null) return null;
    const parsed = Number.parseFloat(countedCash);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    const expected = Math.round(expectedCash * 1000) / 1000;
    const counted = Math.round(parsed * 1000) / 1000;
    return {
      expected_cash: expected,
      counted_cash: counted,
      variance: Math.round((counted - expected) * 1000) / 1000,
    };
  }, [countedCash, expectedCash]);

  const enrichedSummary = useMemo(() => {
    if (!summary) return null;
    return {
      ...summary,
      cash_reconciliation: liveCashReconciliation,
    };
  }, [summary, liveCashReconciliation]);

  const handlePrintThermal = () => {
    if (!enrichedSummary) return;
    printShiftSummaryThermal(enrichedSummary, {
      lang: i18n.language === "fa" || i18n.language === "en" ? i18n.language : "ar",
    });
  };

  const handleDownloadPdf = async () => {
    if (!summary) return;
    setPdfLoading(true);
    try {
      const params = new URLSearchParams({
        date,
        start_time: startTime,
        end_time: endTime,
      });
      if (effectiveBranchParam) params.set("branch_id", effectiveBranchParam);
      if (liveCashReconciliation) {
        params.set("counted_cash", String(liveCashReconciliation.counted_cash));
      }
      const res = await api.get(`/sales/shift-summary/pdf?${params.toString()}`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `shift-summary-${date}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success(
        t("pdf_downloaded_successfully") || "PDF downloaded successfully",
      );
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          t("pdf_download_failed") ||
          "Failed to download PDF",
      );
    } finally {
      setPdfLoading(false);
    }
  };

  const openEmailModal = () => {
    setEmailInput(summary?.delivery_defaults?.owner_email || "");
    setEmailModalOpen(true);
  };

  const openWaModal = () => {
    setWaPhoneInput(summary?.delivery_defaults?.owner_phone || "");
    setWaModalOpen(true);
  };

  const handleSendEmail = async (e) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    setEmailSending(true);
    try {
      await api.post("/sales/shift-summary/send-email", {
        date,
        start_time: startTime,
        end_time: endTime,
        branch_id:
          effectiveBranchParam === "all"
            ? "all"
            : effectiveBranchParam
              ? Number(effectiveBranchParam)
              : undefined,
        counted_cash: liveCashReconciliation?.counted_cash ?? null,
        email: emailInput.trim().toLowerCase(),
      });
      toast.success(
        t("shift_email_sent_success") ||
          "Shift summary sent via email successfully",
      );
      setEmailModalOpen(false);
    } catch (err) {
      const code = err.response?.data?.code;
      toast.error(
        code === "EMAIL_NOT_CONFIGURED"
          ? t("email_service_not_configured") ||
              err.response?.data?.message ||
              "Email service is not configured on the server yet."
          : err.response?.data?.message ||
              t("shift_email_send_failed") ||
              "Failed to send shift summary email",
      );
    } finally {
      setEmailSending(false);
    }
  };

  const handleSendWhatsApp = async (e) => {
    e.preventDefault();
    if (!waPhoneInput.trim()) return;
    setWaSending(true);
    try {
      await api.post("/sales/shift-summary/send-whatsapp", {
        date,
        start_time: startTime,
        end_time: endTime,
        branch_id:
          effectiveBranchParam === "all"
            ? "all"
            : effectiveBranchParam
              ? Number(effectiveBranchParam)
              : undefined,
        counted_cash: liveCashReconciliation?.counted_cash ?? null,
        phone: waPhoneInput.trim(),
      });
      toast.success(
        t("shift_wa_sent_success") ||
          "Shift summary sent via WhatsApp successfully",
      );
      setWaModalOpen(false);
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          t("shift_wa_send_failed") ||
          "Failed to send shift summary via WhatsApp",
      );
    } finally {
      setWaSending(false);
    }
  };

  const applyPreset = (start, end) => {
    setStartTime(start);
    setEndTime(end);
  };

  const totals = summary?.totals || {};
  const paymentMethods = summary?.payment_methods || [];
  const itemsSold = summary?.items_sold || [];
  const staffBreakdown = summary?.staff_breakdown || [];

  return (
    <div
      className={`shift-page shift-page--${theme}`}
      dir={i18n.language === "ar" || i18n.language === "fa" ? "rtl" : "ltr"}
    >
      <header className="shift-header">
        <div className="shift-header__titles">
          <h1 className="shift-title">
            <ClipboardCheck size={26} className="shift-title__icon" />
            {t("shift_summary_title") || "End-of-Shift Summary"}
          </h1>
          <p className="shift-subtitle">
            {summary?.branch_name || t("loading")} • {date} ({startTime} – {endTime})
          </p>
        </div>

        <div className="shift-header__actions">
          <button
            type="button"
            className="shift-btn shift-btn--secondary"
            onClick={fetchSummary}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? "shift-spin" : ""} />
            <span>{t("refresh") || "Refresh"}</span>
          </button>
          <button
            type="button"
            className="shift-btn shift-btn--thermal"
            onClick={handlePrintThermal}
            disabled={!summary || loading}
          >
            <Printer size={16} />
            <span>{t("print_thermal") || "Thermal 80mm"}</span>
          </button>
          <button
            type="button"
            className="shift-btn shift-btn--pdf"
            onClick={handleDownloadPdf}
            disabled={!summary || loading || pdfLoading}
          >
            {pdfLoading ? (
              <Loader2 size={16} className="shift-spin" />
            ) : (
              <Download size={16} />
            )}
            <span>{t("download_pdf") || "PDF"}</span>
          </button>
          <button
            type="button"
            className="shift-btn shift-btn--email"
            onClick={openEmailModal}
            disabled={!summary || loading}
          >
            <Mail size={16} />
            <span>{t("send_email") || "Send Email"}</span>
          </button>
          <button
            type="button"
            className="shift-btn shift-btn--wa"
            onClick={openWaModal}
            disabled={!summary || loading}
          >
            <MessageCircle size={16} />
            <span>{t("send_whatsapp") || "WhatsApp"}</span>
          </button>
        </div>
      </header>

      <section className="shift-filters">
        <div className="shift-filter-group">
          <label>
            <Calendar size={14} /> {t("date") || "Date"}
          </label>
          <div className="shift-date-row">
            <input
              type="date"
              className="shift-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <button
              type="button"
              className="shift-pill"
              onClick={() => setDate(getKuwaitTodayYmd())}
            >
              {t("today") || "Today"}
            </button>
            <button
              type="button"
              className="shift-pill"
              onClick={() => setDate(getKuwaitYesterdayYmd())}
            >
              {t("yesterday") || "Yesterday"}
            </button>
          </div>
        </div>

        <div className="shift-filter-group">
          <label>
            <Clock size={14} /> {t("shift_time_window") || "Shift Hours"}
          </label>
          <div className="shift-time-row">
            <input
              type="time"
              className="shift-input shift-input--time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              aria-label={t("shift_start_time") || "Shift start time"}
            />
            <span>–</span>
            <input
              type="time"
              className="shift-input shift-input--time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              aria-label={t("shift_end_time") || "Shift end time"}
            />
            <button
              type="button"
              className={`shift-pill ${startTime === "00:00" && endTime === "23:59" ? "shift-pill--active" : ""}`}
              onClick={() => applyPreset("00:00", "23:59")}
            >
              {t("shift_full_day") || "Full Day"}
            </button>
            <button
              type="button"
              className={`shift-pill ${startTime === "09:00" && endTime === "15:00" ? "shift-pill--active" : ""}`}
              onClick={() => applyPreset("09:00", "15:00")}
            >
              {t("shift_morning") || "Morning"}
            </button>
            <button
              type="button"
              className={`shift-pill ${startTime === "15:00" && endTime === "23:00" ? "shift-pill--active" : ""}`}
              onClick={() => applyPreset("15:00", "23:00")}
            >
              {t("shift_evening") || "Evening"}
            </button>
          </div>
        </div>

        {isOwner && (
          <div className="shift-filter-group">
            <label>{t("branch") || "Branch"}</label>
            <select
              className="shift-input"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              aria-label={t("branch") || "Branch"}
            >
              <option value="all">{t("all_branches") || "All Branches"}</option>
              {branches.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {loading ? (
        <div className="shift-loading">
          <Loader2 size={28} className="shift-spin" />
          <span>{t("loading") || "Loading..."}</span>
        </div>
      ) : summary ? (
        <>
          <section className="shift-kpis">
            <div className="shift-kpi shift-kpi--brand">
              <span className="shift-kpi__label">
                {t("shift_net_sales") || "Net Sales"}
              </span>
              <strong className="shift-kpi__value" dir="ltr">
                {fmtKwd(totals.net_sales)} <small>{t("kwd")}</small>
              </strong>
              <span className="shift-kpi__meta">
                {totals.invoices_count || 0} {t("invoices")} •{" "}
                <span dir="ltr">{fmtMeters(totals.total_meters)} m</span>
              </span>
            </div>

            <div className="shift-kpi shift-kpi--collected">
              <span className="shift-kpi__label">
                {t("shift_net_collected") || "Net Collected"}
              </span>
              <strong className="shift-kpi__value" dir="ltr">
                {fmtKwd(totals.net_collected)} <small>{t("kwd")}</small>
              </strong>
              <span className="shift-kpi__meta">
                {t("shift_gross_collected") || "Collected"}:{" "}
                <span dir="ltr">{fmtKwd(totals.total_collected)}</span>
                {Number(totals.prior_balance_collected || 0) > 0.001
                  ? ` (+${fmtKwd(totals.prior_balance_collected)} ${t("shift_prior_settlements") || "prior"})`
                  : ""}
              </span>
            </div>

            <div className="shift-kpi shift-kpi--refund">
              <span className="shift-kpi__label">
                {t("refunds") || "Refunds"}
              </span>
              <strong className="shift-kpi__value" dir="ltr">
                {fmtKwd(totals.total_refunded)} <small>{t("kwd")}</small>
              </strong>
              <span className="shift-kpi__meta">
                {totals.refund_count || 0} {t("shift_refund_ops") || "refund(s)"} •{" "}
                {t("discounts") || "Discounts"}:{" "}
                <span dir="ltr">{fmtKwd(totals.total_discount)}</span>
              </span>
            </div>

            <div className="shift-kpi shift-kpi--credit">
              <span className="shift-kpi__label">
                {t("shift_new_unpaid") || "New Unpaid Balance"}
              </span>
              <strong className="shift-kpi__value" dir="ltr">
                {fmtKwd(totals.outstanding_created_today)} <small>{t("kwd")}</small>
              </strong>
              <span className="shift-kpi__meta">
                {totals.outstanding_count || 0} {t("inv_status_unpaid") || "Unpaid"} •{" "}
                {t("inv_status_proforma") || "Proforma"}: {totals.proforma_count || 0}
              </span>
            </div>
          </section>

          <section className="shift-card shift-cash-box">
            <div className="shift-card__head">
              <h2>
                <Wallet size={18} />
                {t("cash_reconciliation_title") || "Cash Drawer Reconciliation (Optional)"}
              </h2>
            </div>
            <div className="shift-cash-grid">
              <div className="shift-cash-stat">
                <span>{t("expected_cash_drawer") || "Expected Cash in Drawer"}</span>
                <strong dir="ltr">
                  {fmtKwd(expectedCash)} {t("kwd")}
                </strong>
              </div>
              <div className="shift-cash-input-wrap">
                <label htmlFor="counted-cash-input">
                  {t("counted_cash_label") || "Counted Cash in Drawer (KWD)"}
                </label>
                <input
                  id="counted-cash-input"
                  type="number"
                  step="0.001"
                  min="0"
                  dir="ltr"
                  className="shift-input"
                  placeholder={t("counted_cash_placeholder") || "Optional: enter cash count..."}
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                />
              </div>
              {liveCashReconciliation ? (
                <div
                  className={`shift-cash-variance ${
                    Math.abs(liveCashReconciliation.variance) <= 0.005
                      ? "shift-cash-variance--ok"
                      : liveCashReconciliation.variance < 0
                        ? "shift-cash-variance--short"
                        : "shift-cash-variance--over"
                  }`}
                >
                  <span>{t("cash_variance_label") || "Drawer Difference"}</span>
                  <strong dir="ltr">
                    {Math.abs(liveCashReconciliation.variance) <= 0.005 ? (
                      <CheckCircle2 size={16} />
                    ) : (
                      <AlertTriangle size={16} />
                    )}
                    {liveCashReconciliation.variance > 0 ? "+" : ""}
                    {fmtKwd(liveCashReconciliation.variance)} {t("kwd")}
                  </strong>
                </div>
              ) : null}
            </div>
          </section>

          <div className="shift-grid-2">
            <section className="shift-card">
              <div className="shift-card__head">
                <h2>
                  <CreditCard size={18} />
                  {t("payment_methods_breakdown") || "Payment Methods Breakdown"}
                </h2>
              </div>
              <div className="shift-table-wrap">
                <table className="shift-table">
                  <thead>
                    <tr>
                      <th>{t("payment_method") || "Method"}</th>
                      <th>{t("transactions") || "Tx"}</th>
                      <th>{t("shift_collected_col") || "Collected"}</th>
                      <th>{t("refunds") || "Refunded"}</th>
                      <th>{t("shift_net_col") || "Net (KWD)"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentMethods.map((pm) => (
                      <tr key={pm.method}>
                        <td>
                          <strong>{pm.method}</strong>{" "}
                          <small className="shift-muted">({pm.method_ar})</small>
                        </td>
                        <td>{pm.tx_count}</td>
                        <td dir="ltr">{fmtKwd(pm.collected)}</td>
                        <td dir="ltr" className={pm.refunded > 0 ? "shift-neg" : ""}>
                          {pm.refunded > 0 ? `-${fmtKwd(pm.refunded)}` : "0.000"}
                        </td>
                        <td dir="ltr">
                          <strong>{fmtKwd(pm.net)}</strong>
                        </td>
                      </tr>
                    ))}
                    {paymentMethods.length === 0 && (
                      <tr>
                        <td colSpan="5" className="shift-empty">
                          {t("shift_no_payments") || "No payments recorded in this shift."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="shift-card">
              <div className="shift-card__head">
                <h2>
                  <Users size={18} />
                  {t("sales_by_staff") || "Sales by Staff"}
                </h2>
              </div>
              <div className="shift-table-wrap">
                <table className="shift-table">
                  <thead>
                    <tr>
                      <th>{t("staff") || "Staff"}</th>
                      <th>{t("invoices") || "Invoices"}</th>
                      <th>{t("meters") || "Meters"}</th>
                      <th>{t("total") || "Total (KWD)"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staffBreakdown.map((st) => (
                      <tr key={st.staff_id ?? st.staff_name}>
                        <td>
                          <strong>{st.staff_name}</strong>
                        </td>
                        <td>{st.invoice_count}</td>
                        <td dir="ltr">{fmtMeters(st.total_meters)} m</td>
                        <td dir="ltr">
                          <strong>{fmtKwd(st.net_sales)}</strong>
                        </td>
                      </tr>
                    ))}
                    {staffBreakdown.length === 0 && (
                      <tr>
                        <td colSpan="4" className="shift-empty">
                          {t("shift_no_sales") || "No finalized sales in this shift."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="shift-card">
            <div className="shift-card__head">
              <h2>
                <Package size={18} />
                {t("items_sold_summary") || "Items Sold"} ({itemsSold.length})
              </h2>
            </div>
            <div className="shift-table-wrap">
              <table className="shift-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t("item_name") || "Item"}</th>
                    <th>{t("meters") || "Meters"}</th>
                    <th>{t("quantity") || "Qty"}</th>
                    <th>{t("total") || "Total (KWD)"}</th>
                  </tr>
                </thead>
                <tbody>
                  {itemsSold.map((it, idx) => (
                    <tr key={`${it.inventory_item_id || idx}-${it.item_name}`}>
                      <td>{idx + 1}</td>
                      <td>
                        <strong>
                          {i18n.language === "ar"
                            ? it.item_name_ar || it.item_name
                            : it.item_name}
                        </strong>
                        {i18n.language !== "ar" && it.item_name_ar ? (
                          <small className="shift-item-sub">{it.item_name_ar}</small>
                        ) : null}
                      </td>
                      <td dir="ltr">{fmtMeters(it.meters_sold)} m</td>
                      <td>{it.qty_sold}</td>
                      <td dir="ltr">
                        <strong>{fmtKwd(it.total_amount)}</strong>
                      </td>
                    </tr>
                  ))}
                  {itemsSold.length === 0 && (
                    <tr>
                      <td colSpan="5" className="shift-empty">
                        {t("shift_no_items_sold") || "No items sold in this shift."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}

      {emailModalOpen && (
        <div
          className="shift-modal-overlay"
          onClick={() => setEmailModalOpen(false)}
        >
          <div
            className={`shift-modal shift-modal--${theme}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shift-modal__head">
              <h3>
                <Mail size={18} /> {t("send_shift_email_title") || "Send Shift Summary by Email"}
              </h3>
              <button
                type="button"
                className="shift-modal__close"
                onClick={() => setEmailModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSendEmail} className="shift-modal__body">
              <label className="shift-modal__field">
                <span>{t("recipient_email") || "Recipient Email"}</span>
                <input
                  type="email"
                  dir="ltr"
                  required
                  autoFocus
                  className="shift-input"
                  placeholder={t("email_placeholder") || "owner@store.com"}
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  disabled={emailSending}
                />
              </label>
              <div className="shift-modal__actions">
                <button
                  type="button"
                  className="shift-btn shift-btn--secondary"
                  onClick={() => setEmailModalOpen(false)}
                  disabled={emailSending}
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  className="shift-btn shift-btn--email"
                  disabled={emailSending || !emailInput.trim()}
                >
                  {emailSending ? (
                    <Loader2 size={15} className="shift-spin" />
                  ) : (
                    <Send size={15} />
                  )}
                  <span>{emailSending ? t("sending") : t("send_email")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {waModalOpen && (
        <div
          className="shift-modal-overlay"
          onClick={() => setWaModalOpen(false)}
        >
          <div
            className={`shift-modal shift-modal--${theme}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shift-modal__head">
              <h3>
                <MessageCircle size={18} />{" "}
                {t("send_shift_wa_title") || "Send Shift Summary via WhatsApp"}
              </h3>
              <button
                type="button"
                className="shift-modal__close"
                onClick={() => setWaModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSendWhatsApp} className="shift-modal__body">
              <label className="shift-modal__field">
                <span>{t("phone") || "WhatsApp Number"}</span>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  autoFocus
                  className="shift-input"
                  placeholder={t("phone_placeholder") || "e.g. 96512345678"}
                  value={waPhoneInput}
                  onChange={(e) => setWaPhoneInput(e.target.value)}
                  disabled={waSending}
                />
              </label>
              <div className="shift-modal__actions">
                <button
                  type="button"
                  className="shift-btn shift-btn--secondary"
                  onClick={() => setWaModalOpen(false)}
                  disabled={waSending}
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  className="shift-btn shift-btn--wa"
                  disabled={waSending || !waPhoneInput.trim()}
                >
                  {waSending ? (
                    <Loader2 size={15} className="shift-spin" />
                  ) : (
                    <Send size={15} />
                  )}
                  <span>{waSending ? t("sending") : t("send_whatsapp")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShiftSummaryPage;
