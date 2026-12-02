import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import ImportContactsModal from "./ImportContactsModal";
import { renderWithProviders } from "../../test/renderWithProviders";

const importMutateAsync = vi.fn();
const checkDupsMock = vi.fn();

vi.mock("../../hooks/useCustomers", () => ({
  checkCustomerImportDuplicates: (...args) => checkDupsMock(...args),
  useImportCustomers: () => ({ mutateAsync: importMutateAsync, isPending: false }),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ImportContactsModal", () => {
  it("returns null when closed", () => {
    const { container } = renderWithProviders(
      <ImportContactsModal isOpen={false} onClose={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("parses a CSV contact file, checks DB duplicates, and imports selected contacts", async () => {
    checkDupsMock.mockResolvedValueOnce({
      "96599112233": { id: 1, full_name: "Existing" },
    });
    importMutateAsync.mockResolvedValueOnce({
      data: { imported_count: 1, skipped_duplicates: 1, tagged_duplicates: 0 },
    });

    const onImported = vi.fn();
    const { container } = renderWithProviders(
      <ImportContactsModal
        isOpen={true}
        onClose={vi.fn()}
        availableTags={[{ id: 5, name: "VIP", color: "#0F8A7E" }]}
        activeBranchId={1}
        onImported={onImported}
      />,
    );

    const csvText = "Name,Phone,Email\nExisting,+96599112233,a@b.com\nNew Client,66554433,new@kw.com\n";
    const file = new File([csvText], "contacts.csv", { type: "text/csv" });
    file.text = vi.fn().mockResolvedValue(csvText);

    const fileInput = container.querySelector('input[type="file"]');
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText("New Client")).toBeInTheDocument();
    });

    // Click primary import button
    const confirmBtn = container.querySelector(".customers-page__btn--primary");
    expect(confirmBtn).toBeTruthy();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(importMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          branch_id: 1,
          contacts: expect.arrayContaining([
            expect.objectContaining({ full_name: "New Client" }),
          ]),
        }),
      );
      expect(onImported).toHaveBeenCalled();
    });
  });
});
