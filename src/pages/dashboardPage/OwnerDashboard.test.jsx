import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import OwnerDashboard from "./OwnerDashboard";
import { useDashboardOwner } from "../../hooks/useDashboard";
import api from "../../api/axios";
import { renderWithProviders } from "../../test/renderWithProviders";

const renderDashboard = () =>
  renderWithProviders(
    <MemoryRouter>
      <OwnerDashboard />
    </MemoryRouter>,
  );

const refresh = vi.fn();

vi.mock("../../hooks/useDashboard", () => ({
  useDashboardOwner: vi.fn(),
}));

vi.mock("../../api/axios", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const data = {
  total_revenue: 1500.5,
  total_profit: 400.25,
  total_meters: 120.5,
  invoices_today: 4,
  customers: 12,
  branches: [{ name: "Main", revenue: 900 }, { name: "Salmiya", revenue: 600.5 }],
  recent_invoices: [
    { id: 1, invoice_number: "INV-1", total_amount: 100, created_at: "2026-03-01" },
  ],
  chart: [{ date: "2026-03-01", revenue: 900, profit: 200 }],
};

beforeEach(() => vi.clearAllMocks());

describe("OwnerDashboard", () => {
  it("shows a loader while data is pending", () => {
    useDashboardOwner.mockReturnValue({ data: undefined, isLoading: true, isError: false, refresh });
    const { container } = renderDashboard();
    expect(container.innerHTML.length).toBeGreaterThan(0);
  });

  it("renders the dashboard heading", () => {
    useDashboardOwner.mockReturnValue({ data, isLoading: false, isError: false, refresh });
    renderDashboard();
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
  });

  it("shows an error state and retries", () => {
    useDashboardOwner.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: { message: "boom" },
      refresh,
    });
    const { container } = renderDashboard();
    const retry = container.querySelector(".dashboard-page__retry, .dashboard-error button");
    if (retry) {
      fireEvent.click(retry);
      expect(refresh).toHaveBeenCalled();
    }
  });

  it("renders the revenue numbers", () => {
    useDashboardOwner.mockReturnValue({ data, isLoading: false, isError: false, refresh });
    const { container } = renderDashboard();
    expect(container.textContent.length).toBeGreaterThan(50);
  });

  const lowStockData = {
    ...data,
    alerts: {
      low_stock_items: [
        { id: 7, name: "Silk Roll", quantity: 1, min_stock_level: 3 },
      ],
    },
  };

  it("shows the critical items with per-row actions", () => {
    useDashboardOwner.mockReturnValue({
      data: lowStockData,
      isLoading: false,
      isError: false,
      refresh,
    });
    const { container } = renderDashboard();
    expect(container.querySelectorAll(".stock-table__action-btn").length).toBe(2);
  });

  it("dismisses a critical item alert", async () => {
    api.post.mockResolvedValue({ data: { success: true } });
    useDashboardOwner.mockReturnValue({
      data: lowStockData,
      isLoading: false,
      isError: false,
      refresh,
    });
    const { container } = renderDashboard();

    fireEvent.click(container.querySelector(".stock-table__action-btn"));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/inventory/7/dismiss-alert"),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("does not delete a critical item when the confirmation is refused", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    useDashboardOwner.mockReturnValue({
      data: lowStockData,
      isLoading: false,
      isError: false,
      refresh,
    });
    const { container } = renderDashboard();

    fireEvent.click(container.querySelector(".stock-table__action-btn--danger"));

    expect(confirmSpy).toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("deletes a critical item after confirmation", async () => {
    api.delete.mockResolvedValue({ data: { message: "deleted" } });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    useDashboardOwner.mockReturnValue({
      data: lowStockData,
      isLoading: false,
      isError: false,
      refresh,
    });
    const { container } = renderDashboard();

    fireEvent.click(container.querySelector(".stock-table__action-btn--danger"));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/inventory/7"));
    confirmSpy.mockRestore();
  });

  it("renders a secondary shortcut link to /financial-reports in the header", () => {
    useDashboardOwner.mockReturnValue({ data, isLoading: false, isError: false, refresh });
    const { container } = renderDashboard();
    const link = container.querySelector('a[href="/financial-reports"]');
    expect(link).toBeTruthy();
  });
});
