import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import api from "../../api/axios";
import EditInvoiceModal from "./EditInvoiceModal";
import { renderWithProviders } from "../../test/renderWithProviders";

const updateMutateAsync = vi.fn();

vi.mock("../../api/axios", () => ({
  default: { get: vi.fn() },
}));

vi.mock("../../hooks/useInvoicePayments", () => ({
  useUpdateInvoice: () => ({ mutateAsync: updateMutateAsync, isPending: false }),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("EditInvoiceModal", () => {
  it("loads invoice details, recalculates totals on meter edit, and submits atomic update", async () => {
    const onClose = vi.fn();
    api.get.mockImplementation((url) => {
      if (url === "/sales/55") {
        return Promise.resolve({
          data: {
            data: {
              id: 55,
              invoice_number: "INV-55",
              status: "Paid",
              branch_id: 1,
              customer_id: 7,
              createdAt: "2026-05-10T09:00:00.000Z",
              notes: "Original note",
              items: [
                {
                  inventory_item_id: 101,
                  item_name: "Japanese Silk",
                  barcode: "5901234123457",
                  meters: 10,
                  quantity: 1,
                  price_per_meter: 10,
                  discount: 0,
                },
              ],
              payments: [{ method: "K-Net", amount: 100, reference_number: "REF1" }],
              edit_history: [],
            },
          },
        });
      }
      if (url.startsWith("/customers")) {
        return Promise.resolve({
          data: { data: [{ id: 7, full_name: "Sara", phone: "99112233" }] },
        });
      }
      if (url.startsWith("/inventory")) {
        return Promise.resolve({
          data: {
            data: [
              { id: 102, item_name: "Cotton", status: "In Stock", price_per_meter: 5 },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    updateMutateAsync.mockResolvedValueOnce({ success: true });

    const { container } = renderWithProviders(
      <EditInvoiceModal invoice={{ id: 55, invoice_number: "INV-55" }} onClose={onClose} />,
    );

    await waitFor(() => {
      expect(screen.getByText("Japanese Silk")).toBeInTheDocument();
    });

    // Change meters from 10 -> 6 (new total = 60 KWD) and update payment to 60 KWD
    const numberInputs = container.querySelectorAll('input[type="number"]');
    expect(numberInputs.length).toBeGreaterThanOrEqual(4);
    fireEvent.change(numberInputs[0], { target: { value: "6" } });
    // Last number input is payment amount
    fireEvent.change(numberInputs[numberInputs.length - 1], { target: { value: "60" } });

    const form = container.querySelector("form");
    fireEvent.submit(form);

    await waitFor(() => {
      expect(updateMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 55,
          data: expect.objectContaining({
            customer_id: 7,
            items: [
              expect.objectContaining({
                id: 101,
                meters: 6,
                total_price: 60,
              }),
            ],
            payments: [
              expect.objectContaining({
                method: "K-Net",
                amount: 60,
              }),
            ],
          }),
        }),
      );
      expect(onClose).toHaveBeenCalled();
    });
  });
});
