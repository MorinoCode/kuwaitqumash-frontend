import { useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../api/axios";
import { queryKeys } from "../config/queryClient";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";

export const triggerBrowserDownload = (blob, filename) => {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};

export const exportInventoryFile = async ({
  format = "json",
  branchId = null,
  includeCost = false,
} = {}) => {
  const params = {
    format,
    include_cost: includeCost ? "true" : "false",
  };
  if (branchId) params.branch_id = branchId;

  const response = await api.get("/inventory/export", {
    params,
    responseType: "blob",
  });

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const ext = format === "csv" ? "csv" : "json";
  const mime =
    format === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
  triggerBrowserDownload(
    new Blob([response.data], { type: mime }),
    `qummash-inventory-${stamp}.${ext}`,
  );
};

export const exportInvoiceB2BFile = async (invoice, format = "json") => {
  const response = await api.get(`/sales/invoices/${invoice.id}/b2b-export`, {
    params: { format },
    responseType: "blob",
  });

  const safeNum = String(invoice.invoice_number || invoice.id).replace(
    /[^a-zA-Z0-9_-]/g,
    "_",
  );
  const ext = format === "csv" ? "csv" : "json";
  const mime =
    format === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
  triggerBrowserDownload(
    new Blob([response.data], { type: mime }),
    `b2b-invoice-${safeNum}.${ext}`,
  );
};

export const useImportInventory = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (payload) => {
      const res = await api.post("/inventory/import", payload);
      return res.data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory() });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      const created = res?.data?.created ?? 0;
      const merged = res?.data?.merged ?? 0;
      toast.success(
        t("b2b_import_success", {
          created,
          merged,
          defaultValue: `Imported ${created} new & merged ${merged} fabric item(s)`,
        }),
      );
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("b2b_import_failed") ||
          "Failed to import inventory file",
      );
    },
  });
};
