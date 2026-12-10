import React, { memo } from "react";
import { Printer, Edit, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FABRIC_TYPES,
  PATTERNS,
  COLORS,
  localizedOption,
  localizeWords,
  localizeItemName,
  getRollBreakdown,
} from "../../utils/inventoryCategories";
import "./InventoryItem.css";

const InventoryItem = memo(
  ({
    item,
    calculateLivePrice,
    calculateProfit,
    onDelete,
    onPrint,
    onEdit,
    theme,
    canModify = true,
  }) => {
    const navigate = useNavigate();
    const { t, i18n } = useTranslation();

    const handleRowClick = () => {
      navigate(`/inventory/item/${item.id}`);
    };

    const handleEdit = (e) => {
      e.stopPropagation();
      if (onEdit) {
        onEdit(item);
      } else {
        navigate(`/inventory/item/${item.id}`);
      }
    };

    const handleDelete = (e) => {
      e.stopPropagation();
      onDelete(item.id);
    };

    const handlePrint = (e) => {
      e.stopPropagation();
      if (onPrint) onPrint(item);
    };

    const livePrice = calculateLivePrice(item);
    const profit = calculateProfit(item);
    const isProfitPositive = parseFloat(profit) >= 0;
    const { totalMeters, rollLength, fullRolls, remainderMeters } =
      getRollBreakdown(item);

    return (
      <tr
        className={`inventory-item inventory-item--${theme}`}
        onClick={handleRowClick}
      >
        <td className="inventory-item__cell inventory-item__cell--info">
          <div className="inventory-item__info">
            <span className="inventory-item__name">
              {localizeItemName(item.item_name, i18n.language)}
              {item.is_shared_all_branches ? (
                <span className="inventory-item__shared-badge">
                  {t("shared_all_branches_badge") || "Shared (All)"}
                </span>
              ) : Array.isArray(item.shared_branch_ids) &&
                item.shared_branch_ids.length > 0 ? (
                <span className="inventory-item__shared-badge">
                  {t("shared_some_branches_badge", {
                    count: item.shared_branch_ids.length,
                    defaultValue: `Shared (+${item.shared_branch_ids.length})`,
                  })}
                </span>
              ) : null}
            </span>
            <div className="inventory-item__meta">
              <span className="inventory-item__barcode">{item.barcode}</span>
              <span className="inventory-item__separator">•</span>
              <span className="inventory-item__category">
                {item.composition
                  ? localizeWords(item.composition, i18n.language)
                  : localizedOption(PATTERNS, item.pattern, i18n.language) || "-"}
              </span>
            </div>
          </div>
        </td>
        <td className="inventory-item__cell" data-label={t("fabric_type")}>
          {item.fabric_type ? (
            <span className="inventory-item__badge">
              {localizedOption(FABRIC_TYPES, item.fabric_type, i18n.language)}
            </span>
          ) : (
            <span className="inventory-item__badge">-</span>
          )}
        </td>
        <td className="inventory-item__cell" data-label={t("pattern") || "Pattern"}>
          {[
            localizedOption(PATTERNS, item.pattern, i18n.language),
            localizedOption(COLORS, item.color, i18n.language),
          ]
            .filter(Boolean)
            .join(" / ") || "-"}
        </td>
        <td className="inventory-item__cell" data-label={t("stock_meters") || "Stock (m)"}>
          <div className="inventory-item__stock">
            <span>
              {totalMeters} <small>{t("m") || "m"}</small>
            </span>
            {rollLength > 0 && (
              <span className="inventory-item__stock-sub">
                {remainderMeters > 0
                  ? `${fullRolls} ${t("full_rolls") || "full roll(s)"} + ${remainderMeters} ${t("m") || "m"}`
                  : `${fullRolls} ${t("roll") || "roll"} × ${rollLength} ${t("m") || "m"}`}
              </span>
            )}
          </div>
        </td>
        <td
          className="inventory-item__cell inventory-item__cell--mono"
          data-label={t("cost_price")}
        >
          {(parseFloat(item.cost_per_meter) || 0).toFixed(3)}
        </td>
        <td
          className="inventory-item__cell inventory-item__cell--bold"
          data-label={t("live_price")}
        >
          {livePrice || "0.000"}
        </td>
        <td className="inventory-item__cell" data-label={t("profit")}>
          <span
            className={`inventory-item__profit ${isProfitPositive ? "inventory-item__profit--pos" : "inventory-item__profit--neg"}`}
          >
            {profit || "0.000"}
          </span>
        </td>
        <td className="inventory-item__cell inventory-item__cell--actions">
          <div className="inventory-item__actions-group">
            <button
              className="inventory-item__action-btn"
              onClick={handlePrint}
              title={t("print_barcode")}
            >
              <Printer size={16} />
            </button>
            {canModify ? (
              <>
                <button
                  className="inventory-item__action-btn"
                  onClick={handleEdit}
                  title={t("edit")}
                >
                  <Edit size={16} />
                </button>
                <button
                  className="inventory-item__action-btn inventory-item__action-btn--delete"
                  onClick={handleDelete}
                  title={t("delete")}
                >
                  <Trash2 size={16} />
                </button>
              </>
            ) : null}
          </div>
        </td>
      </tr>
    );
  },
);

InventoryItem.displayName = "InventoryItem";

export default InventoryItem;
