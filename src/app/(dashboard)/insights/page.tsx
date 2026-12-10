"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import {
  Card,
  EmptyState,
  Input,
  Select,
  SkeletonCard,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/utils/api-client";
import { formatPaiseToInr } from "@/lib/utils/money";
import type { AnalyticsReport } from "@/domain/analytics/engine";
import type { CategoryRecord, WalletWithBalance } from "@/types/domain";
import type { BudgetUtilization } from "@/domain/budgets/engine";

interface AnalyticsResponse {
  report: AnalyticsReport;
  budgets: {
    overall: BudgetUtilization | null;
    categories: BudgetUtilization[];
    total_net_expense_paise: number;
  };
  debts: {
    total_receivable_paise: number;
    total_payable_paise: number;
  };
  wallets: WalletWithBalance[];
  categories: CategoryRecord[];
}

export default function InsightsPage() {
  const [preset, setPreset] = useState("this_month");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [type, setType] = useState("");

  const sp = new URLSearchParams({ preset });
  if (preset === "custom" && startDate && endDate) {
    sp.set("startDate", startDate);
    sp.set("endDate", endDate);
  }
  if (walletId) sp.set("walletId", walletId);
  if (categoryId) sp.set("categoryId", categoryId);
  if (type) sp.set("type", type);

  const { data, isLoading } = useQuery({
    queryKey: ["analytics", preset, startDate, endDate, walletId, categoryId, type],
    queryFn: () => apiFetch<AnalyticsResponse>(`/api/analytics?${sp.toString()}`),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCard className="h-32" />
        <SkeletonCard className="h-72" />
      </div>
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={<BarChart3 className="h-6 w-6" />}
        title="Analytics unavailable"
        description="Record transactions to see spending trends and category breakdowns."
      />
    );
  }

  const { report, budgets, debts, wallets, categories } = data;

  const dailyData = report.daily_spending.map((d) => ({
    label: d.label,
    expense: Math.round(d.expense_paise / 100),
    income: Math.round(d.income_paise / 100),
  }));

  const monthlyData = report.monthly_trend.map((m) => ({
    month: m.month,
    Income: Math.round(m.income_paise / 100),
    Expenses: Math.round(m.expense_paise / 100),
  }));

  const cashVsBankData = [
    { name: "Cash", value: Math.max(0, Math.round(report.cash_vs_bank.cash_paise / 100)), fill: "#202123" },
    {
      name: "Bank & Digital",
      value: Math.max(0, Math.round(report.cash_vs_bank.bank_and_digital_paise / 100)),
      fill: "#8197CF",
    },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Insights</h1>
          <p className="text-xs text-[#737373]">
            Analytics derived strictly from your recorded ledger movements.
          </p>
        </div>
        <Link
          href="/budgets"
          className="inline-flex min-h-[44px] items-center rounded-full bg-[#202123] px-5 text-xs font-medium text-white"
        >
          Manage budgets
        </Link>
      </header>

      {/* Filters */}
      <Card className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["today", "Today"],
              ["this_week", "This week"],
              ["this_month", "This month"],
              ["last_month", "Last month"],
              ["last_3_months", "Last 3 months"],
              ["custom", "Custom"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setPreset(val)}
              className={`min-h-[38px] rounded-full px-4 text-xs font-medium transition-colors ${
                preset === val
                  ? "bg-[#202123] text-white"
                  : "border border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            <option value="">All wallets</option>
            {wallets.map((w) => (
              <option key={w.wallet_id} value={w.wallet_id}>
                {w.name}
              </option>
            ))}
          </Select>

          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.name}
              </option>
            ))}
          </Select>

          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="refund">Refund</option>
            <option value="lend">Lend</option>
            <option value="borrow">Borrow</option>
          </Select>
        </div>

        {preset === "custom" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              type="date"
              aria-label="Start date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              type="date"
              aria-label="End date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        )}
      </Card>

      {/* Metrics Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <span className="text-xs text-[#737373]">Ordinary income</span>
          <p className="mt-1 text-xl font-semibold text-[#3E7E26] tabular-nums">
            {formatPaiseToInr(report.summary.income_paise)}
          </p>
          <span className="mt-1 block text-[11px] text-[#737373] tabular-nums">
            Total inflow (incl. debts): {formatPaiseToInr(report.summary.total_inflow_paise)}
          </span>
        </Card>
        <Card>
          <span className="text-xs text-[#737373]">Net expenses</span>
          <p className="mt-1 text-xl font-semibold text-[#171717] tabular-nums">
            {formatPaiseToInr(report.summary.net_expense_paise)}
          </p>
          <span className="mt-1 block text-[11px] text-[#737373] tabular-nums">
            Total outflow (incl. debts): {formatPaiseToInr(report.summary.total_outflow_paise)}
          </span>
        </Card>
        <Card>
          <span className="text-xs text-[#737373]">Surplus / deficit</span>
          <p
            className={`mt-1 text-xl font-semibold tabular-nums ${
              report.summary.surplus_paise >= 0 ? "text-[#3E7E26]" : "text-[#962F2F]"
            }`}
          >
            {formatPaiseToInr(report.summary.surplus_paise, { showSign: true })}
          </p>
          <span className="mt-1 block text-[11px] text-[#737373] tabular-nums">
            Avg daily spend: {formatPaiseToInr(report.average_daily_expense_paise)}
          </span>
        </Card>
        <Card>
          <span className="text-xs text-[#737373]">Top spending category</span>
          <p className="mt-1 truncate text-xl font-semibold text-[#171717]">
            {report.highest_spending_category?.name ?? "None"}
          </p>
          <span className="mt-1 block text-[11px] text-[#737373] tabular-nums">
            {report.highest_spending_category
              ? `${formatPaiseToInr(report.highest_spending_category.amount_paise)} (${
                  report.highest_spending_category.percentage
                }%)`
              : "No expenses in range"}
          </span>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="text-sm font-semibold">Income vs expenses (6-month trend)</h2>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDEDED" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#737373" }} />
                <YAxis tick={{ fontSize: 11, fill: "#737373" }} />
                <Tooltip />
                <Bar dataKey="Income" fill="#67B54B" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Expenses" fill="#202123" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold">Daily spending (₹)</h2>
          <div className="mt-4 h-64 w-full">
            {dailyData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#737373]">
                No daily spending records in this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDEDED" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#737373" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#737373" }} />
                  <Tooltip />
                  <Bar dataKey="expense" name="Expense (₹)" fill="#202123" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold">Category distribution</h2>
          {report.category_breakdown.length === 0 ? (
            <p className="mt-6 text-xs text-[#737373]">No categorized expenses in this range.</p>
          ) : (
            <div className="mt-4 grid items-center gap-4 sm:grid-cols-2">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={report.category_breakdown}
                      dataKey="amount_paise"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {report.category_breakdown.map((entry) => (
                        <Cell key={entry.category_id} fill={entry.colour} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) =>
                        formatPaiseToInr(Number(val ?? 0))
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs">
                {report.category_breakdown.map((cat) => (
                  <div key={cat.category_id} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cat.colour }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums">
                      {formatPaiseToInr(cat.amount_paise)} ({cat.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <h2 className="text-sm font-semibold">Cash vs bank &amp; outstanding debts</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="h-44">
              {cashVsBankData.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[#737373]">
                  Zero wallet balances
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={cashVsBankData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={38}
                      outerRadius={64}
                    >
                      {cashVsBankData.map((d) => (
                        <Cell key={d.name} fill={d.fill} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="flex flex-col justify-center space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#737373]">Cash</span>
                <span className="font-semibold tabular-nums">
                  {formatPaiseToInr(report.cash_vs_bank.cash_paise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#737373]">Bank &amp; digital</span>
                <span className="font-semibold tabular-nums">
                  {formatPaiseToInr(report.cash_vs_bank.bank_and_digital_paise)}
                </span>
              </div>
              <div className="border-t border-[#EDEDED] pt-2 flex justify-between">
                <span className="text-[#737373]">Receivable</span>
                <span className="font-semibold text-[#3E7E26] tabular-nums">
                  {formatPaiseToInr(debts.total_receivable_paise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#737373]">Payable</span>
                <span className="font-semibold text-[#962F2F] tabular-nums">
                  {formatPaiseToInr(debts.total_payable_paise)}
                </span>
              </div>
              {budgets.overall && (
                <div className="flex justify-between border-t border-[#EDEDED] pt-2">
                  <span className="text-[#737373]">Budget utilized</span>
                  <span className="font-semibold tabular-nums">
                    {budgets.overall.percent_used}%
                  </span>
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
