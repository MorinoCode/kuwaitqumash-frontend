import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import StockTransferModal from "./StockTransferModal";
import { renderWithProviders } from "../../test/renderWithProviders";

const createMutateAsync = vi.fn();

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, role: "store_owner", branch_id: 1 } }),
}));

vi.mock("../../hooks/useStockTransfers", () => ({
  useBranchesDirectory: () => ({
    data: [
      { id: 1, name: "Main Branch" },
      { id: 2, name: "Salmiya Branch" },
    ],
  }),
  useCreateStockTransfer: () => ({ mutateAsync: createMutateAsync, isPending: false }),
}));

vi.mock("../../hooks/useInventory", () => ({
  useInventory: () => ({
    isLoading: false,
    data: {
      data: [
        {
          id: 10,
          branch_id: 1,
          item_name: "Italian Silk",
          fabric_type: "Silk",
          color: "Blue",
          length_m: 30,
          quantity: 1,
          status: "In Stock",
        },
      ],
    },
  }),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("StockTransferModal", () => {
  it("adds an owned source fabric roll and dispatches transfer to destination branch", async () => {
    createMutateAsync.mockResolvedValueOnce({ success: true });
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    const { container } = renderWithProviders(
      <StockTransferModal
        isOpen={true}
        onClose={onClose}
        onSuccess={onSuccess}
        activeBranchId={1}
      />,
    );

    expect(screen.getByText(/Italian Silk/i)).toBeInTheDocument();

    // Add item line
    const addBtn = container.querySelector(".transfer-modal__add-btn");
    expect(addBtn).toBeTruthy();
    fireEvent.click(addBtn);

    // Adjust meters to 12 and submit form
    const meterInput = container.querySelector('input[type="number"]');
    expect(meterInput).toBeTruthy();
    fireEvent.change(meterInput, { target: { value: "12" } });

    const form = container.querySelector("form");
    fireEvent.submit(form);

    await waitFor(() => {
      expect(createMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          from_branch_id: 1,
          to_branch_id: 2,
          items: [{ inventory_item_id: 10, meters: 12 }],
        }),
      );
      expect(onSuccess).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });
});
