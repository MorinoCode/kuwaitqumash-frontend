import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { waitFor, act } from "@testing-library/react";
import api from "../api/axios";
import {
  useFinancialStatements,
  downloadQaydExcel,
  buildFinancialParams,
  financialStatementsQueryKey,
} from "./useFinancialReports";
import { renderHookWithQuery } from "../test/renderHookWithQuery";

vi.mock("../api/axios", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

describe("useFinancialReports", () => {
  let createObjectURLSpy;
  let revokeObjectURLSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    if (!window.URL.createObjectURL) {
      window.URL.createObjectURL = vi.fn();
    }
    if (!window.URL.revokeObjectURL) {
      window.URL.revokeObjectURL = vi.fn();
    }
    createObjectURLSpy = vi
      .spyOn(window.URL, "createObjectURL")
      .mockReturnValue("blob:mock-qayd-url");
    revokeObjectURLSpy = vi
      .spyOn(window.URL, "revokeObjectURL")
      .mockImplementation(() => {});
  });

  afterEach(() => {
    createObjectURLSpy.mockRestore();
    revokeObjectURLSpy.mockRestore();
  });

  it("builds query params omitting branch_id when branchId is all or empty", () => {
    expect(
      buildFinancialParams({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: "all",
      }),
    ).toEqual({ startDate: "2026-01-01", endDate: "2026-12-31" });

    expect(
      buildFinancialParams({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: 3,
      }),
    ).toEqual({ startDate: "2026-01-01", endDate: "2026-12-31", branch_id: "3" });
  });

  it("builds a stable query key", () => {
    expect(
      financialStatementsQueryKey({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: "all",
      }),
    ).toEqual(["accounting", "statements", "2026-01-01", "2026-12-31", "all"]);
  });

  it("fetches statements with startDate, endDate, and optional branch_id", async () => {
    const payload = {
      meta: { store_name: "Al-Noor Textiles", currency: "KWD" },
      trial_balance: { is_balanced: true, rows: [], total_debit: 0, total_credit: 0 },
    };
    api.get.mockResolvedValue({ data: { success: true, data: payload } });

    const { result } = renderHookWithQuery(() =>
      useFinancialStatements({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: "2",
      }),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/accounting/statements", {
      params: {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branch_id: "2",
      },
    });
    expect(result.current.data).toEqual(payload);
  });

  it("omits branch_id when branchId is all", async () => {
    api.get.mockResolvedValue({ data: { success: true, data: { meta: {} } } });

    const { result } = renderHookWithQuery(() =>
      useFinancialStatements({
        startDate: "2026-01-01",
        endDate: "2026-06-30",
        branchId: "all",
      }),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/accounting/statements", {
      params: { startDate: "2026-01-01", endDate: "2026-06-30" },
    });
  });

  it("does not run when enabled is false or date range is invalid", () => {
    const disabledHook = renderHookWithQuery(() =>
      useFinancialStatements({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        enabled: false,
      }),
    );
    expect(disabledHook.result.current.fetchStatus).toBe("idle");

    const invalidRangeHook = renderHookWithQuery(() =>
      useFinancialStatements({
        startDate: "2026-12-31",
        endDate: "2026-01-01",
      }),
    );
    expect(invalidRangeHook.result.current.fetchStatus).toBe("idle");
    expect(api.get).not.toHaveBeenCalled();
  });

  it("invalidates statements query on refresh()", async () => {
    api.get.mockResolvedValue({ data: { success: true, data: { meta: {} } } });
    const { result, client } = renderHookWithQuery(() =>
      useFinancialStatements({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: "all",
      }),
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const invalidateSpy = vi.spyOn(client, "invalidateQueries");
    act(() => {
      result.current.refresh();
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["accounting", "statements", "2026-01-01", "2026-12-31", "all"],
    });
  });

  it("downloads the Qayd XBRL Excel workbook using blob response", async () => {
    const fakeBlob = new Blob(["xlsx-bytes"], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    api.get.mockResolvedValue({
      data: fakeBlob,
      headers: {},
    });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const res = await downloadQaydExcel({
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      branchId: "4",
    });

    expect(api.get).toHaveBeenCalledWith("/accounting/export/qayd-excel", {
      params: {
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branch_id: "4",
      },
      responseType: "blob",
    });
    expect(res.filename).toBe("qummash-qayd-xbrl-2026-01-01_2026-12-31.xlsx");
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith("blob:mock-qayd-url");

    clickSpy.mockRestore();
  });

  it("uses content-disposition filename when provided by the server", async () => {
    api.get.mockResolvedValue({
      data: new Uint8Array([1, 2, 3]),
      headers: {
        "content-disposition":
          'attachment; filename="qummash-qayd-xbrl-custom.xlsx"',
      },
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const res = await downloadQaydExcel({
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });

    expect(res.filename).toBe("qummash-qayd-xbrl-custom.xlsx");
    clickSpy.mockRestore();
  });
});
