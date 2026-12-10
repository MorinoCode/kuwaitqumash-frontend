import { describe, it, expect, vi, beforeEach } from "vitest";
import { waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import api from "../../api/axios";
import { useBranches } from "../../hooks/useBranches";
import ShiftSummaryPage from "./ShiftSummaryPage";
import { renderWithProviders } from "../../test/renderWithProviders";

vi.mock("../../api/axios", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

vi.mock("../../hooks/useBranches", () => ({
  useBranches: vi.fn(),
}));

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1, full_name: "Owner", role: "store_owner", branch_id: 1 } }),
}));

const mockSummary = {
  store_name: "Al-Noor Textiles",
  branch_name: "Main",
  date: "2026-05-10",
  start_time: "00:00",
  end_time: "23:59",
  generated_by: "Owner",
  totals: {
    invoices_count: 3,
    proforma_count: 1,
    gross_sales: 160,
    total_discount: 10,
    net_sales: 150,
    total_meters: 25,
    total_collected: 140,
    prior_balance_collected: 0,
    refund_count: 1,
    total_refunded: 20,
    net_collected: 120,
    outstanding_count: 1,
    outstanding_created_today: 10,
  },
  payment_methods: [
    { method: "Cash", method_ar: "نقدي", collected: 70, refunded: 20, net: 50, tx_count: 2 },
    { method: "K-Net", method_ar: "كي نت", collected: 70, refunded: 0, net: 70, tx_count: 1 },
  ],
  items_sold: [
    {
      inventory_item_id: 5,
      item_name: "Italian Silk",
      item_name_ar: "حرير إيطالي",
      meters_sold: 25,
      qty_sold: 2,
      total_amount: 150,
    },
  ],
  staff_breakdown: [
    { staff_id: 1, staff_name: "Owner", invoice_count: 3, total_meters: 25, net_sales: 150 },
  ],
  delivery_defaults: {
    owner_email: "owner@store.kw",
    owner_phone: "96599887766",
    email_configured: true,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  useBranches.mockReturnValue({ data: [{ id: 1, name: "Main" }], isLoading: false });
  api.get.mockResolvedValue({ data: { success: true, data: mockSummary } });
});

describe("ShiftSummaryPage", () => {
  it("loads and displays shift summary KPIs, payment methods, and items sold", async () => {
    const { container } = renderWithProviders(
      <MemoryRouter>
        <ShiftSummaryPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(container.textContent).toContain("150.000"));
    expect(container.textContent).toContain("120.000");
    expect(container.textContent).toContain("Italian Silk");
    expect(container.textContent).toContain("K-Net");
  });

  it("computes live cash drawer variance when counted cash is entered", async () => {
    const { container } = renderWithProviders(
      <MemoryRouter>
        <ShiftSummaryPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(container.querySelector("#counted-cash-input")).toBeInTheDocument());
    fireEvent.change(container.querySelector("#counted-cash-input"), {
      target: { value: "48.5" },
    });

    expect(container.textContent).toContain("-1.500");
  });
});
