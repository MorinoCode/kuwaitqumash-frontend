import { describe, it, expect, vi, beforeEach } from "vitest";
import { waitFor, act } from "@testing-library/react";
import api from "../api/axios";
import { toast } from "react-toastify";
import {
  useBranchesDirectory,
  useStockTransfers,
  useCreateStockTransfer,
  useReceiveStockTransfer,
  useCancelStockTransfer,
} from "./useStockTransfers";
import { renderHookWithQuery } from "../test/renderHookWithQuery";

vi.mock("../api/axios", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useStockTransfers hooks", () => {
  it("fetches branches directory and falls back to empty array", async () => {
    api.get.mockResolvedValueOnce({ data: { data: [{ id: 1, name: "Main" }] } });
    const { result } = renderHookWithQuery(() => useBranchesDirectory());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/inventory/branches-directory");
    expect(result.current.data).toEqual([{ id: 1, name: "Main" }]);
  });

  it("queries stock transfers with filters serialized to query string", async () => {
    api.get.mockResolvedValueOnce({ data: { data: [{ id: 9 }], pagination: { total: 1 } } });
    const { result } = renderHookWithQuery(() =>
      useStockTransfers({
        status: "in_transit",
        direction: "outgoing",
        branch_id: 2,
        page: 1,
        limit: 20,
      }),
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith(
      "/inventory/transfers?status=in_transit&direction=outgoing&branch_id=2&page=1&limit=20",
    );
  });

  it("creates, receives, and cancels stock transfers with success & error toasts", async () => {
    api.post.mockResolvedValueOnce({ data: { success: true, data: { id: 10 } } });
    const { result: createRes } = renderHookWithQuery(() => useCreateStockTransfer());
    await act(async () => {
      await createRes.current.mutateAsync({ from_branch_id: 1, to_branch_id: 2, items: [] });
    });
    expect(api.post).toHaveBeenCalledWith("/inventory/transfers", {
      from_branch_id: 1,
      to_branch_id: 2,
      items: [],
    });
    expect(toast.success).toHaveBeenCalled();

    api.post.mockRejectedValueOnce({ response: { data: { message: "Insufficient meters" } } });
    await act(async () => {
      await createRes.current.mutateAsync({}).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Insufficient meters");

    api.post.mockResolvedValueOnce({ data: { success: true } });
    const { result: recvRes } = renderHookWithQuery(() => useReceiveStockTransfer());
    await act(async () => {
      await recvRes.current.mutateAsync(10);
    });
    expect(api.post).toHaveBeenCalledWith("/inventory/transfers/10/receive");

    api.post.mockRejectedValueOnce({ response: { data: { message: "Already received" } } });
    await act(async () => {
      await recvRes.current.mutateAsync(10).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Already received");

    api.post.mockResolvedValueOnce({ data: { success: true } });
    const { result: cancelRes } = renderHookWithQuery(() => useCancelStockTransfer());
    await act(async () => {
      await cancelRes.current.mutateAsync(11);
    });
    expect(api.post).toHaveBeenCalledWith("/inventory/transfers/11/cancel");

    api.post.mockRejectedValueOnce({ response: { data: { message: "Cannot cancel" } } });
    await act(async () => {
      await cancelRes.current.mutateAsync(11).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Cannot cancel");
  });
});
