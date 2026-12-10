import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent } from "@testing-library/react";
import StockTransfersPanel from "./StockTransfersPanel";
import { renderWithProviders } from "../../test/renderWithProviders";

const receiveMutate = vi.fn();
const cancelMutate = vi.fn();

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 2, role: "sales_man", branch_id: 2 } }),
}));

vi.mock("../../hooks/useStockTransfers", () => ({
  useStockTransfers: () => ({
    isLoading: false,
    data: {
      data: [
        {
          id: 10,
          transfer_number: "TR-20261201-ABCD",
          from_branch_id: 1,
          to_branch_id: 2,
          status: "pending",
          notes: "Urgent",
          from_branch: { id: 1, name: "Main Branch" },
          to_branch: { id: 2, name: "Salmiya Branch" },
          creator: { id: 1, full_name: "Ali" },
          items: [
            {
              id: 1,
              meters: "12.500",
              item_snapshot: { item_name: "Silk Floral", sku: "SI-FLO-BLK-4K9M" },
            },
          ],
        },
      ],
    },
  }),
  useReceiveStockTransfer: () => ({ mutate: receiveMutate, isPending: false }),
  useCancelStockTransfer: () => ({ mutate: cancelMutate, isPending: false }),
}));

beforeEach(() => vi.clearAllMocks());

describe("StockTransfersPanel", () => {
  it("renders pending incoming transfer and allows destination salesman to receive or cancel", () => {
    const { container } = renderWithProviders(
      <StockTransfersPanel
        theme="dark"
        activeBranchId={2}
        onOpenNewTransfer={vi.fn()}
        canCreateTransfer={true}
      />,
    );

    expect(container.textContent).toContain("TR-20261201-ABCD");
    expect(container.textContent).toContain("Main Branch");
    expect(container.textContent).toContain("Salmiya Branch");
    expect(container.textContent).toContain("SI-FLO-BLK-4K9M");

    fireEvent.click(container.querySelector(".transfer-card__btn--receive"));
    expect(receiveMutate).toHaveBeenCalledWith(10);

    fireEvent.click(container.querySelector(".transfer-card__btn--cancel"));
    expect(cancelMutate).toHaveBeenCalledWith(10);
  });
});
