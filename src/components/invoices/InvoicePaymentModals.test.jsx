import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { toast } from "react-toastify";
import { RecordPaymentModal, ConvertProformaModal } from "./InvoicePaymentModals";
import { renderWithProviders } from "../../test/renderWithProviders";

const recordMutateAsync = vi.fn();
const convertMutateAsync = vi.fn();

vi.mock("../../hooks/useInvoicePayments", () => ({
  useRecordInvoicePayment: () => ({ mutateAsync: recordMutateAsync, isPending: false }),
  useConvertProforma: () => ({ mutateAsync: convertMutateAsync, isPending: false }),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("RecordPaymentModal", () => {
  const unpaidInvoice = {
    id: 10,
    invoice_number: "INV-10",
    total_amount: 100,
    paid_amount: 40,
    balance_due: 60,
  };

  it("blocks overpayments exceeding balance due", () => {
    const onClose = vi.fn();
    const { container } = renderWithProviders(
      <RecordPaymentModal invoice={unpaidInvoice} theme="dark" onClose={onClose} />,
    );

    const amountInput = container.querySelector('input[type="number"]');
    fireEvent.change(amountInput, { target: { value: "75" } });
    fireEvent.submit(amountInput.closest("form"));

    expect(toast.error).toHaveBeenCalled();
    expect(recordMutateAsync).not.toHaveBeenCalled();
  });

  it("submits valid payment and closes modal", async () => {
    const onClose = vi.fn();
    recordMutateAsync.mockResolvedValueOnce({ success: true });
    const { container } = renderWithProviders(
      <RecordPaymentModal invoice={unpaidInvoice} theme="light" onClose={onClose} />,
    );

    const select = container.querySelector("select");
    fireEvent.change(select, { target: { value: "K-Net" } });
    fireEvent.submit(select.closest("form"));

    await waitFor(() => {
      expect(recordMutateAsync).toHaveBeenCalledWith({
        id: 10,
        data: {
          method: "K-Net",
          amount: 60,
          reference_number: undefined,
          notes: undefined,
        },
      });
      expect(onClose).toHaveBeenCalled();
    });
  });
});

describe("ConvertProformaModal", () => {
  const proformaInvoice = {
    id: 22,
    invoice_number: "PRO-22",
    status: "Proforma",
    total_amount: 80,
  };

  it("converts proforma in full, partial, and unpaid modes", async () => {
    const onClose = vi.fn();
    convertMutateAsync.mockResolvedValue({ success: true });

    const { container } = renderWithProviders(
      <ConvertProformaModal invoice={proformaInvoice} theme="dark" onClose={onClose} />,
    );

    // Switch to Unpaid (Credit) mode and submit -> empty payments array
    const modeButtons = container.querySelectorAll(".inv-pay-modal__mode");
    expect(modeButtons).toHaveLength(3);

    fireEvent.click(modeButtons[2]); // unpaid
    fireEvent.submit(container.querySelector("form"));

    await waitFor(() => {
      expect(convertMutateAsync).toHaveBeenCalledWith({
        id: 22,
        data: { payment_mode: "unpaid", payments: [] },
      });
    });

    // Switch to Partial mode -> defaults to half (40 KWD)
    fireEvent.click(modeButtons[1]);
    fireEvent.submit(container.querySelector("form"));

    await waitFor(() => {
      expect(convertMutateAsync).toHaveBeenLastCalledWith({
        id: 22,
        data: { payment_mode: "partial", payments: [{ method: "Cash", amount: 40 }] },
      });
    });
  });
});
