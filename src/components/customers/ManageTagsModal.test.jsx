import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import ManageTagsModal from "./ManageTagsModal";
import { renderWithProviders } from "../../test/renderWithProviders";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ManageTagsModal", () => {
  it("returns null when closed", () => {
    const { container } = renderWithProviders(
      <ManageTagsModal isOpen={false} onClose={vi.fn()} tags={[]} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("creates, edits, and deletes customer tags", async () => {
    const onCreateTag = vi.fn().mockResolvedValue({});
    const onUpdateTag = vi.fn().mockResolvedValue({});
    const onDeleteTag = vi.fn().mockResolvedValue({});
    const tags = [{ id: 1, name: "VIP", color: "#0F8A7E", customer_count: 4 }];

    const { container } = renderWithProviders(
      <ManageTagsModal
        isOpen={true}
        onClose={vi.fn()}
        tags={tags}
        onCreateTag={onCreateTag}
        onUpdateTag={onUpdateTag}
        onDeleteTag={onDeleteTag}
      />,
    );

    expect(screen.getByText("VIP")).toBeInTheDocument();

    // Create a new tag
    const nameInput = container.querySelector('form input[type="text"]');
    fireEvent.change(nameInput, { target: { value: "Wholesale" } });
    fireEvent.submit(nameInput.closest("form"));

    await waitFor(() => {
      expect(onCreateTag).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Wholesale" }),
      );
    });

    // Click edit on existing tag, rename, and save
    const actionButtons = container.querySelectorAll(".customers-table__actions-group button");
    expect(actionButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(actionButtons[0]);

    const editInput = screen.getByDisplayValue("VIP");
    fireEvent.change(editInput, { target: { value: "Super VIP" } });
    const saveBtn = container.querySelector(".customer-tag-picker__save-btn");
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(onUpdateTag).toHaveBeenCalledWith({
        tagId: 1,
        data: expect.objectContaining({ name: "Super VIP" }),
      });
    });

    // Click delete on existing tag
    const deleteBtns = container.querySelectorAll(".customers-table__actions-group button");
    fireEvent.click(deleteBtns[deleteBtns.length - 1]);
    await waitFor(() => {
      expect(onDeleteTag).toHaveBeenCalledWith(1);
    });
  });
});
