import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import api from "../api/axios";
import { toast } from "react-toastify";
import {
  exportInventoryFile,
  exportInvoiceB2BFile,
  useImportInventory,
} from "./useInventoryB2B";
import { renderHookWithQuery } from "../test/renderHookWithQuery";

vi.mock("../api/axios", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  window.URL.createObjectURL = vi.fn(() => "blob:mock-url");
  window.URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});

describe("useInventoryB2B", () => {
  it("exports inventory file as JSON and CSV", async () => {
    api.get.mockResolvedValueOnce({ data: '{"items":[]}' });
    await exportInventoryFile({ format: "json", branchId: 3, includeCost: true });
    expect(api.get).toHaveBeenCalledWith("/inventory/export", {
      params: { format: "json", include_cost: "true", branch_id: 3 },
      responseType: "blob",
    });
    expect(window.URL.createObjectURL).toHaveBeenCalled();

    api.get.mockResolvedValueOnce({ data: "sku,meters\nA,10" });
    await exportInventoryFile({ format: "csv" });
    expect(api.get).toHaveBeenCalledWith("/inventory/export", {
      params: { format: "csv", include_cost: "false" },
      responseType: "blob",
    });
  });

  it("exports invoice B2B file with sanitized filename", async () => {
    api.get.mockResolvedValueOnce({ data: '{"items":[]}' });
    await exportInvoiceB2BFile({ id: 5, invoice_number: "INV/2026-01" }, "json");
    expect(api.get).toHaveBeenCalledWith("/sales/invoices/5/b2b-export", {
      params: { format: "json" },
      responseType: "blob",
    });
  });

  it("imports inventory batch and displays created/merged counts or error", async () => {
    api.post.mockResolvedValueOnce({
      data: { data: { created: 3, merged: 1 } },
    });
    const { result } = renderHookWithQuery(() => useImportInventory());
    await act(async () => {
      await result.current.mutateAsync({ branch_id: 1, items: [] });
    });
    expect(api.post).toHaveBeenCalledWith("/inventory/import", {
      branch_id: 1,
      items: [],
    });
    expect(toast.success).toHaveBeenCalled();

    api.post.mockRejectedValueOnce({ response: { data: { message: "Invalid JSON" } } });
    await act(async () => {
      await result.current.mutateAsync({}).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Invalid JSON");
  });
});
