import React, { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { Upload, FileSpreadsheet, X, Loader2, Check, Percent } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { parseInventoryTransferFile } from "../../utils/inventoryTransferFile";
import { useImportInventory } from "../../hooks/useInventoryB2B";
import { normalizeToLatinDigits } from "../../utils/normalizeNumbers";
import "./ImportInventoryModal.css";

const round3 = (val) => Math.round((Number(val) || 0) * 1000) / 1000;

const ImportInventoryModal = ({ isOpen, onClose, onSuccess, activeBranchId }) => {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const fileInputRef = useRef(null);
  const importMutation = useImportInventory();

  const [step, setStep] = useState("upload");
  const [sourceMeta, setSourceMeta] = useState({ store: null, invoice: null });
  const [rows, setRows] = useState([]);
  const [mergeBySku, setMergeBySku] = useState(true);
  const [parseError, setParseError] = useState("");

  const resetAndClose = () => {
    setStep("upload");
    setSourceMeta({ store: null, invoice: null });
    setRows([]);
    setMergeBySku(true);
    setParseError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    onClose();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError("");
    try {
      const text = await file.text();
      const parsed = parseInventoryTransferFile(text, file.name);
      if (!parsed.items.length) {
        setParseError(
          t("b2b_no_valid_items") || "No valid fabric items with positive meters found in file.",
        );
        return;
      }
      setSourceMeta({
        store: parsed.sourceStore,
        invoice: parsed.sourceInvoiceNumber,
      });
      setRows(
        parsed.items.map((item, idx) => ({
          ...item,
          _rowId: idx + 1,
          _selected: true,
          _priceInput: item.price_per_meter > 0 ? String(item.price_per_meter) : "",
          _costInput: item.cost_per_meter > 0 ? String(item.cost_per_meter) : "0",
        })),
      );
      setStep("preview");
    } catch (err) {
      setParseError(err?.message || "Failed to parse transfer file.");
    }
  };

  const applyMarkup = (percent) => {
    setRows((prev) =>
      prev.map((row) => {
        const cost = parseFloat(normalizeToLatinDigits(String(row._costInput || "0"))) || 0;
        if (cost <= 0) return row;
        const nextPrice = round3(cost * (1 + percent / 100));
        return {
          ...row,
          price_per_meter: nextPrice,
          _priceInput: String(nextPrice),
        };
      }),
    );
  };

  const updateRowField = (rowId, key, value) => {
    setRows((prev) =>
      prev.map((row) => (row._rowId === rowId ? { ...row, [key]: value } : row)),
    );
  };

  const selectedRows = rows.filter((r) => r._selected);

  const handleConfirmImport = async () => {
    if (selectedRows.length === 0) {
      toast.error(t("b2b_select_one_row") || "Select at least one fabric row to import.");
      return;
    }

    const payloadItems = selectedRows.map((r) => {
      const cost = Math.max(
        0,
        round3(parseFloat(normalizeToLatinDigits(String(r._costInput || "0"))) || 0),
      );
      const price = Math.max(
        0,
        round3(parseFloat(normalizeToLatinDigits(String(r._priceInput || "0"))) || 0),
      );
      return {
        fabric_type: r.fabric_type,
        item_name: r.item_name,
        item_name_ar: r.item_name_ar,
        composition: r.composition,
        pattern: r.pattern,
        color: r.color,
        country_of_origin: r.country_of_origin,
        width_cm: r.width_cm,
        unit: r.unit,
        roll_length_m: r.roll_length_m,
        length_m: r.length_m,
        min_stock_level: r.min_stock_level,
        cost_per_meter: cost,
        price_per_meter: price,
        sku: r.sku,
        description: r.description,
        description_ar: r.description_ar,
      };
    });

    try {
      await importMutation.mutateAsync({
        branch_id: activeBranchId ? Number(activeBranchId) : undefined,
        merge_by_sku: mergeBySku,
        items: payloadItems,
      });
      onSuccess?.();
      resetAndClose();
    } catch {
      void 0;
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="inventory-modal-overlay"
      onClick={(e) => {
        if (importMutation.isPending) return;
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className={`inventory-modal b2b-import-modal inventory-modal--${theme}`}>
        <div className="inventory-modal__header">
          <h2 className="inventory-modal__title b2b-import-modal__title">
            <Upload size={20} />
            <span>{t("b2b_import_title") || "Import Fabrics (B2B / CSV / JSON)"}</span>
          </h2>
          <button
            type="button"
            className="inventory-modal__close"
            onClick={resetAndClose}
            disabled={importMutation.isPending}
            aria-label={t("close") || "Close"}
          >
            <X size={22} />
          </button>
        </div>

        <div className="b2b-import-modal__body">
          {step === "upload" ? (
            <div className="b2b-import-dropzone">
              <FileSpreadsheet size={36} />
              <h3>
                {t("b2b_upload_heading") || "Upload B2B Transfer File (.json or .csv)"}
              </h3>
              <p>
                {t("b2b_upload_hint") ||
                  "Supports Qummash B2B invoice files, inventory JSON exports, and Excel CSV spreadsheets."}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.csv,.tsv,application/json,text/csv"
                onChange={handleFileChange}
                className="b2b-import-dropzone__input"
                aria-label={t("b2b_upload_heading") || "Select transfer file"}
              />
              <button
                type="button"
                className="inventory-btn inventory-btn--primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} />
                <span>{t("choose_file") || "Choose File"}</span>
              </button>
              {parseError ? (
                <div className="b2b-import-error">{parseError}</div>
              ) : null}
            </div>
          ) : (
            <>
              {(sourceMeta.store || sourceMeta.invoice) ? (
                <div className="b2b-import-meta">
                  {sourceMeta.store ? (
                    <span>
                      {t("b2b_source_store") || "Supplier"}:{" "}
                      <strong>{sourceMeta.store}</strong>
                    </span>
                  ) : null}
                  {sourceMeta.invoice ? (
                    <span>
                      {t("invoice") || "Invoice"}:{" "}
                      <strong>{sourceMeta.invoice}</strong>
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="b2b-import-controls">
                <label className="b2b-import-checkbox">
                  <input
                    type="checkbox"
                    checked={mergeBySku}
                    onChange={(e) => setMergeBySku(e.target.checked)}
                  />
                  <span>
                    {t("b2b_merge_by_sku") ||
                      "Merge stock if SKU already exists in this branch"}
                  </span>
                </label>

                <div className="b2b-import-markups">
                  <span className="b2b-import-markups__label">
                    <Percent size={14} /> {t("b2b_quick_markup") || "Set retail price"}:
                  </span>
                  {[25, 40, 60].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="b2b-import-markup-btn"
                      onClick={() => applyMarkup(pct)}
                    >
                      +{pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="b2b-import-table-wrap">
                <table className="b2b-import-table">
                  <thead>
                    <tr>
                      <th></th>
                      <th>{t("item") || "Fabric"}</th>
                      <th>{t("sku") || "SKU"}</th>
                      <th>{t("length_m") || "Meters"}</th>
                      <th>{t("cost_per_meter") || "Cost/m"}</th>
                      <th>{t("price_per_meter") || "Sell/m"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row._rowId}>
                        <td>
                          <input
                            type="checkbox"
                            checked={row._selected}
                            onChange={(e) =>
                              updateRowField(row._rowId, "_selected", e.target.checked)
                            }
                          />
                        </td>
                        <td>
                          <div className="b2b-import-cell-name">
                            <strong>{row.item_name}</strong>
                            <small>
                              {[row.fabric_type, row.pattern, row.color]
                                .filter(Boolean)
                                .join(" • ")}
                            </small>
                          </div>
                        </td>
                        <td className="b2b-import-mono">{row.sku || "Auto"}</td>
                        <td>
                          <strong>{row.length_m}</strong> {t("m") || "m"}
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="inventory-form__input b2b-import-num"
                            value={row._costInput}
                            onChange={(e) =>
                              updateRowField(row._rowId, "_costInput", e.target.value)
                            }
                            aria-label={`${row.item_name} cost`}
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="inventory-form__input b2b-import-num"
                            value={row._priceInput}
                            placeholder="0.000"
                            onChange={(e) =>
                              updateRowField(row._rowId, "_priceInput", e.target.value)
                            }
                            aria-label={`${row.item_name} sell price`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="inventory-form__actions">
                <button
                  type="button"
                  className="inventory-btn inventory-btn--secondary"
                  onClick={() => setStep("upload")}
                  disabled={importMutation.isPending}
                >
                  {t("back") || "Back"}
                </button>
                <button
                  type="button"
                  className="inventory-btn inventory-btn--primary"
                  onClick={handleConfirmImport}
                  disabled={importMutation.isPending || selectedRows.length === 0}
                >
                  {importMutation.isPending ? (
                    <Loader2 size={16} className="spin" />
                  ) : (
                    <Check size={16} />
                  )}
                  <span>
                    {t("b2b_confirm_import", {
                      count: selectedRows.length,
                      defaultValue: `Import ${selectedRows.length} Fabric(s)`,
                    })}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImportInventoryModal;
