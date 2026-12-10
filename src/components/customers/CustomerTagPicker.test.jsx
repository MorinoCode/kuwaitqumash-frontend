import { describe, it, expect, vi } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import CustomerTagPicker from "./CustomerTagPicker";
import { renderWithProviders } from "../../test/renderWithProviders";

const tags = [
  { id: 1, name: "خیاط", color: "#10b981", customer_count: 4 },
  { id: 2, name: "ابریشم", color: "#0ea5e9", customer_count: 2 },
];

describe("CustomerTagPicker", () => {
  it("toggles tags on and off", () => {
    const onChange = vi.fn();
    const { getByText } = renderWithProviders(
      <CustomerTagPicker
        tags={tags}
        selectedTagIds={[1]}
        onChange={onChange}
        theme="dark"
      />,
    );

    fireEvent.click(getByText("ابریشم"));
    expect(onChange).toHaveBeenCalledWith([1, 2]);

    fireEvent.click(getByText("خیاط"));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("supports inline tag creation and auto-selects the created tag", async () => {
    const onChange = vi.fn();
    const onCreateTag = vi.fn().mockResolvedValue({
      data: { id: 9, name: "عید", color: "#0ea5e9" },
    });

    const { container } = renderWithProviders(
      <CustomerTagPicker
        tags={tags}
        selectedTagIds={[1]}
        onChange={onChange}
        onCreateTag={onCreateTag}
        theme="light"
      />,
    );

    fireEvent.click(container.querySelector(".customer-tag-picker__add-toggle"));
    const input = container.querySelector(".customer-tag-picker__input");
    fireEvent.change(input, { target: { value: "عید" } });
    fireEvent.click(container.querySelector(".customer-tag-picker__save-btn"));

    await waitFor(() => {
      expect(onCreateTag).toHaveBeenCalledWith({ name: "عید", color: "#0ea5e9" });
      expect(onChange).toHaveBeenCalledWith([1, 9]);
    });
  });
});
