import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import ImportInventoryModal from "./ImportInventoryModal";
import { renderWithProviders } from "../../test/renderWithProviders";

const importMutateAsync = vi.fn();

vi.mock("../../hooks/useInventoryB2B", () => ({
  useImportInventory: () => ({ mutateAsync: importMutateAsync, isPending: false }),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ImportInventoryModal", () => {
  it("parses a Qummash B2B JSON file, applies +50% markup, and submits import", async () => {
    importMutateAsync.mockResolvedValueOnce({ data: { created: 1, merged: 0 } });
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    const { container } = renderWithProviders(
      <ImportInventoryModal
        isOpen={true}
        onClose={onClose}
        onSuccess={onSuccess}
        activeBranchId={2}
      />,
    );

    const payload = JSON.stringify({
      format: "qummash-b2b-v1",
      source_store: "Al-Bloukat Wholesale",
      items: [
        {
          fabric_type: "Silk",
          item_name: "Wholesale Silk",
          length_m: 20,
          cost_per_meter: 10,
          price_per_meter: 10,
          sku: "WS-SLK-01",
        },
      ],
    });
    const file = new File([payload], "b2b.json", { type: "application/json" });
    file.text = vi.fn().mockResolvedValue(payload);

    const fileInput = container.querySelector('input[type="file"]');
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText(/Wholesale Silk/i)).toBeInTheDocument();
    });

    // Click +40% markup button (cost 10 -> price 14)
    const markupBtn = screen.getByRole("button", { name: /\+40%/i });
    fireEvent.click(markupBtn);

    const confirmBtn = container.querySelector(".inventory-btn--primary");
    expect(confirmBtn).toBeTruthy();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(importMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          branch_id: 2,
          items: [
            expect.objectContaining({
              sku: "WS-SLK-01",
              length_m: 20,
              price_per_meter: 14,
            }),
          ],
        }),
      );
      expect(onSuccess).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });
});
