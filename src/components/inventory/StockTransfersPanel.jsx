import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowRightLeft,
  CheckCircle2,
  XCircle,
  Clock,
  Plus,
  Loader2,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  useStockTransfers,
  useReceiveStockTransfer,
  useCancelStockTransfer,
} from "../../hooks/useStockTransfers";
import { localizeItemName } from "../../utils/inventoryCategories";
import "./StockTransfersPanel.css";

const StockTransfersPanel = ({
  theme,
  activeBranchId,
  onOpenNewTransfer,
  canCreateTransfer,
}) => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [statusFilter, setStatusFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState("all");

  const { data, isLoading } = useStockTransfers({
    status: statusFilter,
    direction: directionFilter,
    branch_id: user?.role === "store_owner" ? activeBranchId || undefined : undefined,
    limit: 50,
  });

  const receiveMutation = useReceiveStockTransfer();
  const cancelMutation = useCancelStockTransfer();
  const transfers = data?.data || [];

  const isOwner = user?.role === "store_owner";

  return (
    <div className={`transfers-panel transfers-panel--${theme}`}>
      <div className="transfers-panel__toolbar">
        <div className="transfers-panel__filters">
          {["all", "pending", "received", "cancelled"].map((st) => (
            <button
              key={st}
              type="button"
              className={`transfers-panel__pill ${
                statusFilter === st ? "transfers-panel__pill--active" : ""
              }`}
              onClick={() => setStatusFilter(st)}
            >
              {t(`transfer_status_${st}`) ||
                (st === "all"
                  ? "All"
                  : st === "pending"
                    ? "Pending"
                    : st === "received"
                      ? "Received"
                      : "Cancelled")}
            </button>
          ))}
        </div>

        <div className="transfers-panel__right">
          <select
            className="transfers-panel__select"
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value)}
            aria-label={t("transfer_direction") || "Transfer direction"}
          >
            <option value="all">{t("transfer_dir_all") || "All directions"}</option>
            <option value="incoming">{t("transfer_dir_incoming") || "Incoming"}</option>
            <option value="outgoing">{t("transfer_dir_outgoing") || "Outgoing"}</option>
          </select>

          {canCreateTransfer ? (
            <button
              type="button"
              className="inventory-btn inventory-btn--primary"
              onClick={onOpenNewTransfer}
            >
              <Plus size={16} />
              <span>{t("new_stock_transfer") || "New Transfer"}</span>
            </button>
          ) : null}
        </div>
      </div>

      {isLoading ? (
        <div className="transfers-panel__empty">
          <Loader2 size={20} className="spin" /> {t("loading") || "Loading..."}
        </div>
      ) : transfers.length === 0 ? (
        <div className="transfers-panel__empty">
          <ArrowRightLeft size={28} />
          <p>{t("no_transfers_found") || "No stock transfers found."}</p>
        </div>
      ) : (
        <div className="transfers-panel__list">
          {transfers.map((tr) => {
            const canReceive =
              tr.status === "pending" &&
              (isOwner || Number(user?.branch_id) === Number(tr.to_branch_id));
            const canCancel =
              tr.status === "pending" &&
              (isOwner ||
                Number(user?.branch_id) === Number(tr.from_branch_id) ||
                Number(user?.branch_id) === Number(tr.to_branch_id));

            const totalMeters = (tr.items || []).reduce(
              (acc, it) => acc + (parseFloat(it.meters) || 0),
              0,
            );

            return (
              <div key={tr.id} className="transfer-card">
                <div className="transfer-card__header">
                  <div className="transfer-card__id-group">
                    <span className="transfer-card__number">{tr.transfer_number}</span>
                    <span
                      className={`transfer-card__status transfer-card__status--${tr.status}`}
                    >
                      {tr.status === "pending" ? (
                        <Clock size={13} />
                      ) : tr.status === "received" ? (
                        <CheckCircle2 size={13} />
                      ) : (
                        <XCircle size={13} />
                      )}
                      <span>
                        {t(`transfer_status_${tr.status}`) || tr.status}
                      </span>
                    </span>
                  </div>

                  <div className="transfer-card__route">
                    <strong>{tr.from_branch?.name || `#${tr.from_branch_id}`}</strong>
                    <span className="transfer-card__arrow">→</span>
                    <strong>{tr.to_branch?.name || `#${tr.to_branch_id}`}</strong>
                  </div>
                </div>

                <div className="transfer-card__items">
                  {(tr.items || []).map((line) => {
                    const snap = line.item_snapshot || {};
                    return (
                      <div key={line.id} className="transfer-card__item-row">
                        <span>
                          {localizeItemName(
                            snap.item_name || snap.fabric_type || "Fabric",
                            i18n.language,
                          )}
                          {snap.sku ? (
                            <small className="transfer-card__sku"> ({snap.sku})</small>
                          ) : null}
                        </span>
                        <strong>
                          {Number(parseFloat(line.meters) || 0).toFixed(2)} {t("m") || "m"}
                        </strong>
                      </div>
                    );
                  })}
                </div>

                <div className="transfer-card__footer">
                  <div className="transfer-card__meta">
                    <span>
                      {t("total_meters") || "Total"}: <strong>{totalMeters.toFixed(2)} {t("m") || "m"}</strong>
                    </span>
                    {tr.creator?.full_name ? (
                      <span>• {tr.creator.full_name}</span>
                    ) : null}
                    {tr.notes ? <span>• {tr.notes}</span> : null}
                  </div>

                  {tr.status === "pending" ? (
                    <div className="transfer-card__actions">
                      {canReceive ? (
                        <button
                          type="button"
                          className="transfer-card__btn transfer-card__btn--receive"
                          disabled={receiveMutation.isPending || cancelMutation.isPending}
                          onClick={() => receiveMutation.mutate(tr.id)}
                        >
                          <CheckCircle2 size={15} />
                          <span>{t("receive_transfer") || "Receive Stock"}</span>
                        </button>
                      ) : null}
                      {canCancel ? (
                        <button
                          type="button"
                          className="transfer-card__btn transfer-card__btn--cancel"
                          disabled={receiveMutation.isPending || cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(tr.id)}
                        >
                          <XCircle size={15} />
                          <span>{t("cancel_transfer") || "Cancel"}</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StockTransfersPanel;
