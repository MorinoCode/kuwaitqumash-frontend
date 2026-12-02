import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import api from "../api/axios";
import { toast } from "react-toastify";
import {
  useRecordInvoicePayment,
  useConvertProforma,
  useVoidProforma,
  useSendInvoiceEmail,
  useUpdateInvoice,
} from "./useInvoicePayments";
import { renderHookWithQuery } from "../test/renderHookWithQuery";

vi.mock("../api/axios", () => ({
  default: { post: vi.fn(), put: vi.fn() },
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useInvoicePayments hooks", () => {
  it("records partial & full invoice payments and surfaces server errors", async () => {
    api.post.mockResolvedValueOnce({ data: { data: { status: "Paid" } } });
    const { result } = renderHookWithQuery(() => useRecordInvoicePayment());
    await act(async () => {
      await result.current.mutateAsync({ id: 5, data: { method: "Cash", amount: 50 } });
    });
    expect(api.post).toHaveBeenCalledWith("/sales/invoices/5/payments", {
      method: "Cash",
      amount: 50,
    });
    expect(toast.success).toHaveBeenCalledTimes(1);

    api.post.mockResolvedValueOnce({ data: { data: { status: "Partially Paid" } } });
    await act(async () => {
      await result.current.mutateAsync({ id: 6, data: { method: "K-Net", amount: 20 } });
    });
    expect(toast.success).toHaveBeenCalledTimes(2);

    api.post.mockRejectedValueOnce({ response: { data: { message: "Exceeds balance" } } });
    await act(async () => {
      await result.current.mutateAsync({ id: 6, data: {} }).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Exceeds balance");
  });

  it("converts and voids proforma invoices", async () => {
    api.post.mockResolvedValueOnce({ data: { success: true } });
    const { result: conv } = renderHookWithQuery(() => useConvertProforma());
    await act(async () => {
      await conv.current.mutateAsync({ id: 7, data: { payment_mode: "paid" } });
    });
    expect(api.post).toHaveBeenCalledWith("/sales/invoices/7/convert-proforma", {
      payment_mode: "paid",
    });

    api.post.mockRejectedValueOnce({ response: { data: { message: "Out of stock" } } });
    await act(async () => {
      await conv.current.mutateAsync({ id: 7, data: {} }).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Out of stock");

    api.post.mockResolvedValueOnce({ data: { success: true } });
    const { result: voidHook } = renderHookWithQuery(() => useVoidProforma());
    await act(async () => {
      await voidHook.current.mutateAsync(8);
    });
    expect(api.post).toHaveBeenCalledWith("/sales/invoices/8/void");

    api.post.mockRejectedValueOnce({ response: { data: { message: "Not proforma" } } });
    await act(async () => {
      await voidHook.current.mutateAsync(8).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Not proforma");
  });

  it("sends invoice emails and handles EMAIL_NOT_CONFIGURED cleanly", async () => {
    api.post.mockResolvedValueOnce({
      data: { success: true, data: { customer_email_saved: true } },
    });
    const { result } = renderHookWithQuery(() => useSendInvoiceEmail());
    await act(async () => {
      await result.current.mutateAsync({
        id: 9,
        email: "cust@kw.com",
        save_to_customer: true,
      });
    });
    expect(api.post).toHaveBeenCalledWith("/sales/invoices/9/send-email", {
      email: "cust@kw.com",
      save_to_customer: true,
    });
    expect(toast.success).toHaveBeenCalled();

    api.post.mockRejectedValueOnce({
      response: { data: { code: "EMAIL_NOT_CONFIGURED", message: "No SMTP" } },
    });
    await act(async () => {
      await result.current.mutateAsync({ id: 9 }).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalled();
  });

  it("updates an invoice atomically via PUT /sales/invoices/:id", async () => {
    api.put.mockResolvedValueOnce({ data: { success: true } });
    const { result } = renderHookWithQuery(() => useUpdateInvoice());
    await act(async () => {
      await result.current.mutateAsync({ id: 12, data: { notes: "Edited" } });
    });
    expect(api.put).toHaveBeenCalledWith("/sales/invoices/12", { notes: "Edited" });
    expect(toast.success).toHaveBeenCalled();

    api.put.mockRejectedValueOnce({ response: { data: { message: "Forbidden" } } });
    await act(async () => {
      await result.current.mutateAsync({ id: 12, data: {} }).catch(() => {});
    });
    expect(toast.error).toHaveBeenCalledWith("Forbidden");
  });
});
