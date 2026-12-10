import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { ArrowRightLeft, Plus, Trash2, X, Loader2, Search } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useInventory } from "../../hooks/useInventory";
import {
  useBranchesDirectory,
  useCreateStockTransfer,
} from "../../hooks/useStockTransfers";
import { getTotalStockMeters, localizeItemName } from "../../utils/inventoryCategories";
import { normalizeToLatinDigits } from "../../utils/normalizeNumbers";
import "./StockTransferModal.css";

const StockTransferModal = ({ isOpen, onClose, onSuccess, activeBranchId }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();

  const isOwner = user?.role === "store_owner";
  const { data: branches = [] } = useBranchesDirectory(isOpen);
  const createTransferMutation = useCreateStockTransfer();

  const [selectedFromBranchId, setSelectedFromBranchId] = useState("");
  const [selectedToBranchId, setSelectedToBranchId] = useState("");
  const [search, setSearch] = useState("");
  const [selectedLines, setSelectedLines] = useState([]);
  const [notes, setNotes] = useState("");

  const fromBranchId = useMemo(() => {
    if (!isOwner) return user?.branch_id ? String(user.branch_id) : "";
    if (selectedFromBranchId) return selectedFromBranchId;
    const def = Number(activeBranchId) || Number(branches[0]?.id) || "";
    return def ? String(def) : "";
  }, [isOwner, user?.branch_id, selectedFromBranchId, activeBranchId, branches]);

  const destinationBranches = useMemo(
    () => branches.filter((b) => Number(b.id) !== Number(fromBranchId)),
    [branches, fromBranchId],
  );

  const toBranchId = useMemo(() => {
    if (
      selectedToBranchId &&
      Number(selectedToBranchId) !== Number(fromBranchId)
    ) {
      return selectedToBranchId;
    }
    return destinationBranches[0] ? String(destinationBranches[0].id) : "";
  }, [selectedToBranchId, fromBranchId, destinationBranches]);

  const resetAndClose = () => {
    setSelectedFromBranchId("");
    setSelectedToBranchId("");
    setSearch("");
    setSelectedLines([]);
    setNotes("");
    onClose();
  };

  // Fetch source branch inventory
  const { data: sourceInventoryData, isLoading: loadingItems } = useInventory({
    branch_id: fromBranchId ? Number(fromBranchId) : undefined,
    status: "In Stock",
    search: search.trim() || undefined,
    limit: 100,
  });

  // Only allow transferring items physically owned by fromBranchId (with available stock > 0)
  const ownedSourceItems = useMemo(() => {
    const raw = sourceInventoryData?.data || [];
    const targetFrom = Number(fromBranchId);
    return raw.filter(
      (item) =>
        Number(item.branch_id) === targetFrom &&
        getTotalStockMeters(item) > 0,
    );
  }, [sourceInventoryData, fromBranchId]);

  const handleAddLine = (item) => {
    const available = getTotalStockMeters(item);
    setSelectedLines((prev) => {
      if (prev.some((l) => Number(l.inventory_item_id) === Number(item.id))) {
        return prev;
      }
      return [
        ...prev,
        {
          inventory_item_id: item.id,
          item_name: localizeItemName(item.item_name, i18n.language),
          barcode: item.barcode,
          sku: item.sku,
          availableMeters: available,
          meters: String(Math.min(available, item.roll_length_m || available)),
        },
      ];
    });
  };

  const handleUpdateMeters = (itemId, val) => {
    setSelectedLines((prev) =>
      prev.map((l) =>
        Number(l.inventory_item_id) === Number(itemId) ? { ...l, meters: val } : l,
      ),
    );
  };

  const handleRemoveLine = (itemId) => {
    setSelectedLines((prev) =>
      prev.filter((l) => Number(l.inventory_item_id) !== Number(itemId)),
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!fromBranchId || !toBranchId) {
      toast.error(t("select_source_dest_branch") || "Please select source and destination branches");
      return;
    }
    if (Number(fromBranchId) === Number(toBranchId)) {
      toast.error(t("same_branch_transfer_error") || "Source and destination branches must be different");
      return;
    }
    if (selectedLines.length === 0) {
      toast.error(t("transfer_select_item_error") || "Select at least one fabric item to transfer");
      return;
    }

    const itemsPayload = [];
    for (const line of selectedLines) {
      const m = parseFloat(normalizeToLatinDigits(String(line.meters ?? "")));
      if (!Number.isFinite(m) || m <= 0) {
        toast.error(t("invalid_item_length") || "Valid length (meters) is required");
        return;
      }
      if (m > line.availableMeters + 0.001) {
        toast.error(
          `${line.item_name}: ${t("quantity_exceeds_stock") || "Exceeds available stock"} (${line.availableMeters}m)`,
        );
        return;
      }
      itemsPayload.push({
        inventory_item_id: line.inventory_item_id,
        meters: Math.round(m * 1000) / 1000,
      });
    }

    try {
      await createTransferMutation.mutateAsync({
        from_branch_id: Number(fromBranchId),
        to_branch_id: Number(toBranchId),
        notes: notes.trim() || undefined,
        items: itemsPayload,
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
        if (createTransferMutation.isPending) return;
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className={`inventory-modal transfer-modal inventory-modal--${theme}`}>
        <div className="inventory-modal__header">
          <h2 className="inventory-modal__title transfer-modal__title">
            <ArrowRightLeft size={20} />
            <span>{t("new_stock_transfer") || "Transfer Stock Between Branches"}</span>
          </h2>
          <button
            type="button"
            className="inventory-modal__close"
            onClick={resetAndClose}
            disabled={createTransferMutation.isPending}
            aria-label={t("close") || "Close"}
          >
            <X size={22} />
          </button>
        </div>

        <form className="inventory-form" onSubmit={handleSubmit}>
          <div className="inventory-form__row">
            <div className="inventory-form__section">
              <label className="inventory-form__section-label">
                {t("from_branch") || "Source Branch"} *
              </label>
              <select
                className="inventory-form__input"
                value={fromBranchId}
                disabled={!isOwner}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setSelectedFromBranchId(nextFrom);
                  setSelectedLines([]);
                  if (Number(toBranchId) === Number(nextFrom)) {
                    const alt = branches.find((b) => Number(b.id) !== Number(nextFrom));
                    setSelectedToBranchId(alt ? String(alt.id) : "");
                  }
                }}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="inventory-form__section">
              <label className="inventory-form__section-label">
                {t("to_branch") || "Destination Branch"} *
              </label>
              <select
                className="inventory-form__input"
                value={toBranchId}
                onChange={(e) => setSelectedToBranchId(e.target.value)}
                required
              >
                <option value="">
                  {t("select_branch") || "Select destination branch..."}
                </option>
                {destinationBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="inventory-form__section">
            <label className="inventory-form__section-label">
              {t("pick_fabrics_to_transfer") || "Select Fabrics From Source Branch"}
            </label>
            <div className="transfer-modal__search">
              <Search size={16} />
              <input
                type="text"
                className="inventory-form__input"
                placeholder={t("search_placeholder") || "Search fabric, barcode, or SKU..."}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="transfer-modal__picker-list">
              {loadingItems ? (
                <div className="transfer-modal__empty">{t("loading") || "Loading..."}</div>
              ) : ownedSourceItems.length === 0 ? (
                <div className="transfer-modal__empty">
                  {t("no_transferable_items") || "No owned in-stock items found in source branch."}
                </div>
              ) : (
                ownedSourceItems.slice(0, 25).map((item) => {
                  const alreadyAdded = selectedLines.some(
                    (l) => Number(l.inventory_item_id) === Number(item.id),
                  );
                  const avail = getTotalStockMeters(item);
                  return (
                    <div key={item.id} className="transfer-modal__picker-row">
                      <div className="transfer-modal__picker-info">
                        <strong>{localizeItemName(item.item_name, i18n.language)}</strong>
                        <small>
                          {item.barcode} {item.sku ? `• ${item.sku}` : ""} • {avail}{" "}
                          {t("m") || "m"}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="transfer-modal__add-btn"
                        disabled={alreadyAdded}
                        onClick={() => handleAddLine(item)}
                      >
                        <Plus size={14} />
                        <span>
                          {alreadyAdded
                            ? t("added") || "Added"
                            : t("add") || "Add"}
                        </span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {selectedLines.length > 0 ? (
            <div className="inventory-form__section transfer-modal__selected">
              <label className="inventory-form__section-label">
                {t("transfer_items_list") || "Items to Transfer"} ({selectedLines.length})
              </label>
              <div className="transfer-modal__lines">
                {selectedLines.map((line) => (
                  <div key={line.inventory_item_id} className="transfer-modal__line">
                    <div className="transfer-modal__line-name">
                      <strong>{line.item_name}</strong>
                      <small>
                        {t("available") || "Available"}: {line.availableMeters} {t("m") || "m"}
                      </small>
                    </div>
                    <div className="transfer-modal__line-controls">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={line.availableMeters}
                        className="inventory-form__input transfer-modal__meters-input"
                        value={line.meters}
                        onChange={(e) =>
                          handleUpdateMeters(line.inventory_item_id, e.target.value)
                        }
                        aria-label={`${line.item_name} meters`}
                      />
                      <span className="transfer-modal__unit">{t("m") || "m"}</span>
                      <button
                        type="button"
                        className="transfer-modal__remove-btn"
                        onClick={() => handleRemoveLine(line.inventory_item_id)}
                        aria-label={t("remove") || "Remove"}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="inventory-form__section">
            <label className="inventory-form__section-label">
              {t("notes") || "Notes"}
            </label>
            <input
              type="text"
              className="inventory-form__input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("transfer_notes_placeholder") || "Optional transfer note..."}
            />
          </div>

          <div className="inventory-form__actions">
            <button
              type="button"
              className="inventory-btn inventory-btn--secondary"
              onClick={resetAndClose}
              disabled={createTransferMutation.isPending}
            >
              {t("cancel") || "Cancel"}
            </button>
            <button
              type="submit"
              className="inventory-btn inventory-btn--primary"
              disabled={createTransferMutation.isPending || selectedLines.length === 0}
            >
              {createTransferMutation.isPending ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <ArrowRightLeft size={16} />
              )}
              <span>{t("dispatch_transfer") || "Dispatch Transfer"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default StockTransferModal;
