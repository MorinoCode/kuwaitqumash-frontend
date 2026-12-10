import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import {
  Scale,
  FileSpreadsheet,
  RefreshCw,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Building2,
  Lock,
  Landmark,
  FileText,
  Layers,
  ShieldCheck,
  TrendingUp,
  Package,
  Users,
  DollarSign,
  Receipt,
  Info,
  ExternalLink,
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useBranches } from "../../hooks/useBranches";
import {
  useFinancialStatements,
  downloadQaydExcel,
} from "../../hooks/useFinancialReports";
import "./FinancialReportsPage.css";

const getKuwaitDateParts = () => {
  const shifted = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return {
    year,
    month,
    day,
    ymd: `${year}-${month}-${day}`,
  };
};

const fmtKwd = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0.000";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
};

const fmtMeters = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0.00";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const fmtPercent = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0.0%";
  return `${num.toFixed(1)}%`;
};

const getClassificationTone = (classification) => {
  const normalized = String(classification || "").toLowerCase();
  if (normalized.includes("asset")) return "asset";
  if (normalized.includes("liab")) return "liability";
  if (normalized.includes("equity") || normalized.includes("capital")) return "equity";
  if (normalized.includes("rev") || normalized.includes("income") || normalized.includes("sale")) {
    return "revenue";
  }
  if (normalized.includes("exp") || normalized.includes("cost") || normalized.includes("cogs")) {
    return "expense";
  }
  return "neutral";
};

const FinancialReportsPage = () => {
  const { theme } = useTheme();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();

  const isOwner = user?.role === "store_owner";
  const isRtl = i18n.language === "ar" || i18n.language === "fa";

  const { data: branches = [] } = useBranches(isOwner);

  const presets = useMemo(() => {
    const { year, month, ymd } = getKuwaitDateParts();
    return {
      fy2026: { start: "2026-01-01", end: "2026-12-31" },
      fy2027: { start: "2027-01-01", end: "2027-12-31" },
      this_month: { start: `${year}-${month}-01`, end: ymd },
      ytd: { start: `${year}-01-01`, end: ymd },
    };
  }, []);

  const [startDate, setStartDate] = useState(() => presets.ytd.start);
  const [endDate, setEndDate] = useState(() => presets.ytd.end);
  const [selectedBranchId, setSelectedBranchId] = useState("all");
  const [activeTab, setActiveTab] = useState("trial_balance");
  const [exporting, setExporting] = useState(false);

  const effectiveBranchId = useMemo(() => {
    if (!isOwner) {
      return user?.branch_id ? String(user.branch_id) : undefined;
    }
    return selectedBranchId || "all";
  }, [isOwner, selectedBranchId, user?.branch_id]);

  const isRangeValid = Boolean(startDate && endDate && startDate <= endDate);

  const {
    data: statements,
    isLoading,
    isError,
    error,
    isRefetching,
    refresh,
  } = useFinancialStatements({
    startDate,
    endDate,
    branchId: effectiveBranchId,
    enabled: isRangeValid,
  });

  const activePreset = useMemo(() => {
    for (const [key, range] of Object.entries(presets)) {
      if (startDate === range.start && endDate === range.end) {
        return key;
      }
    }
    return "custom";
  }, [presets, startDate, endDate]);

  const applyPreset = (key) => {
    const range = presets[key];
    if (!range) return;
    setStartDate(range.start);
    setEndDate(range.end);
  };

  const handleExportExcel = async () => {
    if (!isRangeValid) {
      toast.error(t("fin_invalid_range"));
      return;
    }
    setExporting(true);
    try {
      await downloadQaydExcel({
        startDate,
        endDate,
        branchId: effectiveBranchId,
      });
      toast.success(t("fin_export_success"));
    } catch (err) {
      toast.error(err?.response?.data?.message || t("fin_export_failed"));
    } finally {
      setExporting(false);
    }
  };

  const meta = statements?.meta || {};
  const trialBalance = statements?.trial_balance || {};
  const incomeStatement = statements?.income_statement || {};
  const balanceSheet = statements?.balance_sheet || {};
  const auditChecks = useMemo(
    () => (Array.isArray(statements?.audit_checks) ? statements.audit_checks : []),
    [statements?.audit_checks],
  );

  const tbRows = Array.isArray(trialBalance.rows) ? trialBalance.rows : [];
  const isBalanced = trialBalance.is_balanced !== false;
  const imbalanceKwd = Math.abs(Number(trialBalance.imbalance_fils || 0)) / 1000;

  const auditCounts = useMemo(() => {
    return auditChecks.reduce(
      (acc, check) => {
        if (check.severity === "error") acc.error += 1;
        else if (check.severity === "warning") acc.warning += 1;
        else acc.ok += 1;
        return acc;
      },
      { ok: 0, warning: 0, error: 0 },
    );
  }, [auditChecks]);

  const cashBank = balanceSheet.cash_and_bank || {};
  const ar = balanceSheet.accounts_receivable || {};
  const arAging = ar.aging || {};
  const topDebtors = Array.isArray(ar.top_debtors) ? ar.top_debtors : [];
  const inventory = balanceSheet.inventory || {};

  const cashRows = [
    { code: "1110", label: t("fin_bs_cash"), amount: cashBank.cash },
    { code: "1120", label: t("fin_bs_knet"), amount: cashBank.knet },
    { code: "1130", label: t("fin_bs_card"), amount: cashBank.card },
    { code: "1140", label: t("fin_bs_link"), amount: cashBank.link },
    { code: "1150", label: t("fin_bs_cheque"), amount: cashBank.cheque },
  ];

  const incomeWaterfallRows = [
    {
      id: "gross_sales",
      label: t("fin_is_gross_sales"),
      amount: incomeStatement.gross_sales,
      tag: "ifrs-full:RevenueFromSaleOfGoods",
      type: "normal",
    },
    {
      id: "sales_discounts",
      label: t("fin_is_less_discounts"),
      amount: -Math.abs(Number(incomeStatement.sales_discounts || 0)),
      tag: "ifrs-full:Revenue",
      type: "contra",
    },
    {
      id: "sales_returns",
      label: t("fin_is_less_returns"),
      amount: -Math.abs(Number(incomeStatement.sales_returns || 0)),
      tag: "ifrs-full:Revenue",
      type: "contra",
    },
    {
      id: "net_revenue",
      label: t("fin_is_net_revenue"),
      amount: incomeStatement.net_revenue,
      tag: "ifrs-full:Revenue",
      type: "subtotal",
    },
    {
      id: "cogs_gross",
      label: t("fin_is_cogs_gross"),
      amount: -Math.abs(Number(incomeStatement.cost_of_sales_gross || 0)),
      tag: "ifrs-full:CostOfSales",
      type: "contra",
    },
    {
      id: "cogs_returns",
      label: t("fin_is_cogs_returns"),
      amount: Math.abs(Number(incomeStatement.cost_of_sales_returns || 0)),
      tag: "ifrs-full:CostOfSales",
      type: "normal",
    },
    {
      id: "cogs_net",
      label: t("fin_is_cogs_net"),
      amount: -Math.abs(Number(incomeStatement.cost_of_sales_net || 0)),
      tag: "ifrs-full:CostOfSales",
      type: "subtotal",
    },
    {
      id: "gross_profit",
      label: t("fin_is_gross_profit"),
      amount: incomeStatement.gross_profit,
      tag: "ifrs-full:GrossProfit",
      type: "total",
    },
  ];

  const getAuditTitle = (check) => {
    if (i18n.language === "ar") return check.title_ar || check.title_en || check.id;
    if (i18n.language === "fa") return check.title_fa || check.title_en || check.id;
    return check.title_en || check.title_ar || check.id;
  };

  const renderAuditDetails = (details) => {
    if (!details) return null;
    if (typeof details === "string") {
      return <p className="fin-audit-card__details">{details}</p>;
    }
    if (Array.isArray(details) && details.length > 0) {
      return (
        <ul className="fin-audit-card__details-list">
          {details.slice(0, 6).map((item, idx) => (
            <li key={idx}>
              {typeof item === "string" ? item : JSON.stringify(item)}
            </li>
          ))}
        </ul>
      );
    }
    return null;
  };

  const lockedBranchLabel =
    meta.branch_name ||
    user?.branch_name ||
    (user?.branch_id ? `#${user.branch_id}` : "-");

  return (
    <div className={`fin-page fin-page--${theme}`} dir={isRtl ? "rtl" : "ltr"}>
      <header className="fin-header">
        <div className="fin-header__titles">
          <h1 className="fin-title">
            <Scale size={26} className="fin-title__icon" />
            <span>{t("fin_page_title")}</span>
          </h1>
          <p className="fin-subtitle">
            {meta.store_name ? `${meta.store_name} • ` : ""}
            {meta.branch_name ? `${meta.branch_name} • ` : ""}
            <span dir="ltr">
              {startDate} – {endDate}
            </span>{" "}
            • {t("fin_page_subtitle")}
          </p>
        </div>

        <div className="fin-header__actions">
          <button
            type="button"
            className="fin-btn fin-btn--secondary"
            onClick={() => refresh()}
            disabled={isLoading || isRefetching || !isRangeValid}
          >
            <RefreshCw
              size={16}
              className={isLoading || isRefetching ? "fin-spin" : ""}
            />
            <span>{t("refresh")}</span>
          </button>

          <button
            type="button"
            className="fin-btn fin-btn--excel"
            onClick={handleExportExcel}
            disabled={exporting || !isRangeValid}
          >
            {exporting ? (
              <Loader2 size={16} className="fin-spin" />
            ) : (
              <FileSpreadsheet size={16} />
            )}
            <span>
              {exporting ? t("fin_exporting") : t("fin_export_qayd_excel")}
            </span>
          </button>
        </div>
      </header>

      <section className="fin-controls" aria-label={t("fin_period_label")}>
        <div className="fin-control-group">
          <label className="fin-control-label">
            <Calendar size={14} /> {t("fin_period_label")}
          </label>
          <div className="fin-preset-row">
            <button
              type="button"
              className={`fin-pill ${activePreset === "fy2026" ? "fin-pill--active" : ""}`}
              onClick={() => applyPreset("fy2026")}
            >
              {t("fin_preset_fy2026")}
            </button>
            <button
              type="button"
              className={`fin-pill ${activePreset === "fy2027" ? "fin-pill--active" : ""}`}
              onClick={() => applyPreset("fy2027")}
            >
              {t("fin_preset_fy2027")}
            </button>
            <button
              type="button"
              className={`fin-pill ${activePreset === "this_month" ? "fin-pill--active" : ""}`}
              onClick={() => applyPreset("this_month")}
            >
              {t("fin_preset_this_month")}
            </button>
            <button
              type="button"
              className={`fin-pill ${activePreset === "ytd" ? "fin-pill--active" : ""}`}
              onClick={() => applyPreset("ytd")}
            >
              {t("fin_preset_ytd")}
            </button>
          </div>
        </div>

        <div className="fin-control-group">
          <label className="fin-control-label" htmlFor="fin-start-date">
            {t("fin_start_date")} / {t("fin_end_date")}
          </label>
          <div className="fin-date-row">
            <input
              id="fin-start-date"
              type="date"
              className="fin-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label={t("fin_start_date")}
            />
            <span className="fin-date-sep">–</span>
            <input
              id="fin-end-date"
              type="date"
              className="fin-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label={t("fin_end_date")}
            />
          </div>
        </div>

        <div className="fin-control-group">
          <label className="fin-control-label" htmlFor="fin-branch-select">
            {isOwner ? <Building2 size={14} /> : <Lock size={14} />}
            {isOwner ? t("branch") : t("fin_locked_branch")}
          </label>
          {isOwner ? (
            <select
              id="fin-branch-select"
              className="fin-input fin-select"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              aria-label={t("branch")}
            >
              <option value="all">{t("all_branches")}</option>
              {branches.map((branch) => (
                <option key={branch.id} value={String(branch.id)}>
                  {branch.name}
                </option>
              ))}
            </select>
          ) : (
            <div
              className="fin-locked-pill"
              data-testid="locked-branch-scope"
            >
              <Lock size={14} />
              <span>{lockedBranchLabel}</span>
            </div>
          )}
        </div>
      </section>

      {!isRangeValid && (
        <div className="fin-banner fin-banner--error" role="alert">
          <AlertTriangle size={18} />
          <span>{t("fin_invalid_range")}</span>
        </div>
      )}

      {isLoading ? (
        <div className="fin-loading" role="status">
          <Loader2 size={28} className="fin-spin" />
          <span>{t("loading")}</span>
        </div>
      ) : isError ? (
        <div className="fin-error-card" role="alert">
          <XCircle size={40} />
          <h3>{t("fin_load_failed")}</h3>
          <p>{error?.response?.data?.message || error?.message || ""}</p>
          <button
            type="button"
            className="fin-btn fin-btn--secondary"
            onClick={() => refresh()}
          >
            <RefreshCw size={16} />
            <span>{t("fin_retry")}</span>
          </button>
        </div>
      ) : statements ? (
        <>
          <div
            className={`fin-equilibrium ${
              isBalanced ? "fin-equilibrium--ok" : "fin-equilibrium--error"
            }`}
            data-testid="trial-balance-equilibrium"
          >
            <div className="fin-equilibrium__left">
              {isBalanced ? (
                <CheckCircle2 size={20} />
              ) : (
                <AlertTriangle size={20} />
              )}
              <div>
                <strong>
                  {isBalanced ? t("fin_tb_balanced") : t("fin_tb_imbalanced")}
                </strong>
                {!isBalanced && (
                  <span className="fin-equilibrium__diff" dir="ltr">
                    Δ {fmtKwd(imbalanceKwd)} {meta.currency || t("kwd")}
                  </span>
                )}
              </div>
            </div>
            <div className="fin-equilibrium__totals" dir="ltr">
              <span>
                DR: <strong>{fmtKwd(trialBalance.total_debit)}</strong>
              </span>
              <span className="fin-equilibrium__sep">|</span>
              <span>
                CR: <strong>{fmtKwd(trialBalance.total_credit)}</strong>
              </span>
              <span className="fin-equilibrium__curr">
                {meta.currency || t("kwd")}
              </span>
            </div>
          </div>

          <section className="fin-kpis">
            <article className="fin-kpi fin-kpi--brand">
              <div className="fin-kpi__top">
                <span className="fin-kpi__label">{t("fin_kpi_net_revenue")}</span>
                <DollarSign size={16} className="fin-kpi__icon" />
              </div>
              <strong className="fin-kpi__value" dir="ltr">
                {fmtKwd(incomeStatement.net_revenue)}{" "}
                <small>{t("kwd")}</small>
              </strong>
              <code className="fin-xbrl-pill" dir="ltr">
                ifrs-full:Revenue
              </code>
              <span className="fin-kpi__meta">
                {incomeStatement.invoices_count || 0} {t("invoices")} •{" "}
                <span dir="ltr">
                  {fmtMeters(incomeStatement.total_meters_sold)} {t("m")}
                </span>
              </span>
            </article>

            <article className="fin-kpi fin-kpi--amber">
              <div className="fin-kpi__top">
                <span className="fin-kpi__label">
                  {t("fin_kpi_cost_of_sales")}
                </span>
                <Receipt size={16} className="fin-kpi__icon" />
              </div>
              <strong className="fin-kpi__value" dir="ltr">
                {fmtKwd(incomeStatement.cost_of_sales_net)}{" "}
                <small>{t("kwd")}</small>
              </strong>
              <code className="fin-xbrl-pill" dir="ltr">
                ifrs-full:CostOfSales
              </code>
              <span className="fin-kpi__meta">
                {t("fin_is_refunds_count")}: {incomeStatement.refunds_count || 0}
              </span>
            </article>

            <article className="fin-kpi fin-kpi--green">
              <div className="fin-kpi__top">
                <span className="fin-kpi__label">
                  {t("fin_kpi_gross_profit")}
                </span>
                <TrendingUp size={16} className="fin-kpi__icon" />
              </div>
              <strong className="fin-kpi__value" dir="ltr">
                {fmtKwd(incomeStatement.gross_profit)}{" "}
                <small>{t("kwd")}</small>
              </strong>
              <code className="fin-xbrl-pill" dir="ltr">
                ifrs-full:GrossProfit
              </code>
              <span className="fin-kpi__meta">
                {t("fin_gross_margin")}:{" "}
                <strong dir="ltr">
                  {fmtPercent(incomeStatement.gross_margin_pct)}
                </strong>
              </span>
            </article>

            <article className="fin-kpi fin-kpi--blue">
              <div className="fin-kpi__top">
                <span className="fin-kpi__label">
                  {t("fin_kpi_closing_inventory")}
                </span>
                <Package size={16} className="fin-kpi__icon" />
              </div>
              <strong className="fin-kpi__value" dir="ltr">
                {fmtKwd(inventory.total_inventory_value)}{" "}
                <small>{t("kwd")}</small>
              </strong>
              <code className="fin-xbrl-pill" dir="ltr">
                ifrs-full:Inventories
              </code>
              <span className="fin-kpi__meta">
                {t("fin_on_hand")}:{" "}
                <span dir="ltr">
                  {fmtMeters(inventory.on_hand_meters)} {t("m")}
                </span>
              </span>
            </article>

            <article className="fin-kpi fin-kpi--purple">
              <div className="fin-kpi__top">
                <span className="fin-kpi__label">
                  {t("fin_kpi_accounts_receivable")}
                </span>
                <Users size={16} className="fin-kpi__icon" />
              </div>
              <strong className="fin-kpi__value" dir="ltr">
                {fmtKwd(ar.total)} <small>{t("kwd")}</small>
              </strong>
              <code className="fin-xbrl-pill" dir="ltr">
                ifrs-full:TradeAndOtherCurrentReceivables
              </code>
              <span className="fin-kpi__meta">
                {ar.open_invoices_count || 0} {t("fin_open_invoices")}
              </span>
            </article>
          </section>

          <nav
            className="fin-tabs"
            role="tablist"
            aria-label={t("fin_page_title")}
          >
            <button
              type="button"
              role="tab"
              id="tab-trial-balance"
              aria-selected={activeTab === "trial_balance"}
              aria-controls="panel-trial-balance"
              className={`fin-tab ${activeTab === "trial_balance" ? "fin-tab--active" : ""}`}
              onClick={() => setActiveTab("trial_balance")}
            >
              <Scale size={16} />
              <span>{t("fin_tab_trial_balance")}</span>
            </button>

            <button
              type="button"
              role="tab"
              id="tab-income-statement"
              aria-selected={activeTab === "income_statement"}
              aria-controls="panel-income-statement"
              className={`fin-tab ${activeTab === "income_statement" ? "fin-tab--active" : ""}`}
              onClick={() => setActiveTab("income_statement")}
            >
              <FileText size={16} />
              <span>{t("fin_tab_income_statement")}</span>
            </button>

            <button
              type="button"
              role="tab"
              id="tab-balance-sheet"
              aria-selected={activeTab === "balance_sheet"}
              aria-controls="panel-balance-sheet"
              className={`fin-tab ${activeTab === "balance_sheet" ? "fin-tab--active" : ""}`}
              onClick={() => setActiveTab("balance_sheet")}
            >
              <Landmark size={16} />
              <span>{t("fin_tab_balance_sheet")}</span>
            </button>

            <button
              type="button"
              role="tab"
              id="tab-audit"
              aria-selected={activeTab === "audit"}
              aria-controls="panel-audit"
              className={`fin-tab ${activeTab === "audit" ? "fin-tab--active" : ""}`}
              onClick={() => setActiveTab("audit")}
            >
              <ShieldCheck size={16} />
              <span>{t("fin_tab_audit")}</span>
              {(auditCounts.error > 0 || auditCounts.warning > 0) && (
                <span
                  className={`fin-tab__badge ${
                    auditCounts.error > 0
                      ? "fin-tab__badge--error"
                      : "fin-tab__badge--warn"
                  }`}
                >
                  {auditCounts.error + auditCounts.warning}
                </span>
              )}
            </button>
          </nav>

          {activeTab === "trial_balance" && (
            <section
              id="panel-trial-balance"
              role="tabpanel"
              aria-labelledby="tab-trial-balance"
              className="fin-card"
            >
              <div className="fin-card__head">
                <h2>
                  <Scale size={18} />
                  {t("fin_tab_trial_balance")}
                </h2>
                <span className="fin-card__meta" dir="ltr">
                  {startDate} → {endDate}
                </span>
              </div>
              <div className="fin-table-wrap">
                <table className="fin-table">
                  <thead>
                    <tr>
                      <th>{t("fin_col_code")}</th>
                      <th>{t("fin_col_account")}</th>
                      <th>{t("fin_col_classification")}</th>
                      <th className="fin-num-col">{t("fin_col_debit")}</th>
                      <th className="fin-num-col">{t("fin_col_credit")}</th>
                      <th>{t("fin_col_xbrl_tag")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tbRows.map((row) => {
                      const debitVal = Number(row.debit || 0);
                      const creditVal = Number(row.credit || 0);
                      const tone = getClassificationTone(row.classification);
                      const primaryName =
                        i18n.language === "ar"
                          ? row.name_ar || row.name_en
                          : row.name_en || row.name_ar;
                      const secondaryName =
                        i18n.language === "ar" ? row.name_en : row.name_ar;

                      return (
                        <tr key={row.code}>
                          <td>
                            <code className="fin-code-badge" dir="ltr">
                              {row.code}
                            </code>
                          </td>
                          <td>
                            <div className="fin-account-cell">
                              <strong>{primaryName}</strong>
                              {secondaryName && secondaryName !== primaryName && (
                                <small>{secondaryName}</small>
                              )}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`fin-class-badge fin-class-badge--${tone}`}
                            >
                              {i18n.language === "ar"
                                ? row.classification_ar || row.classification
                                : row.classification}
                            </span>
                          </td>
                          <td className="fin-num-col" dir="ltr">
                            {debitVal > 0 ? fmtKwd(debitVal) : "—"}
                          </td>
                          <td className="fin-num-col" dir="ltr">
                            {creditVal > 0 ? fmtKwd(creditVal) : "—"}
                          </td>
                          <td>
                            {row.xbrl_tag ? (
                              <code className="fin-xbrl-pill" dir="ltr">
                                {row.xbrl_tag}
                              </code>
                            ) : (
                              <span className="fin-muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {tbRows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="fin-empty">
                          {t("fin_no_tb_rows")}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="fin-totals-row">
                      <td colSpan={3}>
                        <strong>{t("fin_totals_row")}</strong>
                      </td>
                      <td className="fin-num-col" dir="ltr">
                        <strong>{fmtKwd(trialBalance.total_debit)}</strong>
                      </td>
                      <td className="fin-num-col" dir="ltr">
                        <strong>{fmtKwd(trialBalance.total_credit)}</strong>
                      </td>
                      <td>
                        <span
                          className={`fin-status-chip ${
                            isBalanced
                              ? "fin-status-chip--ok"
                              : "fin-status-chip--error"
                          }`}
                        >
                          {isBalanced ? "DR = CR" : `Δ ${fmtKwd(imbalanceKwd)}`}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {activeTab === "income_statement" && (
            <section
              id="panel-income-statement"
              role="tabpanel"
              aria-labelledby="tab-income-statement"
              className="fin-stack"
            >
              <div className="fin-card">
                <div className="fin-card__head">
                  <h2>
                    <FileText size={18} />
                    {t("fin_tab_income_statement")}
                  </h2>
                  <span className="fin-margin-pill" dir="ltr">
                    {t("fin_gross_margin")}:{" "}
                    <strong>{fmtPercent(incomeStatement.gross_margin_pct)}</strong>
                  </span>
                </div>
                <div className="fin-table-wrap">
                  <table className="fin-table fin-table--pnl">
                    <thead>
                      <tr>
                        <th>{t("fin_col_account")}</th>
                        <th>{t("fin_col_xbrl_tag")}</th>
                        <th className="fin-num-col">
                          {t("fin_col_amount_kwd")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {incomeWaterfallRows.map((line) => (
                        <tr
                          key={line.id}
                          className={`fin-pnl-row fin-pnl-row--${line.type}`}
                        >
                          <td>
                            <span>{line.label}</span>
                          </td>
                          <td>
                            <code className="fin-xbrl-pill" dir="ltr">
                              {line.tag}
                            </code>
                          </td>
                          <td
                            className={`fin-num-col ${
                              line.type === "contra" ? "fin-neg" : ""
                            }`}
                            dir="ltr"
                          >
                            <strong>{fmtKwd(line.amount)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="fin-mini-stats">
                <div className="fin-mini-stat">
                  <span>{t("invoices")}</span>
                  <strong dir="ltr">{incomeStatement.invoices_count || 0}</strong>
                </div>
                <div className="fin-mini-stat">
                  <span>{t("fin_is_refunds_count")}</span>
                  <strong dir="ltr">{incomeStatement.refunds_count || 0}</strong>
                </div>
                <div className="fin-mini-stat">
                  <span>{t("fin_is_meters_sold")}</span>
                  <strong dir="ltr">
                    {fmtMeters(incomeStatement.total_meters_sold)} {t("m")}
                  </strong>
                </div>
                <div className="fin-mini-stat">
                  <span>{t("fin_is_meters_returned")}</span>
                  <strong dir="ltr">
                    {fmtMeters(incomeStatement.total_meters_returned)} {t("m")}
                  </strong>
                </div>
              </div>
            </section>
          )}

          {activeTab === "balance_sheet" && (
            <section
              id="panel-balance-sheet"
              role="tabpanel"
              aria-labelledby="tab-balance-sheet"
              className="fin-stack"
            >
              <div className="fin-asof-bar">
                <span>
                  {t("fin_bs_as_of")}:{" "}
                  <strong dir="ltr">
                    {balanceSheet.as_of_date || meta.as_of_date || endDate}
                  </strong>
                </span>
                {meta.is_historical_as_of && (
                  <span className="fin-asof-note">
                    <Info size={14} /> {t("fin_bs_historical_note")}
                  </span>
                )}
              </div>

              <div className="fin-grid-2">
                <div className="fin-card">
                  <div className="fin-card__head">
                    <h2>
                      <Landmark size={18} />
                      {t("fin_bs_cash_bank")}
                    </h2>
                    <code className="fin-xbrl-pill" dir="ltr">
                      ifrs-full:CashAndCashEquivalents
                    </code>
                  </div>
                  <div className="fin-table-wrap">
                    <table className="fin-table">
                      <thead>
                        <tr>
                          <th>{t("fin_col_code")}</th>
                          <th>{t("fin_col_account")}</th>
                          <th className="fin-num-col">
                            {t("fin_col_amount_kwd")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {cashRows.map((c) => (
                          <tr key={c.code}>
                            <td>
                              <code className="fin-code-badge" dir="ltr">
                                {c.code}
                              </code>
                            </td>
                            <td>{c.label}</td>
                            <td className="fin-num-col" dir="ltr">
                              {fmtKwd(c.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="fin-totals-row">
                          <td colSpan={2}>
                            <strong>{t("fin_bs_total_cash")}</strong>
                          </td>
                          <td className="fin-num-col" dir="ltr">
                            <strong>{fmtKwd(cashBank.total)}</strong>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                <div className="fin-card">
                  <div className="fin-card__head">
                    <h2>
                      <Layers size={18} />
                      {t("fin_bs_inventory_title")}
                    </h2>
                    <code className="fin-xbrl-pill" dir="ltr">
                      ifrs-full:Inventories
                    </code>
                  </div>

                  {Number(inventory.zero_cost_items_count || 0) > 0 && (
                    <div
                      className="fin-inline-alert fin-inline-alert--warn"
                      role="alert"
                    >
                      <AlertTriangle size={18} />
                      <span>
                        <strong>{inventory.zero_cost_items_count}</strong>{" "}
                        {t("fin_bs_zero_cost_alert")}
                      </span>
                    </div>
                  )}

                  <div className="fin-inv-rows">
                    <div className="fin-inv-row">
                      <div>
                        <strong>{t("fin_on_hand")}</strong>
                        <small dir="ltr">
                          {fmtMeters(inventory.on_hand_meters)} {t("m")}
                        </small>
                      </div>
                      <strong dir="ltr">
                        {fmtKwd(inventory.on_hand_value)} {t("kwd")}
                      </strong>
                    </div>

                    <div className="fin-inv-row">
                      <div>
                        <strong>{t("fin_in_transit")}</strong>
                        <small dir="ltr">
                          {fmtMeters(inventory.in_transit_meters)} {t("m")}
                        </small>
                      </div>
                      <strong dir="ltr">
                        {fmtKwd(inventory.in_transit_value)} {t("kwd")}
                      </strong>
                    </div>

                    <div className="fin-inv-row">
                      <div>
                        <strong>{t("fin_reserved")}</strong>
                      </div>
                      <strong dir="ltr">
                        {fmtKwd(inventory.reserved_value)} {t("kwd")}
                      </strong>
                    </div>

                    <div className="fin-inv-row fin-inv-row--total">
                      <div>
                        <strong>{t("fin_bs_total_inventory")}</strong>
                        {inventory.valuation_method && (
                          <small>
                            {t("fin_bs_valuation_method")}:{" "}
                            {inventory.valuation_method}
                          </small>
                        )}
                      </div>
                      <strong dir="ltr">
                        {fmtKwd(inventory.total_inventory_value)} {t("kwd")}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="fin-card">
                <div className="fin-card__head">
                  <h2>
                    <Users size={18} />
                    {t("fin_bs_ar_aging")}
                  </h2>
                  <span className="fin-card__meta" dir="ltr">
                    {ar.open_invoices_count || 0} {t("fin_open_invoices")} •{" "}
                    <strong>
                      {fmtKwd(ar.total)} {t("kwd")}
                    </strong>
                  </span>
                </div>

                <div className="fin-aging-grid">
                  <div className="fin-aging-bucket fin-aging-bucket--current">
                    <span>{t("fin_aging_0_30")}</span>
                    <strong dir="ltr">
                      {fmtKwd(arAging.current_0_30)} <small>{t("kwd")}</small>
                    </strong>
                  </div>
                  <div className="fin-aging-bucket fin-aging-bucket--mid">
                    <span>{t("fin_aging_31_60")}</span>
                    <strong dir="ltr">
                      {fmtKwd(arAging.days_31_60)} <small>{t("kwd")}</small>
                    </strong>
                  </div>
                  <div className="fin-aging-bucket fin-aging-bucket--warn">
                    <span>{t("fin_aging_61_90")}</span>
                    <strong dir="ltr">
                      {fmtKwd(arAging.days_61_90)} <small>{t("kwd")}</small>
                    </strong>
                  </div>
                  <div className="fin-aging-bucket fin-aging-bucket--overdue">
                    <span>{t("fin_aging_over_90")}</span>
                    <strong dir="ltr">
                      {fmtKwd(arAging.over_90)} <small>{t("kwd")}</small>
                    </strong>
                  </div>
                </div>

                <div className="fin-subhead">
                  <h3>{t("fin_bs_top_debtors")}</h3>
                </div>
                <div className="fin-table-wrap">
                  <table className="fin-table">
                    <thead>
                      <tr>
                        <th>{t("customer")}</th>
                        <th>{t("phone")}</th>
                        <th>{t("invoices")}</th>
                        <th className="fin-num-col">{t("fin_balance_due")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topDebtors.map((debtor, idx) => (
                        <tr
                          key={
                            debtor.customer_id ??
                            debtor.id ??
                            `${debtor.customer_name || debtor.name}-${idx}`
                          }
                        >
                          <td>
                            <strong>
                              {debtor.customer_name || debtor.name || "-"}
                            </strong>
                          </td>
                          <td dir="ltr">{debtor.phone || "—"}</td>
                          <td>
                            {debtor.open_invoices_count ??
                              debtor.invoices_count ??
                              debtor.invoice_count ??
                              "—"}
                          </td>
                          <td className="fin-num-col" dir="ltr">
                            <strong>
                              {fmtKwd(
                                debtor.balance ??
                                  debtor.balance_due ??
                                  debtor.total_due ??
                                  debtor.amount ??
                                  0,
                              )}
                            </strong>
                          </td>
                        </tr>
                      ))}
                      {topDebtors.length === 0 && (
                        <tr>
                          <td colSpan={4} className="fin-empty">
                            {t("fin_bs_no_debtors")}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="fin-card">
                <div className="fin-card__head">
                  <h2>
                    <Scale size={18} />
                    {t("fin_bs_operational_summary")}
                  </h2>
                </div>
                <div className="fin-mini-stats fin-mini-stats--padded">
                  <div className="fin-mini-stat">
                    <span>{t("fin_bs_customer_overpayments")}</span>
                    <strong dir="ltr">
                      {fmtKwd(
                        typeof balanceSheet.customer_overpayments === "object"
                          ? balanceSheet.customer_overpayments?.total
                          : balanceSheet.customer_overpayments,
                      )}{" "}
                      {t("kwd")}
                    </strong>
                  </div>
                  <div className="fin-mini-stat">
                    <span>{t("fin_bs_inventory_clearing")}</span>
                    <strong dir="ltr">
                      {fmtKwd(balanceSheet.inventory_clearing)} {t("kwd")}
                    </strong>
                  </div>
                  <div className="fin-mini-stat fin-mini-stat--highlight">
                    <span>{t("fin_bs_total_operational_assets")}</span>
                    <strong dir="ltr">
                      {fmtKwd(balanceSheet.total_operational_assets)}{" "}
                      {t("kwd")}
                    </strong>
                  </div>
                </div>
              </div>
            </section>
          )}

          {activeTab === "audit" && (
            <section
              id="panel-audit"
              role="tabpanel"
              aria-labelledby="tab-audit"
              className="fin-stack"
            >
              <div className="fin-qayd-banner">
                <div className="fin-qayd-banner__icon">
                  <ShieldCheck size={24} />
                </div>
                <div className="fin-qayd-banner__body">
                  <h3>{t("fin_audit_qayd_banner_title")}</h3>
                  <p>{t("fin_audit_qayd_banner_desc")}</p>
                </div>
                <a
                  href="https://qayd.moci.gov.kw"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fin-qayd-banner__link"
                  dir="ltr"
                >
                  <span>qayd.moci.gov.kw</span>
                  <ExternalLink size={14} />
                </a>
              </div>

              <div className="fin-audit-summary">
                <div className="fin-audit-pill fin-audit-pill--ok">
                  <CheckCircle2 size={16} />
                  <span>
                    {t("fin_audit_status_ok")}: <strong>{auditCounts.ok}</strong>
                  </span>
                </div>
                <div className="fin-audit-pill fin-audit-pill--warning">
                  <AlertTriangle size={16} />
                  <span>
                    {t("fin_audit_status_warning")}:{" "}
                    <strong>{auditCounts.warning}</strong>
                  </span>
                </div>
                <div className="fin-audit-pill fin-audit-pill--error">
                  <XCircle size={16} />
                  <span>
                    {t("fin_audit_status_error")}:{" "}
                    <strong>{auditCounts.error}</strong>
                  </span>
                </div>
              </div>

              {auditChecks.length === 0 ? (
                <div className="fin-card fin-empty">{t("fin_audit_empty")}</div>
              ) : (
                <div className="fin-audit-list">
                  {auditChecks.map((check) => {
                    const severity =
                      check.severity === "error" || check.severity === "warning"
                        ? check.severity
                        : "ok";
                    const statusLabel =
                      severity === "error"
                        ? t("fin_audit_status_error")
                        : severity === "warning"
                          ? t("fin_audit_status_warning")
                          : t("fin_audit_status_ok");

                    return (
                      <article
                        key={check.id}
                        className={`fin-audit-card fin-audit-card--${severity}`}
                      >
                        <div className="fin-audit-card__head">
                          <div className="fin-audit-card__title-wrap">
                            {severity === "error" ? (
                              <XCircle size={20} className="fin-audit-icon" />
                            ) : severity === "warning" ? (
                              <AlertTriangle
                                size={20}
                                className="fin-audit-icon"
                              />
                            ) : (
                              <CheckCircle2
                                size={20}
                                className="fin-audit-icon"
                              />
                            )}
                            <h3>{getAuditTitle(check)}</h3>
                          </div>
                          <span
                            className={`fin-status-chip fin-status-chip--${severity}`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        <div className="fin-audit-card__metrics">
                          {check.count !== undefined && check.count !== null && (
                            <span className="fin-metric-tag">
                              {t("fin_audit_count")}:{" "}
                              <strong dir="ltr">{check.count}</strong>
                            </span>
                          )}
                          {check.amount !== undefined &&
                            check.amount !== null &&
                            Math.abs(Number(check.amount)) > 0 && (
                              <span className="fin-metric-tag" dir="ltr">
                                {fmtKwd(check.amount)} {t("kwd")}
                              </span>
                            )}
                        </div>

                        {renderAuditDetails(check.details)}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      ) : null}
    </div>
  );
};

export default FinancialReportsPage;
