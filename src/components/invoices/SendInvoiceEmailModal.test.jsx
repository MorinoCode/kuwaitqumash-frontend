import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import SendInvoiceEmailModal from "./SendInvoiceEmailModal";
import { renderWithProviders } from "../../test/renderWithProviders";

const mutateAsync = vi.fn();
vi.mock("../../hooks/useInvoicePayments", () => ({
  useSendInvoiceEmail: () => ({ mutateAsync, isPending: false }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SendInvoiceEmailModal", () => {
  it("returns null when no invoice is provided", () => {
    const { container } = renderWithProviders(
      <SendInvoiceEmailModal invoice={null} onClose={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("pre-fills customer email, submits normalized address, and closes on success", async () => {
    const onClose = vi.fn();
    mutateAsync.mockResolvedValueOnce({ success: true });

    renderWithProviders(
      <SendInvoiceEmailModal
        invoice={{
          id: 42,
          invoice_number: "INV-42",
          status: "Paid",
          total_amount: 120.5,
          customer: { id: 1, full_name: "Sara", email: "SARA@Example.COM" },
        }}
        onClose={onClose}
      />,
    );

    const input = screen.getByDisplayValue("SARA@Example.COM");
    expect(input).toBeInTheDocument();

    fireEvent.submit(input.closest("form"));

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({
        id: 42,
        email: "sara@example.com",
        save_to_customer: false,
      });
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("defaults save_to_customer to true when customer has no saved email", async () => {
    const onClose = vi.fn();
    mutateAsync.mockResolvedValueOnce({ success: true });

    renderWithProviders(
      <SendInvoiceEmailModal
        invoice={{
          id: 43,
          invoice_number: "PRO-43",
          status: "Proforma",
          total_amount: 55,
          customer: { id: 2, full_name: "Noor", email: "" },
        }}
        onClose={onClose}
      />,
    );

    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).toBeChecked();

    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "noor@kuwait.kw" } });
    fireEvent.submit(input.closest("form"));

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({
        id: 43,
        email: "noor@kuwait.kw",
        save_to_customer: true,
      });
    });
  });
});
