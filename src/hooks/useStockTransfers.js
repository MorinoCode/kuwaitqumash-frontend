import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../api/axios";
import { queryKeys } from "../config/queryClient";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";

export const useBranchesDirectory = (enabled = true) => {
  return useQuery({
    queryKey: ["branchesDirectory"],
    queryFn: async () => {
      const res = await api.get("/inventory/branches-directory");
      return res.data?.data || [];
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });
};

export const useStockTransfers = (filters = {}, enabled = true) => {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== "all") params.append("status", filters.status);
  if (filters.direction && filters.direction !== "all") params.append("direction", filters.direction);
  if (filters.branch_id) params.append("branch_id", filters.branch_id);
  if (filters.page) params.append("page", filters.page);
  if (filters.limit) params.append("limit", filters.limit);

  const qs = params.toString();
  const url = `/inventory/transfers${qs ? `?${qs}` : ""}`;

  return useQuery({
    queryKey: ["stockTransfers", filters],
    queryFn: async () => {
      const res = await api.get(url);
      return res.data;
    },
    enabled,
    staleTime: 30 * 1000,
  });
};

export const useCreateStockTransfer = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (payload) => {
      const res = await api.post("/inventory/transfers", payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stockTransfers"] });
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory() });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(t("transfer_created_success") || "Stock transfer dispatched");
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("transfer_create_failed") ||
          "Failed to create stock transfer",
      );
    },
  });
};

export const useReceiveStockTransfer = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (transferId) => {
      const res = await api.post(`/inventory/transfers/${transferId}/receive`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stockTransfers"] });
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory() });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(t("transfer_received_success") || "Stock transfer received");
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("transfer_receive_failed") ||
          "Failed to receive stock transfer",
      );
    },
  });
};

export const useCancelStockTransfer = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (transferId) => {
      const res = await api.post(`/inventory/transfers/${transferId}/cancel`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stockTransfers"] });
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory() });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(t("transfer_cancelled_success") || "Transfer cancelled and stock restored");
    },
    onError: (error) => {
      toast.error(
        error.response?.data?.message ||
          t("transfer_cancel_failed") ||
          "Failed to cancel stock transfer",
      );
    },
  });
};
