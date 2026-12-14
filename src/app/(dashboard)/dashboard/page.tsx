"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bookmark,
  ChevronRight,
  Eye,
  EyeOff,
  FileUp,
  HandCoins,
  PiggyBank,
  Plus,
  RefreshCw,
  Settings,
  Wallet as WalletIcon,
} from "lucide-react";
import {
  BalanceCard,
  Button,
  Card,
  EmptyState,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { MonthPicker } from "@/components/ui/month-picker";
import { useToast } from "@/components/ui/mobile-overlays";
import {
  CreateOrLinkSavingsWalletSheet,
  SavingsDepositSheet,
} from "@/components/savings/savings-sheets";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatIstDate, getIstMonthKey } from "@/lib/utils/dates";
import { formatPaiseToInr } from "@/lib/utils/money";
import {
  isCreditDirection,
  isDebitDirection,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_TYPE_LABELS,
} from "@/components/transactions/tx-helpers";
import type {
  CategoryRecord,
  ContactRecord,
  TransactionRecord,
  UserRecord,
  WalletWithBalance,
} from "@/types/domain";
import type { BudgetUtilization } from "@/domain/budgets/engine";
import type {
  MonthlySavingsProgress,
  SavingsOverview,
} from "@/domain/savings/engine";

interface DashboardResponse {
  user: UserRecord;
  month: string;
  balances: {
    available_balance_paise: number;
    cash_balance_paise: number;
    bank_balance_paise: number;
    reserved_savings_paise: number;
    spendable_outside_savings_paise: number;
    net_financial_position_paise: number;
  };
  debts: {
    total_receivable_paise: number;
    total_payable_paise: number;
  };
  monthly_summary: {
    income_paise: number;
    net_expense_paise: number;
    surplus_paise: number;
  };
  budget: BudgetUtilization | null;
  safe_to_spend: {
    daily_estimate_paise: number;
    days_remaining: number;
    basis: string;
  };
  savings: {
    total_savings_balance_paise: number;
    spendable_outside_savings_paise: number;
    exclude_savings_from_safe_to_spend: boolean;
    target: MonthlySavingsProgress;
    savings_wallet_count: number;
    active_goals_count: number;
  };
  wishlist: {
    planned_count: number;
    ready_count: number;
    total_estimated_planned_paise: number;
  };
  wallets: WalletWithBalance[];
  categories: CategoryRecord[];
  contacts: ContactRecord[];
  recent_transactions: TransactionRecord[];
  last_transaction: TransactionRecord | null;
}

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [month, setMonth] = useState(() => getIstMonthKey(new Date()));
  const [hideBalances, setHideBalances] = useState(false);
  const [depositSheetOpen, setDepositSheetOpen] = useState(false);
  const [walletSetupOpen, setWalletSetupOpen] = useState(false);
  const [togglingSafeToSpend, setTogglingSafeToSpend] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["dashboard", month],
    queryFn: () => apiFetch<DashboardResponse>(`/api/dashboard?month=${month}`),
  });

  const savingsGoalsQuery = useQuery({
    queryKey: ["savings", month],
    queryFn: () => apiFetch<SavingsOverview>(`/api/savings?month=${month}`),
    enabled: depositSheetOpen,
  });

  async function handleToggleSafeToSpend() {
    if (!data || togglingSafeToSpend) return;
    setTogglingSafeToSpend(true);
    try {
      const nextVal = !data.savings.exclude_savings_from_safe_to_spend;
      await apiFetch("/api/savings/target", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          exclude_savings_from_safe_to_spend: nextVal,
        }),
      });
      await queryClient.invalidateQueries();
      showToast(
        nextVal
          ? "Savings excluded from daily safe-to-spend"
          : "Savings included in daily safe-to-spend",
        "success"
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not update preference",
        "error"
      );
    } finally {
      setTogglingSafeToSpend(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-3 w-20 animate-pulse rounded bg-[#DDDDDD]" />
            <div className="h-7 w-32 animate-pulse rounded bg-[#DDDDDD]" />
          </div>
          <div className="h-11 w-40 animate-pulse rounded-full bg-white" />
        </div>
        <SkeletonCard className="h-[252px] rounded-[28px]" />
        <div className="grid grid-cols-4 gap-2 lg:hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex flex-col items-center gap-1.5 py-1">
              <div className="h-14 w-14 animate-pulse rounded-full bg-white" />
              <div className="h-3 w-12 animate-pulse rounded bg-[#DDDDDD]" />
            </div>
          ))}
        </div>
        <div className="space-y-2.5 lg:hidden">
          <div className="h-[62px] animate-pulse rounded-[20px] bg-white" />
          <div className="grid grid-cols-2 gap-2.5">
            <div className="h-11 animate-pulse rounded-full bg-white" />
            <div className="h-11 animate-pulse rounded-full bg-white" />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard className="h-[168px]" />
          <SkeletonCard className="h-[168px]" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={<WalletIcon className="h-6 w-6" />}
        title="Could not load dashboard"
        description={
          error instanceof Error
            ? error.message
            : "Please check your connection and try again."
        }
        action={
          <Button onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
            <span>Retry</span>
          </Button>
        }
      />
    );
  }

  const categoryMap = new Map(data.categories.map((c) => [c.category_id, c.name]));
  const contactMap = new Map(data.contacts.map((c) => [c.contact_id, c.name]));
  const hasReconciliationWarning = data.wallets.some(
    (w) => w.reconciliation_warning
  );

  const quickActions = [
    {
      href: "/transactions/new?type=income",
      label: "Income",
      icon: ArrowDownLeft,
      iconColor: "text-[#3E7E26]",
    },
    {
      href: "/transactions/new?type=expense",
      label: "Expense",
      icon: ArrowUpRight,
      iconColor: "text-[#171717]",
    },
    {
      href: "/transactions/new?type=lend",
      label: "Lend",
      icon: HandCoins,
      iconColor: "text-[#171717]",
    },
    {
      href: "/transactions/new?type=borrow",
      label: "Borrow",
      icon: HandCoins,
      iconColor: "text-[#445C9B]",
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Personalized greeting & period selector */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#737373]">Welcome back</p>
          <h1 className="truncate text-2xl font-semibold tracking-tight text-[#171717]">
            {data.user.display_name}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <MonthPicker
            ariaLabel="Select month"
            value={month}
            onChange={setMonth}
          />
          <Link
            href="/settings"
            aria-label="Settings"
            className="hidden h-11 w-11 items-center justify-center rounded-full border border-[#DDDDDD] bg-white text-[#171717] hover:bg-[#F7F7F7] lg:flex"
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {hasReconciliationWarning && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-[#DF9B52]/40 bg-[#DF9B52]/10 px-4 py-3 text-xs text-[#9C5B16]">
          <span>
            A bank wallet has a negative recorded balance. Import missing entries or reconcile.
          </span>
          <Link href="/wallets" className="font-semibold underline">
            Review wallets
          </Link>
        </div>
      )}

      {/* 2 & 3. Primary Balance Card + Cash/Bank Breakdown + Desktop Quick Actions */}
      <div className="grid gap-4 lg:grid-cols-12">
        <BalanceCard className="lg:col-span-7">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white/70">
              Available balance
            </span>
            <button
              type="button"
              onClick={() => setHideBalances((prev) => !prev)}
              aria-label={hideBalances ? "Show balances" : "Hide balances"}
              className="flex h-11 w-11 -mr-2 items-center justify-center rounded-full bg-white/10 text-white transition-colors active:scale-95 hover:bg-white/20"
            >
              {hideBalances ? (
                <Eye className="h-[18px] w-[18px]" />
              ) : (
                <EyeOff className="h-[18px] w-[18px]" />
              )}
            </button>
          </div>

          <p className="mt-1 text-[32px] min-[375px]:text-[36px] sm:text-[40px] font-semibold leading-tight tracking-tight tabular-nums break-words">
            {formatPaiseToInr(data.balances.available_balance_paise, {
              mask: hideBalances,
            })}
          </p>

          {/* Cash & Bank breakdown */}
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
            <div className="min-w-0">
              <span className="block text-xs text-white/65">Cash in hand</span>
              <span className="mt-0.5 block truncate text-base sm:text-lg font-medium tabular-nums">
                {formatPaiseToInr(data.balances.cash_balance_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-white/65">Bank &amp; digital</span>
              <span className="mt-0.5 block truncate text-base sm:text-lg font-medium tabular-nums">
                {formatPaiseToInr(data.balances.bank_balance_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl bg-white/10 px-3.5 py-2.5 text-xs sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/75">Outside reserved savings</span>
              <span className="font-semibold tabular-nums">
                {formatPaiseToInr(data.balances.spendable_outside_savings_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/75">Net position (incl. debts)</span>
              <span className="font-semibold tabular-nums">
                {formatPaiseToInr(data.balances.net_financial_position_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
          </div>

          {data.last_transaction && (
            <p className="mt-3 truncate text-[11px] text-white/60">
              Last:{" "}
              {data.last_transaction.merchant ||
                TRANSACTION_TYPE_LABELS[data.last_transaction.type]}{" "}
              •{" "}
              {formatPaiseToInr(data.last_transaction.amount_paise, {
                mask: hideBalances,
              })}
            </p>
          )}
        </BalanceCard>

        {/* Desktop Quick Actions Card */}
        <Card className="hidden flex-col justify-between gap-4 lg:col-span-5 lg:flex">
          <div>
            <h2 className="text-sm font-semibold text-[#171717]">Quick actions</h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Link
                href="/transactions/new?type=expense"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#202123] px-4 text-xs font-medium text-white hover:bg-[#101010]"
              >
                <ArrowUpRight className="h-4 w-4" />
                <span>Add expense</span>
              </Link>
              <Link
                href="/transactions/new?type=income"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
              >
                <ArrowDownLeft className="h-4 w-4 text-[#3E7E26]" />
                <span>Add income</span>
              </Link>
              <Link
                href="/transactions/new?type=lend"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
              >
                <HandCoins className="h-4 w-4" />
                <span>Lend money</span>
              </Link>
              <Link
                href="/transactions/new?type=borrow"
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
              >
                <HandCoins className="h-4 w-4" />
                <span>Borrow money</span>
              </Link>
            </div>
          </div>

          <div className="border-t border-[#DDDDDD] pt-4">
            <h3 className="text-xs font-medium text-[#737373]">Tools</h3>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Link
                href="/import"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#EDEDED] px-3.5 text-xs font-medium text-[#171717] hover:bg-[#E2E2E2]"
              >
                <FileUp className="h-3.5 w-3.5" />
                <span>Import GPay PDF</span>
              </Link>
              <Link
                href="/transactions/new?type=transfer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#EDEDED] px-3.5 text-xs font-medium text-[#171717] hover:bg-[#E2E2E2]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Transfer</span>
              </Link>
              <Link
                href="/wallets"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#EDEDED] px-3.5 text-xs font-medium text-[#171717] hover:bg-[#E2E2E2]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reconcile</span>
              </Link>
            </div>
          </div>
        </Card>
      </div>

      {/* 4. Mobile Circular White Icon Quick Actions */}
      <section aria-label="Quick actions" className="lg:hidden">
        <div className="grid grid-cols-4 gap-2">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                href={action.href}
                className="flex flex-col items-center gap-1.5 py-1 active:scale-95 transition-transform duration-150"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[#DDDDDD] bg-white shadow-[0_2px_6px_rgba(0,0,0,0.04)]">
                  <Icon className={`h-5 w-5 ${action.iconColor}`} />
                </span>
                <span className="text-xs font-medium text-[#171717]">
                  {action.label}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 5. Mobile Google Pay PDF Import Shortcut & Secondary Tools */}
      <section className="space-y-2.5 lg:hidden">
        <Link
          href="/import"
          className="flex min-h-[56px] items-center justify-between gap-3 rounded-[20px] border border-[#DDDDDD] bg-white px-4 py-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#202123] text-white">
              <FileUp className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold text-[#171717]">
                Import Google Pay PDF
              </span>
              <span className="block truncate text-xs text-[#737373]">
                Local browser extraction • Zero uploads
              </span>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#737373]" />
        </Link>

        <div className="grid grid-cols-2 gap-2.5">
          <Link
            href="/transactions/new?type=transfer"
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] active:scale-[0.98]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Transfer</span>
          </Link>
          <Link
            href="/wallets"
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reconcile</span>
          </Link>
        </div>
      </section>

      {/* 6 & 7. Receivables/Payables + Monthly Overview */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Debts</h2>
            <Link
              href="/people"
              className="inline-flex min-h-[36px] items-center text-xs font-medium text-[#737373] hover:text-[#171717]"
            >
              Open People
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#F7F7F7] p-3.5">
              <span className="flex items-center gap-1 text-xs text-[#737373]">
                <ArrowDownLeft className="h-3.5 w-3.5 text-[#3E7E26]" />
                To receive
              </span>
              <span className="mt-1 block text-lg font-semibold text-[#3E7E26] tabular-nums">
                {formatPaiseToInr(data.debts.total_receivable_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
            <div className="rounded-2xl bg-[#F7F7F7] p-3.5">
              <span className="flex items-center gap-1 text-xs text-[#737373]">
                <ArrowUpRight className="h-3.5 w-3.5 text-[#962F2F]" />
                To repay
              </span>
              <span className="mt-1 block text-lg font-semibold text-[#962F2F] tabular-nums">
                {formatPaiseToInr(data.debts.total_payable_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-[#737373]">
            Receivables are kept separate from spendable cash &amp; bank money.
          </p>
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#171717]">Monthly overview</h2>
            <Link
              href="/budgets"
              className="inline-flex min-h-[36px] items-center text-xs font-medium text-[#737373] hover:text-[#171717]"
            >
              Manage budget
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="min-w-0">
              <span className="block text-xs text-[#737373]">Income</span>
              <span className="mt-1 block truncate text-sm sm:text-base font-semibold text-[#3E7E26] tabular-nums">
                {formatPaiseToInr(data.monthly_summary.income_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-[#737373]">Expenses</span>
              <span className="mt-1 block truncate text-sm sm:text-base font-semibold text-[#171717] tabular-nums">
                {formatPaiseToInr(data.monthly_summary.net_expense_paise, {
                  mask: hideBalances,
                })}
              </span>
            </div>
            <div className="min-w-0">
              <span className="block text-xs text-[#737373]">Remaining</span>
              <span className="mt-1 block truncate text-sm sm:text-base font-semibold tabular-nums">
                {data.budget
                  ? formatPaiseToInr(data.budget.remaining_paise, {
                      mask: hideBalances,
                    })
                  : "No limit"}
              </span>
            </div>
          </div>

          {data.budget && (
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-[#737373]">
                <span>Budget progress</span>
                <span className="tabular-nums">{data.budget.percent_used}% used</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EDEDED]">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${Math.min(100, data.budget.percent_used)}%`,
                    backgroundColor:
                      data.budget.status === "exceeded"
                        ? "#B84545"
                        : data.budget.status === "warning"
                        ? "#DF9B52"
                        : "#202123",
                  }}
                />
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-[#737373] tabular-nums">
              Safe-to-spend estimate:{" "}
              <strong className="text-[#171717]">
                {formatPaiseToInr(data.safe_to_spend.daily_estimate_paise, {
                  mask: hideBalances,
                })}
                /day
              </strong>{" "}
              ({data.safe_to_spend.days_remaining}d left
              {data.savings.exclude_savings_from_safe_to_spend
                ? ", excl. savings"
                : ", estimate only"}
              ).
            </p>
            <button
              type="button"
              disabled={togglingSafeToSpend}
              onClick={handleToggleSafeToSpend}
              className="text-[11px] font-medium text-[#171717] underline underline-offset-2 hover:text-[#737373] disabled:opacity-50"
            >
              {data.savings.exclude_savings_from_safe_to_spend
                ? "Include savings"
                : "Exclude savings"}
            </button>
          </div>
        </Card>
      </div>

      {/* Savings Summary Card */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#202123] text-[#67F542]">
              <PiggyBank className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[#171717]">Savings tracker</h2>
              <p className="text-xs text-[#737373]">
                {data.savings.savings_wallet_count > 0
                  ? `${data.savings.savings_wallet_count} savings ${
                      data.savings.savings_wallet_count === 1 ? "wallet" : "wallets"
                    } • ${data.savings.active_goals_count} active ${
                      data.savings.active_goals_count === 1 ? "goal" : "goals"
                    }`
                  : "Set aside savings separately from everyday spendable money."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (data.savings.savings_wallet_count === 0) {
                  setWalletSetupOpen(true);
                } else {
                  setDepositSheetOpen(true);
                }
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>
                {data.savings.savings_wallet_count === 0
                  ? "Setup savings"
                  : "Add savings"}
              </span>
            </Button>
            <Link
              href="/savings"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[#DDDDDD] bg-white px-3.5 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
            >
              <span>View savings</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-[#F7F7F7] p-3">
            <span className="block text-[11px] text-[#737373]">Total savings</span>
            <span className="mt-1 block text-base font-semibold text-[#171717] tabular-nums">
              {formatPaiseToInr(data.savings.total_savings_balance_paise, {
                mask: hideBalances,
              })}
            </span>
          </div>
          <div className="rounded-2xl bg-[#F7F7F7] p-3">
            <span className="block text-[11px] text-[#737373]">Saved this month</span>
            <span
              className={`mt-1 block text-base font-semibold tabular-nums ${
                data.savings.target.net_saved_paise >= 0
                  ? "text-[#3E7E26]"
                  : "text-[#962F2F]"
              }`}
            >
              {formatPaiseToInr(data.savings.target.net_saved_paise, {
                mask: hideBalances,
                showSign: true,
              })}
            </span>
          </div>
          <div className="col-span-2 rounded-2xl bg-[#F7F7F7] p-3 sm:col-span-1">
            <span className="block text-[11px] text-[#737373]">Monthly target</span>
            <span className="mt-1 block text-base font-semibold text-[#171717] tabular-nums">
              {data.savings.target.target_paise > 0
                ? formatPaiseToInr(data.savings.target.target_paise, {
                    mask: hideBalances,
                  })
                : "Not set"}
            </span>
          </div>
        </div>

        {data.savings.target.target_paise > 0 && (
          <div>
            <div className="flex items-center justify-between text-xs text-[#737373] tabular-nums">
              <span>
                {data.savings.target.achieved
                  ? "Monthly target achieved"
                  : `Remaining: ${formatPaiseToInr(data.savings.target.remaining_paise, {
                      mask: hideBalances,
                    })}`}
              </span>
              <span>{data.savings.target.percent_completed}%</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EDEDED]">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  data.savings.target.achieved ? "bg-[#67B54B]" : "bg-[#202123]"
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(0, data.savings.target.percent_completed)
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        <Link
          href="/wishlist"
          className="flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border border-[#EDEDED] bg-[#FAFAFA] px-3.5 py-2.5 transition-colors hover:bg-[#F3F3F3]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#171717] border border-[#DDDDDD]">
              <Bookmark className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#171717]">
                Planned wishlist
              </p>
              <p className="truncate text-[11px] text-[#737373] tabular-nums">
                {data.wishlist.planned_count > 0
                  ? `${data.wishlist.planned_count} planned (${
                      data.wishlist.ready_count
                    } ready) • ${formatPaiseToInr(
                      data.wishlist.total_estimated_planned_paise,
                      { mask: hideBalances }
                    )}`
                  : "Track future purchases & goal readiness"}
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#171717]">
            <span>Wishlist</span>
            <ChevronRight className="h-3.5 w-3.5 text-[#737373]" />
          </span>
        </Link>
      </Card>

      {/* 8. Recent Transactions */}
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#171717]">
            Recent transactions
          </h2>
          <Link
            href="/transactions"
            className="inline-flex min-h-[36px] items-center text-xs font-medium text-[#737373] hover:text-[#171717]"
          >
            View all
          </Link>
        </div>

        {data.recent_transactions.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Plus className="h-5 w-5" />}
              title="No transactions recorded yet"
              description="Tap Expense or Income above, or import a Google Pay PDF statement."
              action={
                <Link
                  href="/transactions/new"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-sm font-medium text-white"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add transaction</span>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mt-2 divide-y divide-[#EDEDED]">
            {data.recent_transactions.map((tx) => {
              const title =
                tx.merchant ||
                contactMap.get(tx.contact_id) ||
                TRANSACTION_TYPE_LABELS[tx.type];
              const categoryName =
                categoryMap.get(tx.category_id) || TRANSACTION_TYPE_LABELS[tx.type];
              const credit = isCreditDirection(tx);
              const debit = isDebitDirection(tx);

              return (
                <Link
                  key={tx.transaction_id}
                  href={`/transactions/${tx.transaction_id}`}
                  className="flex min-h-[56px] items-center justify-between gap-3 py-3 transition-colors active:bg-[#F7F7F7] hover:bg-[#FAFAFA]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-[#171717]">
                        {title}
                      </span>
                      <StatusPill
                        tone={tx.source === "pdf_import" ? "accent" : "neutral"}
                      >
                        {tx.source === "pdf_import" ? "Imported" : "Manual"}
                      </StatusPill>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#737373]">
                      {categoryName} •{" "}
                      {PAYMENT_METHOD_LABELS[tx.payment_method] ?? tx.payment_method} •{" "}
                      {formatIstDate(tx.occurred_at)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-sm font-semibold tabular-nums ${
                      credit
                        ? "text-[#3E7E26]"
                        : debit
                        ? "text-[#171717]"
                        : "text-[#737373]"
                    }`}
                  >
                    {credit ? "+" : debit ? "-" : ""}
                    {formatPaiseToInr(tx.amount_paise, { mask: hideBalances })}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </Card>

      {depositSheetOpen && (
        <SavingsDepositSheet
          open={depositSheetOpen}
          onClose={() => setDepositSheetOpen(false)}
          fundingWallets={data.wallets.filter((w) => w.type !== "savings")}
          savingsWallets={(savingsGoalsQuery.data?.savings_wallets ??
            data.wallets
              .filter((w) => w.type === "savings")
              .map((w) => ({
                ...w,
                allocated_paise: 0,
                unallocated_paise: w.current_balance_paise,
              })))}
          goals={savingsGoalsQuery.data?.goals ?? []}
        />
      )}

      {walletSetupOpen && (
        <CreateOrLinkSavingsWalletSheet
          open={walletSetupOpen}
          onClose={() => setWalletSetupOpen(false)}
          nonSavingsWallets={data.wallets.filter((w) => w.type !== "savings")}
        />
      )}
    </div>
  );
}
