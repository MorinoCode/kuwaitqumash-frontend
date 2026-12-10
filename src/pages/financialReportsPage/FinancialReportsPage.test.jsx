import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { toast } from "react-toastify";
import i18n from "../../i18n";
import { useBranches } from "../../hooks/useBranches";
import {
  useFinancialStatements,
  downloadQaydExcel,
} from "../../hooks/useFinancialReports";
import FinancialReportsPage from "./FinancialReportsPage";
import { renderWithProviders } from "../../test/renderWithProviders";

let mockUser = {
  id: 1,
  full_name: "Owner User",
  role: "store_owner",
  branch_id: 1,
};

const mockRefresh = vi.fn();

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock("../../hooks/useBranches", () => ({
  useBranches: vi.fn(),
}));

vi.mock("../../hooks/useFinancialReports", () => ({
  useFinancialStatements: vi.fn(),
  downloadQaydExcel: vi.fn(),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const sampleStatements = {
  meta: {
    store_name: "Al-Noor Textiles",
    branch_id: null,
    branch_name: "All Branches",
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    as_of_date: "2026-12-31",
    timezone: "Asia/Kuwait",
    currency: "KWD",
    generated_at: "2026-12-31T10:00:00Z",
    is_historical_as_of: false,
  },
  trial_balance: {
    rows: [
      {
        code: "1110",
        name_ar: "النقدية بالصندوق",
        name_en: "Cash on Hand",
        classification: "Asset",
        classification_ar: "أصول",
        xbrl_tag: "ifrs-full:CashAndCashEquivalents",
        debit: 1250.5,
        credit: 0,
        debit_fils: 1250500,
        credit_fils: 0,
      },
      {
        code: "4100",
        name_ar: "إيرادات المبيعات",
        name_en: "Sales Revenue",
        classification: "Revenue",
        classification_ar: "إيرادات",
        xbrl_tag: "ifrs-full:Revenue",
        debit: 0,
        credit: 1250.5,
        debit_fils: 0,
        credit_fils: 1250500,
      },
    ],
    total_debit: 1250.5,
    total_credit: 1250.5,
    imbalance_fils: 0,
    is_balanced: true,
  },
  income_statement: {
    gross_sales: 5400,
    sales_discounts: 150,
    sales_returns: 250,
    net_revenue: 5000,
    cost_of_sales_gross: 3100,
    cost_of_sales_returns: 100,
    cost_of_sales_net: 3000,
    gross_profit: 2000,
    gross_margin_pct: 40,
    invoices_count: 42,
    refunds_count: 3,
    total_meters_sold: 810.5,
    total_meters_returned: 24.5,
    lines: [],
  },
  balance_sheet: {
    as_of_date: "2026-12-31",
    cash_and_bank: {
      cash: 1250.5,
      knet: 2400.25,
      card: 300,
      link: 150,
      cheque: 100,
      total: 4200.75,
    },
    accounts_receivable: {
      total: 980,
      open_invoices_count: 5,
      aging: {
        current_0_30: 500,
        days_31_60: 250,
        days_61_90: 130,
        over_90: 100,
      },
      top_debtors: [
        {
          customer_id: 11,
          customer_name: "Kuwait Tailoring Co.",
          phone: "96599112233",
          open_invoices_count: 3,
          balance: 650,
        },
      ],
    },
    inventory: {
      on_hand_value: 14500,
      on_hand_meters: 2300.5,
      in_transit_value: 1200,
      in_transit_meters: 180,
      reserved_value: 300,
      total_inventory_value: 16000,
      zero_cost_items_count: 4,
      valuation_method: "Weighted Average",
    },
    customer_overpayments: 45,
    inventory_clearing: 120,
    total_operational_assets: 21180.75,
  },
  audit_checks: [
    {
      id: "tb_equilibrium",
      severity: "ok",
      title_en: "Trial Balance Equilibrium",
      title_ar: "توازن ميزان المراجعة",
      title_fa: "توازن تراز آزمایشی",
      count: 2,
      amount: 0,
      details: "Debits equal credits to the exact fils.",
    },
    {
      id: "zero_cost_skus",
      severity: "warning",
      title_en: "Items Missing Purchase Cost",
      title_ar: "أصناف بدون تكلفة شراء",
      title_fa: "اقلام بدون بهای خرید",
      count: 4,
      amount: 0,
      details: "Assign unit purchase cost to 4 fabric rolls.",
    },
    {
      id: "negative_stock",
      severity: "error",
      title_en: "Negative Stock Detected",
      title_ar: "تم رصد مخزون سالب",
      title_fa: "موجودی منفی شناسایی شد",
      count: 1,
      amount: 35.5,
      details: "Roll #99 has negative remaining meters.",
    },
  ],
};

const renderPage = () =>
  renderWithProviders(
    <MemoryRouter>
      <FinancialReportsPage />
    </MemoryRouter>,
  );

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage("en");
  mockUser = {
    id: 1,
    full_name: "Owner User",
    role: "store_owner",
    branch_id: 1,
  };
  useBranches.mockReturnValue({
    data: [
      { id: 1, name: "Main Branch" },
      { id: 2, name: "Salmiya" },
    ],
    isLoading: false,
  });
  useFinancialStatements.mockReturnValue({
    data: sampleStatements,
    isLoading: false,
    isError: false,
    error: null,
    isRefetching: false,
    refresh: mockRefresh,
  });
  downloadQaydExcel.mockResolvedValue({
    filename: "qummash-qayd-xbrl-2026-01-01_2026-12-31.xlsx",
  });
});

describe("FinancialReportsPage", () => {
  it("renders KPIs, balanced equilibrium badge, and trial balance table", () => {
    renderPage();

    expect(screen.getByText("5,000.000")).toBeInTheDocument();
    expect(screen.getByText("3,000.000")).toBeInTheDocument();
    expect(screen.getByText("2,000.000")).toBeInTheDocument();
    expect(screen.getByText("16,000.000")).toBeInTheDocument();
    expect(screen.getByText("980.000")).toBeInTheDocument();

    const badge = screen.getByTestId("trial-balance-equilibrium");
    expect(badge.className).toContain("fin-equilibrium--ok");
    expect(badge.textContent).toContain("Trial Balance Balanced");

    expect(screen.getByText("1110")).toBeInTheDocument();
    expect(screen.getByText("Cash on Hand")).toBeInTheDocument();
    expect(screen.getByText("ifrs-full:CashAndCashEquivalents")).toBeInTheDocument();
    expect(screen.getByText("DR = CR")).toBeInTheDocument();
  });

  it("shows red imbalance badge when trial balance is not balanced", () => {
    useFinancialStatements.mockReturnValue({
      data: {
        ...sampleStatements,
        trial_balance: {
          ...sampleStatements.trial_balance,
          is_balanced: false,
          imbalance_fils: 2500,
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      isRefetching: false,
      refresh: mockRefresh,
    });

    renderPage();
    const badge = screen.getByTestId("trial-balance-equilibrium");
    expect(badge.className).toContain("fin-equilibrium--error");
    expect(badge.textContent).toContain("2.500");
  });

  it("navigates across Income Statement, Balance Sheet, and Audit tabs", () => {
    renderPage();

    fireEvent.click(screen.getByRole("tab", { name: /Income Statement/i }));
    const incomePanel = screen.getByRole("tabpanel");
    expect(within(incomePanel).getByText("5,400.000")).toBeInTheDocument();
    expect(within(incomePanel).getByText("40.0%")).toBeInTheDocument();
    expect(
      within(incomePanel).getByText("ifrs-full:RevenueFromSaleOfGoods"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Balance Sheet/i }));
    expect(screen.getByText("4,200.750")).toBeInTheDocument();
    expect(screen.getByText("Kuwait Tailoring Co.")).toBeInTheDocument();
    expect(screen.getByText(/Weighted Average/i)).toBeInTheDocument();
    expect(screen.getByText(/zero unit cost/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Audit & Reconciliation/i }));
    expect(screen.getByText("Trial Balance Equilibrium")).toBeInTheDocument();
    expect(screen.getByText("Items Missing Purchase Cost")).toBeInTheDocument();
    expect(screen.getByText("Negative Stock Detected")).toBeInTheDocument();
    expect(screen.getByText("qayd.moci.gov.kw")).toBeInTheDocument();
  });

  it("allows store_owner to filter by branch and fiscal period presets", () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "FY 2026" }));
    expect(useFinancialStatements).toHaveBeenLastCalledWith(
      expect.objectContaining({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: "all",
      }),
    );

    const branchSelect = screen.getByLabelText("Branch");
    fireEvent.change(branchSelect, { target: { value: "2" } });
    expect(useFinancialStatements).toHaveBeenLastCalledWith(
      expect.objectContaining({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: "2",
      }),
    );
  });

  it("locks branch_manager to their own branch_id", () => {
    mockUser = {
      id: 9,
      full_name: "Manager User",
      role: "branch_manager",
      branch_id: 2,
      branch_name: "Salmiya",
    };

    renderPage();

    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByTestId("locked-branch-scope")).toBeInTheDocument();
    expect(useFinancialStatements).toHaveBeenCalledWith(
      expect.objectContaining({ branchId: "2" }),
    );
  });

  it("exports Qayd / XBRL Excel workbook and notifies the user", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "FY 2026" }));
    fireEvent.click(
      screen.getByRole("button", { name: /Export Qayd \/ XBRL Excel/i }),
    );

    await waitFor(() =>
      expect(downloadQaydExcel).toHaveBeenCalledWith({
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        branchId: "all",
      }),
    );
    expect(toast.success).toHaveBeenCalled();
  });

  it("renders error state and retries when refresh is clicked", () => {
    useFinancialStatements.mockReturnValue({
      data: null,
      isLoading: false,
      isError: true,
      error: { message: "Server unavailable" },
      isRefetching: false,
      refresh: mockRefresh,
    });

    renderPage();

    expect(screen.getByText("Failed to load financial statements")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));
    expect(mockRefresh).toHaveBeenCalled();
  });

  it("renders localized Arabic audit titles and RTL direction in Arabic mode", async () => {
    await i18n.changeLanguage("ar");
    const { container } = renderPage();

    expect(container.querySelector(".fin-page").getAttribute("dir")).toBe("rtl");
    fireEvent.click(screen.getByRole("tab", { name: /فحص التدقيق/i }));
    expect(screen.getByText("توازن ميزان المراجعة")).toBeInTheDocument();
  });
});
