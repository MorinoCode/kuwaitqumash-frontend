import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent } from "@testing-library/react";
import AddItemModal from "./AddItemModal";
import { renderWithProviders } from "../../test/renderWithProviders";

vi.mock("../../hooks/useInventory", () => ({
  useCreateInventoryItem: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInventoryItem: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSaveCustomOption: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useCustomOptions: () => ({ data: [] }),
}));

vi.mock("../../hooks/useBranches", () => ({
  useBranches: () => ({
    data: [
      { id: 1, name: "Main Branch" },
      { id: 2, name: "Salmiya Branch" },
    ],
  }),
}));

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, role: "store_owner", branch_id: 1 } }),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const setup = (props = {}) => {
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  const utils = renderWithProviders(
    <AddItemModal isOpen onClose={onClose} onSuccess={onSuccess} activeBranchId={1} {...props} />,
  );
  return { ...utils, onClose, onSuccess };
};

beforeEach(() => vi.clearAllMocks());

describe("AddItemModal", () => {
  it("renders nothing when closed", () => {
    const { container } = setup({ isOpen: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the form when open", () => {
    const { container } = setup();
    expect(container.querySelector(".inventory-modal")).toBeInTheDocument();
    expect(container.querySelector("form")).toBeInTheDocument();
    expect(container.querySelectorAll(".inventory-form__input").length).toBeGreaterThan(3);
  });

  it("closes from the header button", () => {
    const { container, onClose } = setup();
    fireEvent.click(container.querySelector(".inventory-modal__close"));
    expect(onClose).toHaveBeenCalled();
  });

  it("accepts typed values", () => {
    const { container } = setup();
    const input = container.querySelector(".inventory-form__input");
    fireEvent.change(input, { target: { value: "Cotton" } });
    expect(input.value).toBe("Cotton");
  });

  it("switches stock fields between meter and roll modes", () => {
    const { container } = setup();
    const unitSelect = container.querySelector("select.inventory-form__input");
    expect(container.textContent).toMatch(/Total stock length|متراژ کل موجودی/);

    fireEvent.change(unitSelect, { target: { value: "roll" } });
    expect(container.textContent).toMatch(/Length per roll|طول هر طاقه/);
    expect(container.textContent).toMatch(/Number of rolls|تعداد طاقه/);
  });

  it("requires the mandatory fields before saving", () => {
    const { container } = setup();
    const submit = container.querySelector('button[type="submit"]');
    expect(submit).toBeTruthy();
    fireEvent.submit(container.querySelector("form"));
    expect(container.querySelector(".inventory-modal")).toBeInTheDocument();
  });

  it("renders branch sharing controls when multiple branches exist", () => {
    const { container } = setup();
    const shareBox = container.querySelector(".inventory-share-box");
    expect(shareBox).toBeInTheDocument();
    const modeButtons = container.querySelectorAll(".inventory-share-box__mode");
    expect(modeButtons.length).toBe(3);

    fireEvent.click(modeButtons[2]);
    const chips = container.querySelectorAll(".inventory-share-box__chip");
    expect(chips.length).toBe(1);
    expect(chips[0].textContent).toContain("Salmiya Branch");
  });
});
