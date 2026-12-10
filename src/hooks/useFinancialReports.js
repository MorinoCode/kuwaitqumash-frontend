import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "../api/axios";

export const buildFinancialParams = ({ startDate, endDate, branchId } = {}) => {
  const params = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  if (
    branchId !== undefined &&
    branchId !== null &&
    branchId !== "" &&
    String(branchId) !== "all"
  ) {
    params.branch_id = String(branchId);
  }
  return params;
};

export const financialStatementsQueryKey = ({ startDate, endDate, branchId } = {}) => [
  "accounting",
  "statements",
  startDate || null,
  endDate || null,
  branchId && String(branchId) !== "all" ? String(branchId) : "all",
];

export const useFinancialStatements = ({
  startDate,
  endDate,
  branchId = "all",
  enabled = true,
} = {}) => {
  const queryClient = useQueryClient();
  const queryKey = financialStatementsQueryKey({ startDate, endDate, branchId });
  const isRangeValid = Boolean(startDate && endDate && startDate <= endDate);

  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const params = buildFinancialParams({ startDate, endDate, branchId });
      const res = await api.get("/accounting/statements", { params });
      if (res.data?.success && res.data?.data) return res.data.data;
      if (res.data?.data) return res.data.data;
      return null;
    },
    enabled: Boolean(enabled && isRangeValid),
    staleTime: 1 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  const refresh = () => {
    return queryClient.invalidateQueries({ queryKey });
  };

  return { ...query, refresh };
};

const parseFilenameFromDisposition = (headerValue) => {
  if (!headerValue || typeof headerValue !== "string") return null;
  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = headerValue.match(/filename="?([^";\n]+)"?/i);
  return plainMatch?.[1]?.trim() || null;
};

export const triggerBlobDownload = (blob, filename) => {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};

export const downloadQaydExcel = async ({ startDate, endDate, branchId } = {}) => {
  const params = buildFinancialParams({ startDate, endDate, branchId });
  const res = await api.get("/accounting/export/qayd-excel", {
    params,
    responseType: "blob",
  });

  const fallbackName = `qummash-qayd-xbrl-${startDate || "start"}_${endDate || "end"}.xlsx`;
  const disposition =
    res.headers?.["content-disposition"] || res.headers?.["Content-Disposition"];
  const filename = parseFilenameFromDisposition(disposition) || fallbackName;

  const blob =
    res.data instanceof Blob
      ? res.data
      : new Blob([res.data], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });

  triggerBlobDownload(blob, filename);
  return { filename };
};
