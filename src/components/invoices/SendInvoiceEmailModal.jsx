import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail, X, Loader2, Send } from "lucide-react";
import { useSendInvoiceEmail } from "../../hooks/useInvoicePayments";

const SendInvoiceEmailModal = ({ invoice, theme = "dark", onClose }) => {
  const { t } = useTranslation();
  const sendEmailMutation = useSendInvoiceEmail();

  const savedCustomerEmail = invoice?.customer?.email || "";
  const [email, setEmail] = useState(savedCustomerEmail);
  const [saveToCustomer, setSaveToCustomer] = useState(
    Boolean(invoice?.customer && !savedCustomerEmail),
  );

  if (!invoice) return null;

  const isProforma = invoice.status === "Proforma";

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;
    try {
      await sendEmailMutation.mutateAsync({
        id: invoice.id,
        email: trimmed,
        save_to_customer: saveToCustomer,
      });
      onClose();
    } catch {
      // Error toast is handled by useSendInvoiceEmail
    }
  };

  return (
    <div className="invoices-modal-overlay" onClick={onClose}>
      <div
        className={`invoices-modal invoices-modal--${theme} inv-pay-modal`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="invoices-modal__header">
          <h3 className="invoices-modal__title">
            <Mail size={18} />{" "}
            {isProforma
              ? t("send_proforma_email_title") || "Send Proforma by Email"
              : t("send_invoice_email_title") || "Send Invoice by Email"}{" "}
            — {invoice.invoice_number}
          </h3>
          <button
            type="button"
            className="invoices-modal__close"
            onClick={onClose}
            aria-label={t("close") || "Close"}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="inv-pay-modal__body">
          <div className="inv-pay-summary">
            <div>
              <span>{t("customer")}:</span>
              <strong>{invoice.customer?.full_name || t("unknown")}</strong>
            </div>
            <div>
              <span>{t("total_amount")}:</span>
              <strong dir="ltr">
                {(parseFloat(invoice.total_amount) || 0).toFixed(3)} {t("kwd")}
              </strong>
            </div>
          </div>

          <label className="inv-pay-field">
            <span>{t("recipient_email") || "Recipient Email"}</span>
            <input
              type="email"
              required
              autoFocus
              dir="ltr"
              placeholder={t("email_placeholder") || "customer@example.com"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={sendEmailMutation.isPending}
            />
          </label>

          {invoice.customer ? (
            <label className="inv-email-save-toggle">
              <input
                type="checkbox"
                checked={saveToCustomer}
                onChange={(e) => setSaveToCustomer(e.target.checked)}
                disabled={sendEmailMutation.isPending}
              />
              <span>
                {t("save_email_to_customer") ||
                  "Save this email address to customer profile"}
              </span>
            </label>
          ) : null}

          <div className="inv-pay-modal__actions">
            <button
              type="button"
              className="invoices-btn invoices-btn--secondary"
              onClick={onClose}
              disabled={sendEmailMutation.isPending}
            >
              {t("cancel")}
            </button>
            <button
              type="submit"
              className="invoices-btn invoices-btn--email-send"
              disabled={sendEmailMutation.isPending || !email.trim()}
            >
              {sendEmailMutation.isPending ? (
                <Loader2 size={15} className="spinner" />
              ) : (
                <Send size={15} />
              )}
              <span>
                {sendEmailMutation.isPending
                  ? t("sending") || "Sending..."
                  : t("send_email") || "Send Email"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default SendInvoiceEmailModal;
