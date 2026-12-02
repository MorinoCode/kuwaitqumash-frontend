import { useMutation, useQueryClient } from "@tanstack/react-query";
import api from "../api/axios";
import { queryKeys } from "../config/queryClient";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";

export const useRecordInvoicePayment = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.post(`/sales/invoices/${id}/payments`, data);
      return res.data;
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard() });
      const isPaid = res?.data?.status === "Paid";
      toast.success(
        isPaid
          ? t("invoice_settled_success") || "Invoice fully settled!"
          : t("partial_payment_recorded") || "Payment recorded successfully",
      );
    },
    onError: (err) => {
      toast.error(
        err.response?.data?.message ||
          t("payment_record_failed") ||
          "Failed to record payment",
      );
    },
  });
};

export const useConvertProforma = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.post(`/sales/invoices/${id}/convert-proforma`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices() });
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard() });
      toast.success(
        t("proforma_converted_success") ||
          "Proforma converted into final invoice!",
      );
    },
    onError: (err) => {
      toast.error(
        err.response?.data?.message ||
          t("proforma_convert_failed") ||
          "Failed to convert proforma",
      );
    },
  });
};

export const useVoidProforma = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (id) => {
      const res = await api.post(`/sales/invoices/${id}/void`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices() });
      toast.success(
        t("proforma_voided_success") || "Proforma quote cancelled",
      );
    },
    onError: (err) => {
      toast.error(
        err.response?.data?.message ||
          t("proforma_void_failed") ||
          "Failed to cancel proforma",
      );
    },
  });
};

export const useSendInvoiceEmail = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async ({ id, email, save_to_customer = false }) => {
      const res = await api.post(`/sales/invoices/${id}/send-email`, {
        email: email || undefined,
        save_to_customer,
      });
      return res.data;
    },
    onSuccess: (res) => {
      if (res?.data?.customer_email_saved) {
        queryClient.invalidateQueries({ queryKey: ["customers"] });
        queryClient.invalidateQueries({ queryKey: queryKeys.invoices() });
      }
      toast.success(
        t("invoice_email_sent_success") || "Invoice sent via email successfully",
      );
    },
    onError: (err) => {
      const code = err.response?.data?.code;
      const msg =
        code === "EMAIL_NOT_CONFIGURED"
          ? t("email_service_not_configured") ||
            err.response?.data?.message ||
            "Email service is not configured on the server yet."
          : err.response?.data?.message ||
            t("invoice_email_send_failed") ||
            "Failed to send invoice email";
      toast.error(msg);
    },
  });
};

export const useUpdateInvoice = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async ({ id, data }) => {
      const res = await api.put(`/sales/invoices/${id}`, data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices() });
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory() });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard() });
      toast.success(
        t("invoice_updated_success") || "Invoice updated successfully",
      );
    },
    onError: (err) => {
      toast.error(
        err.response?.data?.message ||
          t("invoice_update_failed") ||
          "Failed to update invoice",
      );
    },
  });
};
