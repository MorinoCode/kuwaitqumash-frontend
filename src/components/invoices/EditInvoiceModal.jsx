import React, { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
  Edit3,
  X,
  Plus,
  Trash2,
  Loader2,
  Save,
  History,
  Search,
} from "lucide-react";
import api from "../../api/axios";
import { useUpdateInvoice } from "../../hooks/useInvoicePayments";
import "./EditInvoiceModal.css";

const PAYMENT_METHODS = ["Cash", "K-Net", "Visa/Master", "Link", "Cheque"];

const getKuwaitYmd = (dateInput = new Date()) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  const shifted = new Date(d.getTime() + 3 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const round3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;

const calcLineTotal = (item) => {
  const meters = Math.max(0, parseFloat(item.meters) || 0);
  const price = Math.max(0, parseFloat(item.price_per_meter) || 0);
  const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
  const disc = Math.max(0, parseFloat(item.discount) || 0);
  return round3(Math.max(0, meters * price * qty - disc));
};

const EditInvoiceModal = ({ invoice, theme = "dark", onClose }) => {
  const { t } = useTranslation();
  const updateInvoiceMutation = useUpdateInvoice();

  const todayYmd = useMemo(() => getKuwaitYmd(new Date()), []);
  const [loading, setLoading] = useState(true);
  const [fullInvoice, setFullInvoice] = useState(null);

  const [saleDate, setSaleDate] = useState(todayYmd);
  const [customerId, setCustomerId] = useState("");
  const [customers, setCustomers] = useState([]);
  const [items, setItems] = useState([]);
  const [payments, setPayments] = useState([]);
  const [notes, setNotes] = useState("");
  const [editReason, setEditReason] = useState("");

  const [itemQuery, setItemQuery] = useState("");
  const [inventoryOptions, setInventoryOptions] = useState([]);
  const [showAddDropdown, setShowAddDropdown] = useState(false);

  useEffect(() => {
    if (!invoice?.id) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await api.get(`/sales/${invoice.id}`);
        const inv = res.data?.data || res.data || invoice;
        if (!active) return;
        setFullInvoice(inv);
        setSaleDate(getKuwaitYmd(inv.createdAt) || todayYmd);
        setCustomerId(String(inv.customer_id || inv.customer?.id || ""));
        setNotes(inv.notes || "");
        setItems(
          (inv.items || []).map((it) => ({
            id: Number(it.inventory_item_id),
            item_name: it.item_name || it.item_name_ar || `#${it.inventory_item_id}`,
            barcode: it.barcode || "",
            meters: String(it.meters ?? 1),
            quantity: String(it.quantity ?? 1),
            price_per_meter: String(it.price_per_meter ?? 0),
            discount: String(it.discount ?? 0),
          })),
        );
        setPayments(
          (inv.payments || []).map((p) => ({
            method: p.method || "Cash",
            amount: String(p.amount ?? ""),
            reference_number: p.reference_number || "",
          })),
        );

        const branchQuery = inv.branch_id ? `&branch_id=${inv.branch_id}` : "";
        const [custRes, invRes] = await Promise.all([
          api.get(`/customers?limit=200${branchQuery}`).catch(() => ({ data: { data: [] } })),
          api.get(`/inventory?limit=100${branchQuery}`).catch(() => ({ data: { data: [] } })),
        ]);
        if (!active) return;
        setCustomers(custRes.data?.data || []);
        setInventoryOptions(
          (invRes.data?.data || []).filter((i) => i.status === "In Stock"),
        );
      } catch (err) {
        toast.error(
          err.response?.data?.message ||
            t("failed_load_invoice") ||
            "Failed to load invoice details",
        );
        onClose();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [invoice, onClose, t, todayYmd]);

  const isProforma = fullInvoice?.status === "Proforma";

  const grandTotal = useMemo(
    () => round3(items.reduce((sum, it) => sum + calcLineTotal(it), 0)),
    [items],
  );

  const totalPaid = useMemo(
    () =>
      round3(
        payments.reduce((sum, p) => sum + Math.max(0, parseFloat(p.amount) || 0), 0),
      ),
    [payments],
  );

  const previewStatus = useMemo(() => {
    if (isProforma) return "Proforma";
    if (totalPaid <= 0.0005) return "Unpaid";
    if (Math.abs(totalPaid - grandTotal) <= Math.max(0.01, grandTotal * 0.001)) {
      return "Paid";
    }
    return "Partially Paid";
  }, [isProforma, totalPaid, grandTotal]);

  const filteredInventory = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    const existingIds = new Set(items.map((i) => Number(i.id)));
    return inventoryOptions
      .filter((opt) => !existingIds.has(Number(opt.id)))
      .filter(
        (opt) =>
          !q ||
          (opt.item_name || "").toLowerCase().includes(q) ||
          (opt.barcode || "").toLowerCase().includes(q) ||
          (opt.sku || "").toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [inventoryOptions, itemQuery, items]);

  const updateItemField = (idx, field, value) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    );
  };

  const removeItemRow = (idx) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const addInventoryItem = (invItem) => {
    setItems((prev) => [
      ...prev,
      {
        id: Number(invItem.id),
        item_name: invItem.item_name || `#${invItem.id}`,
        barcode: invItem.barcode || "",
        meters: String(Math.min(1, parseFloat(invItem.length_m) || 1)),
        quantity: "1",
        price_per_meter: String(invItem.price_per_meter || 1),
        discount: "0",
      },
    ]);
    setItemQuery("");
    setShowAddDropdown(false);
  };

  const updatePaymentRow = (idx, field, value) => {
    setPayments((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    );
  };

  const addPaymentRow = () => {
    const remaining = Math.max(0, round3(grandTotal - totalPaid));
    setPayments((prev) => [
      ...prev,
      {
        method: "Cash",
        amount: remaining > 0 ? remaining.toFixed(3) : "",
        reference_number: "",
      },
    ]);
  };

  const removePaymentRow = (idx) => {
    setPayments((prev) => prev.filter((_, i) => i !== idx));
  };

  const matchPaymentsToTotal = () => {
    if (payments.length === 0) {
      setPayments([
        { method: "Cash", amount: grandTotal.toFixed(3), reference_number: "" },
      ]);
      return;
    }
    setPayments((prev) => [
      { ...prev[0], amount: grandTotal.toFixed(3) },
      ...prev.slice(1).map((p) => ({ ...p, amount: "0" })),
    ]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (items.length === 0) {
      toast.error(t("cart_empty") || "At least one item is required");
      return;
    }

    const payloadItems = items.map((it) => {
      const meters = parseFloat(it.meters) || 0;
      const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
      const price = parseFloat(it.price_per_meter) || 0;
      const discount = Math.max(0, parseFloat(it.discount) || 0);
      return {
        id: Number(it.id),
        meters,
        quantity: qty,
        price_per_meter: price,
        discount,
        total_price: calcLineTotal(it),
      };
    });

    if (payloadItems.some((it) => it.meters <= 0 || it.price_per_meter <= 0 || it.total_price <= 0)) {
      toast.error(t("invalid_item_values") || "Please check item meters and prices");
      return;
    }

    const payloadPayments = isProforma
      ? undefined
      : payments
          .filter((p) => parseFloat(p.amount) > 0)
          .map((p) => ({
            method: p.method,
            amount: round3(p.amount),
            reference_number: p.reference_number?.trim() || null,
          }));

    if (!isProforma && totalPaid > grandTotal + Math.max(0.01, grandTotal * 0.001)) {
      toast.error(
        t("payment_exceeds_total") ||
          "Total payments cannot exceed the invoice total",
      );
      return;
    }

    try {
      await updateInvoiceMutation.mutateAsync({
        id: invoice.id,
        data: {
          customer_id: customerId ? Number(customerId) : undefined,
          sale_date: saleDate || undefined,
          items: payloadItems,
          ...(payloadPayments !== undefined ? { payments: payloadPayments } : {}),
          notes,
          edit_reason: editReason.trim() || null,
        },
      });
      onClose();
    } catch {
      // Handled by hook toast
    }
  };

  if (!invoice) return null;

  const editHistory = Array.isArray(fullInvoice?.edit_history)
    ? fullInvoice.edit_history
    : [];

  return (
    <div className="invoices-modal-overlay" onClick={onClose}>
      <div
        className={`invoices-modal invoices-modal--${theme} edit-inv-modal`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="invoices-modal__header">
          <h3 className="invoices-modal__title">
            <Edit3 size={18} /> {t("edit_invoice_title") || "Edit Invoice"} —{" "}
            {invoice.invoice_number}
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

        {loading ? (
          <div className="edit-inv-loading">
            <Loader2 size={24} className="spinner" />
            <span>{t("loading") || "Loading..."}</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="edit-inv-body">
            <div className="edit-inv-row-2">
              <label className="edit-inv-field">
                <span>{t("invoice_date_label") || "Invoice Date"}</span>
                <input
                  type="date"
                  max={todayYmd}
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  required
                />
              </label>

              <label className="edit-inv-field">
                <span>{t("customer") || "Customer"}</span>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                >
                  {fullInvoice?.customer &&
                    !customers.some(
                      (c) => String(c.id) === String(fullInvoice.customer_id),
                    ) && (
                      <option value={String(fullInvoice.customer_id)}>
                        {fullInvoice.customer.full_name} ({fullInvoice.customer.phone})
                      </option>
                    )}
                  {customers.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.full_name} ({c.phone})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="edit-inv-section">
              <div className="edit-inv-section__head">
                <h4>{t("items") || "Items"}</h4>
                <div className="edit-inv-add-wrap">
                  <Search size={14} />
                  <input
                    type="text"
                    placeholder={t("add_item_to_invoice") || "Add fabric..."}
                    value={itemQuery}
                    onFocus={() => setShowAddDropdown(true)}
                    onBlur={() => setTimeout(() => setShowAddDropdown(false), 180)}
                    onChange={(e) => setItemQuery(e.target.value)}
                  />
                  {showAddDropdown && filteredInventory.length > 0 && (
                    <div className="edit-inv-dropdown">
                      {filteredInventory.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onMouseDown={() => addInventoryItem(opt)}
                        >
                          <span>{opt.item_name}</span>
                          <small dir="ltr">
                            {Number(opt.price_per_meter || 0).toFixed(3)} KWD/m
                          </small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="edit-inv-items">
                {items.map((it, idx) => (
                  <div key={`${it.id}-${idx}`} className="edit-inv-item-row">
                    <div className="edit-inv-item-name">
                      <strong>{it.item_name}</strong>
                      {it.barcode ? <small dir="ltr">{it.barcode}</small> : null}
                    </div>
                    <label>
                      <small>{t("meters") || "Meters"}</small>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        dir="ltr"
                        value={it.meters}
                        onChange={(e) =>
                          updateItemField(idx, "meters", e.target.value)
                        }
                      />
                    </label>
                    <label>
                      <small>{t("quantity") || "Qty"}</small>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        dir="ltr"
                        value={it.quantity}
                        onChange={(e) =>
                          updateItemField(idx, "quantity", e.target.value)
                        }
                      />
                    </label>
                    <label>
                      <small>{t("price_per_meter") || "Price/m"}</small>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        dir="ltr"
                        value={it.price_per_meter}
                        onChange={(e) =>
                          updateItemField(idx, "price_per_meter", e.target.value)
                        }
                      />
                    </label>
                    <label>
                      <small>{t("discount") || "Disc"}</small>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        dir="ltr"
                        value={it.discount}
                        onChange={(e) =>
                          updateItemField(idx, "discount", e.target.value)
                        }
                      />
                    </label>
                    <div className="edit-inv-line-total" dir="ltr">
                      {calcLineTotal(it).toFixed(3)}
                    </div>
                    <button
                      type="button"
                      className="edit-inv-del-btn"
                      onClick={() => removeItemRow(idx)}
                      disabled={items.length <= 1}
                      title={t("remove") || "Remove"}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {!isProforma && (
              <div className="edit-inv-section">
                <div className="edit-inv-section__head">
                  <h4>{t("payments") || "Payments"}</h4>
                  <div className="edit-inv-pay-tools">
                    <button
                      type="button"
                      className="edit-inv-mini-btn"
                      onClick={matchPaymentsToTotal}
                    >
                      {t("match_total") || "Match Total"}
                    </button>
                    <button
                      type="button"
                      className="edit-inv-mini-btn"
                      onClick={addPaymentRow}
                    >
                      <Plus size={14} /> {t("add_payment") || "Add"}
                    </button>
                  </div>
                </div>

                {payments.length === 0 ? (
                  <p className="edit-inv-muted">
                    {t("no_payments_unpaid_note") ||
                      "No payments — invoice will be saved as Unpaid."}
                  </p>
                ) : (
                  <div className="edit-inv-payments">
                    {payments.map((p, idx) => (
                      <div key={idx} className="edit-inv-pay-row">
                        <select
                          value={p.method}
                          onChange={(e) =>
                            updatePaymentRow(idx, "method", e.target.value)
                          }
                        >
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          dir="ltr"
                          placeholder="0.000"
                          value={p.amount}
                          onChange={(e) =>
                            updatePaymentRow(idx, "amount", e.target.value)
                          }
                        />
                        <input
                          type="text"
                          placeholder={t("reference_optional") || "Ref #"}
                          value={p.reference_number}
                          onChange={(e) =>
                            updatePaymentRow(
                              idx,
                              "reference_number",
                              e.target.value,
                            )
                          }
                        />
                        <button
                          type="button"
                          className="edit-inv-del-btn"
                          onClick={() => removePaymentRow(idx)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="edit-inv-summary">
              <div>
                <span>{t("total_amount")}:</span>
                <strong dir="ltr">
                  {grandTotal.toFixed(3)} {t("kwd")}
                </strong>
              </div>
              {!isProforma && (
                <div>
                  <span>{t("paid")}:</span>
                  <strong dir="ltr">
                    {totalPaid.toFixed(3)} {t("kwd")}
                  </strong>
                </div>
              )}
              <div>
                <span>{t("status")}:</span>
                <strong>
                  {t(
                    `inv_status_${previewStatus.toLowerCase().replace(/\s+/g, "_")}`,
                  ) || previewStatus}
                </strong>
              </div>
            </div>

            <div className="edit-inv-row-2">
              <label className="edit-inv-field">
                <span>{t("notes") || "Notes"}</span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              <label className="edit-inv-field">
                <span>{t("edit_reason_optional") || "Reason for Edit (optional)"}</span>
                <input
                  type="text"
                  placeholder={
                    t("edit_reason_placeholder") ||
                    "e.g. Fixed meters / yesterday's invoice"
                  }
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                />
              </label>
            </div>

            {editHistory.length > 0 && (
              <div className="edit-inv-history">
                <h5>
                  <History size={14} /> {t("edit_history_title") || "Edit History"} (
                  {editHistory.length})
                </h5>
                <ul>
                  {editHistory.slice(-5).reverse().map((h, idx) => (
                    <li key={idx}>
                      <span>
                        <strong>{h.edited_by_name || "Manager"}</strong> •{" "}
                        {new Date(h.edited_at).toLocaleString()}
                      </span>
                      <span dir="ltr">
                        {Number(h.previous_total || 0).toFixed(3)} →{" "}
                        {Number(h.new_total || 0).toFixed(3)} KWD
                      </span>
                      {h.reason ? <small>({h.reason})</small> : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="edit-inv-actions">
              <button
                type="button"
                className="invoices-btn invoices-btn--secondary"
                onClick={onClose}
                disabled={updateInvoiceMutation.isPending}
              >
                {t("cancel")}
              </button>
              <button
                type="submit"
                className="invoices-btn invoices-btn--save-edit"
                disabled={updateInvoiceMutation.isPending}
              >
                {updateInvoiceMutation.isPending ? (
                  <Loader2 size={15} className="spinner" />
                ) : (
                  <Save size={15} />
                )}
                <span>
                  {updateInvoiceMutation.isPending
                    ? t("saving") || "Saving..."
                    : t("save_invoice_changes") || "Save Changes"}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default EditInvoiceModal;
