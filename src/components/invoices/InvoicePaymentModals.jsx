import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { CreditCard, CheckCircle2, FileCheck2, X, Loader2 } from "lucide-react";
import {
  useRecordInvoicePayment,
  useConvertProforma,
} from "../../hooks/useInvoicePayments";
import { normalizeToLatinDigits } from "../../utils/normalizeNumbers";
import "./InvoicePaymentModals.css";

const round3 = (val) => Math.round((Number(val) || 0) * 1000) / 1000;

export const RecordPaymentModal = ({ invoice, theme, onClose }) => {
  const { t } = useTranslation();
  const recordMutation = useRecordInvoicePayment();

  const totalAmount = round3(invoice?.total_amount || 0);
  const paidAmount = round3(invoice?.paid_amount || 0);
  const balanceDue = round3(
    invoice?.balance_due ?? Math.max(0, totalAmount - paidAmount),
  );

  const [amount, setAmount] = useState(balanceDue > 0 ? balanceDue.toFixed(3) : "");
  const [method, setMethod] = useState("Cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  if (!invoice) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const num = round3(parseFloat(normalizeToLatinDigits(String(amount || ""))));
    if (!Number.isFinite(num) || num <= 0) {
      toast.error(t("invalid_payment_amount") || "Invalid payment amount");
      return;
    }
    if (num > balanceDue + 0.01) {
      toast.error(
        t("payment_exceeds_balance") ||
          `Amount exceeds remaining balance (${balanceDue.toFixed(3)})`,
      );
      return;
    }

    try {
      await recordMutation.mutateAsync({
        id: invoice.id,
        data: {
          method,
          amount: num,
          reference_number: reference.trim() || undefined,
          notes: notes.trim() || undefined,
        },
      });
      onClose();
    } catch {
      void 0;
    }
  };

  return (
    <div
      className="inv-pay-overlay"
      onClick={(e) => {
        if (recordMutation.isPending) return;
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`inv-pay-modal inv-pay-modal--${theme}`}>
        <div className="inv-pay-modal__header">
          <h3>
            <CreditCard size={18} />
            <span>{t("record_payment") || "Record Payment"}</span>
          </h3>
          <button
            type="button"
            className="inv-pay-modal__close"
            onClick={onClose}
            disabled={recordMutation.isPending}
          >
            <X size={20} />
          </button>
        </div>

        <div className="inv-pay-modal__summary">
          <div>
            <span>{t("invoice_no") || "Invoice"}</span>
            <strong>{invoice.invoice_number}</strong>
          </div>
          <div>
            <span>{t("total_amount") || "Total"}</span>
            <strong>
              {totalAmount.toFixed(3)} {t("kwd")}
            </strong>
          </div>
          <div>
            <span>{t("paid") || "Paid"}</span>
            <strong>
              {paidAmount.toFixed(3)} {t("kwd")}
            </strong>
          </div>
          <div className="inv-pay-modal__summary--due">
            <span>{t("balance_due") || "Remaining"}</span>
            <strong>
              {balanceDue.toFixed(3)} {t("kwd")}
            </strong>
          </div>
        </div>

        <form className="inv-pay-modal__form" onSubmit={handleSubmit}>
          <div className="inv-pay-modal__field">
            <label>{t("payment_method") || "Payment Method"}</label>
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="Cash">{t("cash") || "Cash"}</option>
              <option value="K-Net">{t("knet") || "K-Net"}</option>
              <option value="Visa/Master">{t("visa_master") || "Visa/Master"}</option>
              <option value="Link">{t("link") || "Link"}</option>
            </select>
          </div>

          <div className="inv-pay-modal__field">
            <label>{t("amount") || "Amount"} ({t("kwd")})</label>
            <div className="inv-pay-modal__amount-row">
              <input
                type="number"
                step="0.001"
                min="0.001"
                max={balanceDue}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <button
                type="button"
                className="inv-pay-modal__fill-btn"
                onClick={() => setAmount(balanceDue.toFixed(3))}
              >
                {t("settle_full") || "Full Balance"}
              </button>
            </div>
          </div>

          <div className="inv-pay-modal__field">
            <label>{t("reference_optional") || "Reference # (Optional)"}</label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="K-Net / Bank Ref..."
            />
          </div>

          <div className="inv-pay-modal__field">
            <label>{t("notes") || "Notes"}</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="inv-pay-modal__actions">
            <button
              type="button"
              className="inv-pay-modal__btn inv-pay-modal__btn--secondary"
              onClick={onClose}
              disabled={recordMutation.isPending}
            >
              {t("cancel") || "Cancel"}
            </button>
            <button
              type="submit"
              className="inv-pay-modal__btn inv-pay-modal__btn--primary"
              disabled={recordMutation.isPending}
            >
              {recordMutation.isPending ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              <span>{t("confirm_payment") || "Confirm Payment"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const ConvertProformaModal = ({ invoice, theme, onClose }) => {
  const { t } = useTranslation();
  const convertMutation = useConvertProforma();

  const totalAmount = round3(invoice?.total_amount || 0);
  const [mode, setMode] = useState("paid");
  const [method, setMethod] = useState("Cash");
  const [amount, setAmount] = useState(totalAmount.toFixed(3));

  const effectiveAmount = useMemo(() => {
    if (mode === "unpaid") return 0;
    if (mode === "paid") return totalAmount;
    return round3(parseFloat(normalizeToLatinDigits(String(amount || "0"))) || 0);
  }, [mode, totalAmount, amount]);

  if (!invoice) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === "partial" && (!(effectiveAmount > 0) || effectiveAmount >= totalAmount)) {
      toast.error(
        t("partial_amount_hint") ||
          "Enter an amount greater than 0 and less than the invoice total.",
      );
      return;
    }

    const payments =
      effectiveAmount > 0 ? [{ method, amount: effectiveAmount }] : [];

    try {
      await convertMutation.mutateAsync({
        id: invoice.id,
        data: {
          payment_mode: mode,
          payments,
        },
      });
      onClose();
    } catch {
      void 0;
    }
  };

  return (
    <div
      className="inv-pay-overlay"
      onClick={(e) => {
        if (convertMutation.isPending) return;
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`inv-pay-modal inv-pay-modal--${theme}`}>
        <div className="inv-pay-modal__header">
          <h3>
            <FileCheck2 size={18} />
            <span>{t("convert_proforma_title") || "Convert Proforma to Final Invoice"}</span>
          </h3>
          <button
            type="button"
            className="inv-pay-modal__close"
            onClick={onClose}
            disabled={convertMutation.isPending}
          >
            <X size={20} />
          </button>
        </div>

        <p className="inv-pay-modal__notice">
          {t("convert_proforma_notice") ||
            "Converting this proforma will immediately deduct the fabric meters from inventory stock."}
        </p>

        <div className="inv-pay-modal__summary">
          <div>
            <span>{t("invoice_no") || "Quote"}</span>
            <strong>{invoice.invoice_number}</strong>
          </div>
          <div>
            <span>{t("total_amount") || "Total"}</span>
            <strong>
              {totalAmount.toFixed(3)} {t("kwd")}
            </strong>
          </div>
        </div>

        <form className="inv-pay-modal__form" onSubmit={handleSubmit}>
          <div className="inv-pay-modal__modes">
            {[
              { id: "paid", label: t("payment_mode_paid") || "Full Payment" },
              { id: "partial", label: t("payment_mode_partial") || "Partial Payment" },
              { id: "unpaid", label: t("payment_mode_unpaid") || "Unpaid (Credit)" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                className={`inv-pay-modal__mode ${mode === m.id ? "inv-pay-modal__mode--active" : ""}`}
                onClick={() => {
                  setMode(m.id);
                  if (m.id === "paid") setAmount(totalAmount.toFixed(3));
                  if (m.id === "partial") setAmount((totalAmount / 2).toFixed(3));
                  if (m.id === "unpaid") setAmount("0");
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          {mode !== "unpaid" ? (
            <>
              <div className="inv-pay-modal__field">
                <label>{t("payment_method") || "Payment Method"}</label>
                <select value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="Cash">{t("cash") || "Cash"}</option>
                  <option value="K-Net">{t("knet") || "K-Net"}</option>
                  <option value="Visa/Master">{t("visa_master") || "Visa/Master"}</option>
                  <option value="Link">{t("link") || "Link"}</option>
                </select>
              </div>
              {mode === "partial" ? (
                <div className="inv-pay-modal__field">
                  <label>{t("amount") || "Initial Paid Amount"} ({t("kwd")})</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    max={Math.max(0.001, totalAmount - 0.001)}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </div>
              ) : null}
            </>
          ) : null}

          <div className="inv-pay-modal__actions">
            <button
              type="button"
              className="inv-pay-modal__btn inv-pay-modal__btn--secondary"
              onClick={onClose}
              disabled={convertMutation.isPending}
            >
              {t("cancel") || "Cancel"}
            </button>
            <button
              type="submit"
              className="inv-pay-modal__btn inv-pay-modal__btn--primary"
              disabled={convertMutation.isPending}
            >
              {convertMutation.isPending ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <FileCheck2 size={16} />
              )}
              <span>{t("confirm_convert_proforma") || "Confirm & Deduct Stock"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
