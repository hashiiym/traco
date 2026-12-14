"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  Cpu,
  Laptop,
  PiggyBank,
  Plane,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
  ManageGoalSheet,
  SavingsDepositSheet,
  SavingsGoalSheet,
  SavingsTargetSheet,
  SavingsWithdrawSheet,
} from "@/components/savings/savings-sheets";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatIstDateTime, formatIstMonthLabel, getIstMonthKey } from "@/lib/utils/dates";
import { formatPaiseToInr } from "@/lib/utils/money";
import type { SavingsGoalSummary, SavingsOverview } from "@/domain/savings/engine";

function GoalIcon({ name }: { name: string }) {
  switch (name) {
    case "ShieldCheck":
      return <ShieldCheck className="h-[18px] w-[18px]" />;
    case "Laptop":
      return <Laptop className="h-[18px] w-[18px]" />;
    case "Cpu":
      return <Cpu className="h-[18px] w-[18px]" />;
    case "Plane":
      return <Plane className="h-[18px] w-[18px]" />;
    case "PiggyBank":
      return <PiggyBank className="h-[18px] w-[18px]" />;
    default:
      return <Target className="h-[18px] w-[18px]" />;
  }
}

export default function SavingsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [month, setMonth] = useState(() => getIstMonthKey(new Date()));

  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [targetOpen, setTargetOpen] = useState(false);
  const [newGoalOpen, setNewGoalOpen] = useState(false);
  const [walletSetupOpen, setWalletSetupOpen] = useState(false);
  const [managingGoal, setManagingGoal] = useState<SavingsGoalSummary | null>(null);
  const [togglingSafeToSpend, setTogglingSafeToSpend] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["savings", month],
    queryFn: () => apiFetch<SavingsOverview>(`/api/savings?month=${month}`),
  });

  async function handleToggleSafeToSpend() {
    if (!data || togglingSafeToSpend) return;
    setTogglingSafeToSpend(true);
    try {
      const nextValue = !data.exclude_savings_from_safe_to_spend;
      await apiFetch("/api/savings/target", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          exclude_savings_from_safe_to_spend: nextValue,
        }),
      });
      await queryClient.invalidateQueries();
      showToast(
        nextValue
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
      <div className="space-y-4">
        <SkeletonCard className="h-14" />
        <SkeletonCard className="h-44" />
        <SkeletonCard className="h-40" />
        <SkeletonCard className="h-60" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={<PiggyBank className="h-5 w-5" />}
        title="Unable to load savings tracker"
        description={error instanceof Error ? error.message : "Please try again."}
      />
    );
  }

  const savingsWalletIds = new Set(data.savings_wallets.map((w) => w.wallet_id));
  const walletNameMap = new Map<string, string>([
    ...data.savings_wallets.map((w) => [w.wallet_id, w.name] as const),
    ...data.funding_wallets.map((w) => [w.wallet_id, w.name] as const),
  ]);

  const chartData = data.monthly_history.map((pt) => ({
    month: pt.month.slice(5) + "/" + pt.month.slice(2, 4),
    "Net saved": Math.round(pt.net_saved_paise / 100),
    Target: Math.round(pt.target_paise / 100),
  }));

  const prevNetDelta =
    data.target.net_saved_paise - data.previous_target.net_saved_paise;

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-[#171717]">
            Savings
          </h1>
          <p className="text-xs text-[#737373]">
            Ledger-backed savings, monthly targets, and explicit goals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/wishlist"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <Bookmark className="h-4 w-4" />
            <span>Wishlist</span>
          </Link>
          <MonthPicker
            ariaLabel="Savings month"
            value={month}
            onChange={setMonth}
          />
        </div>
      </header>

      {data.savings_wallets.length === 0 ? (
        <EmptyState
          icon={<PiggyBank className="h-6 w-6" />}
          title="No savings wallet configured yet"
          description="Create a dedicated savings wallet or designate an existing bank wallet to track monthly savings targets and goals without duplicating balances."
          action={
            <Button type="button" onClick={() => setWalletSetupOpen(true)}>
              <Plus className="h-4 w-4" />
              <span>Create or link savings wallet</span>
            </Button>
          }
        />
      ) : (
        <>
          {/* Primary Total Savings Balance Card */}
          <BalanceCard>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-white/65">
                  Reserved savings balance
                </p>
                <p className="mt-1.5 text-3xl font-semibold tracking-tight text-white tabular-nums sm:text-4xl">
                  {formatPaiseToInr(data.balances.total_savings_balance_paise)}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#67F542]/15 px-3 py-1 text-[11px] font-medium text-[#67F542]">
                <PiggyBank className="h-3.5 w-3.5" />
                <span>
                  {data.savings_wallets.length} savings{" "}
                  {data.savings_wallets.length === 1 ? "wallet" : "wallets"}
                </span>
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4 text-xs">
              <div>
                <span className="text-white/60">Available outside savings</span>
                <p className="mt-0.5 text-sm font-semibold text-white tabular-nums">
                  {formatPaiseToInr(data.balances.spendable_outside_savings_paise)}
                </p>
              </div>
              <div>
                <span className="text-white/60">Total wallet balance</span>
                <p className="mt-0.5 text-sm font-semibold text-white tabular-nums">
                  {formatPaiseToInr(data.balances.total_wallet_balance_paise)}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDepositOpen(true)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#67F542] px-4 text-xs font-semibold text-[#101010] transition-opacity hover:opacity-95 sm:flex-none"
              >
                <ArrowDownLeft className="h-4 w-4" />
                <span>Add savings</span>
              </button>
              <button
                type="button"
                onClick={() => setWithdrawOpen(true)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-medium text-white hover:bg-white/15 sm:flex-none"
              >
                <ArrowUpRight className="h-4 w-4" />
                <span>Withdraw</span>
              </button>
              <button
                type="button"
                onClick={() => setTargetOpen(true)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-white/10 px-4 text-xs font-medium text-white hover:bg-white/15"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Set target</span>
              </button>
            </div>
          </BalanceCard>

          {/* Monthly Savings Target Progress */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-[#171717]">
                    {formatIstMonthLabel(month)} target
                  </h2>
                  {data.target.achieved ? (
                    <StatusPill tone="income">
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                      Target achieved
                    </StatusPill>
                  ) : data.target.target_paise > 0 ? (
                    <StatusPill tone="neutral">
                      {data.target.percent_completed}% complete
                    </StatusPill>
                  ) : (
                    <StatusPill tone="neutral">No target set</StatusPill>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#737373]">
                  Net contributions (deposits − withdrawals − expenses from savings). Opening
                  balances excluded.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setTargetOpen(true)}
              >
                {data.target.target_paise > 0 ? "Edit target" : "Set monthly target"}
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <span className="text-[11px] text-[#737373]">Net saved</span>
                <p
                  className={`mt-0.5 text-lg font-semibold tabular-nums ${
                    data.target.net_saved_paise >= 0
                      ? "text-[#3E7E26]"
                      : "text-[#962F2F]"
                  }`}
                >
                  {formatPaiseToInr(data.target.net_saved_paise, { showSign: true })}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-[#737373]">
                  Monthly target
                  {data.target.is_default_fallback ? " (default)" : ""}
                </span>
                <p className="mt-0.5 text-lg font-semibold tabular-nums">
                  {data.target.target_paise > 0
                    ? formatPaiseToInr(data.target.target_paise)
                    : "Not set"}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-[#737373]">Remaining</span>
                <p className="mt-0.5 text-lg font-semibold tabular-nums">
                  {data.target.target_paise > 0
                    ? formatPaiseToInr(data.target.remaining_paise)
                    : "—"}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-[#737373]">
                  vs {data.previous_month}
                </span>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-[#737373]">
                  {formatPaiseToInr(prevNetDelta, { showSign: true })}
                </p>
              </div>
            </div>

            {data.target.target_paise > 0 && (
              <div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDEDED]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      data.target.achieved ? "bg-[#67B54B]" : "bg-[#202123]"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, data.target.percent_completed))}%`,
                    }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#737373] tabular-nums">
                  Deposits: {formatPaiseToInr(data.target.deposits_paise)} • Withdrawals:{" "}
                  {formatPaiseToInr(data.target.withdrawals_paise)}
                  {data.target.direct_expense_paise > 0
                    ? ` • Direct expenses: ${formatPaiseToInr(data.target.direct_expense_paise)}`
                    : ""}
                </p>
              </div>
            )}
          </Card>

          {/* Safe-to-Spend Preference */}
          <Card className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#171717]">
                Exclude savings from daily safe-to-spend
              </p>
              <p className="text-xs text-[#737373]">
                {data.exclude_savings_from_safe_to_spend
                  ? `Safe-to-spend uses ${formatPaiseToInr(
                      data.balances.spendable_outside_savings_paise
                    )} outside reserved savings.`
                  : "Safe-to-spend currently considers total active wallet balances."}
              </p>
            </div>
            <Button
              type="button"
              variant={data.exclude_savings_from_safe_to_spend ? "primary" : "secondary"}
              size="sm"
              disabled={togglingSafeToSpend}
              onClick={handleToggleSafeToSpend}
            >
              {data.exclude_savings_from_safe_to_spend ? "Excluded (On)" : "Included (Off)"}
            </Button>
          </Card>

          {/* Monthly Savings History Chart & Wallets */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Monthly savings history</h2>
                  <p className="text-xs text-[#737373]">6-month net savings vs target (₹)</p>
                </div>
              </div>
              <div className="mt-3 flex gap-4 text-xs text-[#737373]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#67B54B]" /> Net saved
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#202123]" /> Target
                </span>
              </div>
              <div className="mt-3 h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 8, right: 4, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#EDEDED"
                      vertical={false}
                    />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: "#737373" }} />
                    <YAxis width={44} tick={{ fontSize: 10, fill: "#737373" }} />
                    <Tooltip />
                    <Bar
                      dataKey="Net saved"
                      fill="#67B54B"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="Target"
                      fill="#202123"
                      radius={[6, 6, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Savings Wallets */}
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Savings wallets</h2>
                  <p className="text-xs text-[#737373]">
                    Allocated to goals vs free to assign
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setWalletSetupOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add / link</span>
                </Button>
              </div>

              <div className="space-y-2.5">
                {data.savings_wallets.map((w) => (
                  <Link
                    key={w.wallet_id}
                    href={`/wallets/${w.wallet_id}`}
                    className="block rounded-2xl border border-[#EDEDED] p-3.5 transition-colors hover:bg-[#FAFAFA]"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
                          <Wallet className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#171717]">
                            {w.name}
                          </p>
                          <p className="text-[11px] text-[#737373] tabular-nums">
                            Goal-allocated: {formatPaiseToInr(w.allocated_paise)} • Free:{" "}
                            {formatPaiseToInr(w.unallocated_paise)}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">
                        {formatPaiseToInr(w.current_balance_paise)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          </div>

          {/* Savings Goals */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#171717]">
                  Savings goals
                </h2>
                <p className="text-xs text-[#737373]">
                  Dedicated allocations prevent double-counting across goals.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setNewGoalOpen(true)}
              >
                <Plus className="h-4 w-4" />
                <span>New goal</span>
              </Button>
            </div>

            {data.goals.length === 0 ? (
              <EmptyState
                icon={<Target className="h-5 w-5" />}
                title="No savings goals yet"
                description="Create goals like Emergency fund, New laptop, or Travel fund and allocate money inside your savings wallets."
                action={
                  <Button type="button" onClick={() => setNewGoalOpen(true)}>
                    <Plus className="h-4 w-4" />
                    <span>Create your first goal</span>
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {data.goals.map((goal) => (
                  <Card key={goal.goal_id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
                          <GoalIcon name={goal.icon} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-semibold text-[#171717]">
                              {goal.name}
                            </p>
                            {goal.status !== "active" && (
                              <StatusPill tone="income">{goal.status}</StatusPill>
                            )}
                          </div>
                          <p className="truncate text-[11px] text-[#737373]">
                            {goal.wallet_name}
                            {goal.target_date ? ` • Target ${goal.target_date}` : ""}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setManagingGoal(goal)}
                      >
                        Manage
                      </Button>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between text-xs tabular-nums">
                        <span className="font-semibold text-[#171717]">
                          {formatPaiseToInr(goal.allocated_paise)}
                        </span>
                        <span className="text-[#737373]">
                          of {formatPaiseToInr(goal.target_amount_paise)} (
                          {goal.percent_completed}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EDEDED]">
                        <div
                          className={`h-full rounded-full ${
                            goal.percent_completed >= 100
                              ? "bg-[#67B54B]"
                              : "bg-[#202123]"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, goal.percent_completed))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#737373] tabular-nums">
                      <span>Remaining: {formatPaiseToInr(goal.remaining_paise)}</span>
                      {goal.estimated_monthly_contribution_paise !== null &&
                        goal.remaining_paise > 0 && (
                          <span>
                            Est.{" "}
                            {formatPaiseToInr(goal.estimated_monthly_contribution_paise)}
                            /mo needed
                          </span>
                        )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Recent Savings Activity */}
          <Card className="overflow-hidden p-0">
            <div className="flex items-center justify-between border-b border-[#EDEDED] px-4 py-3.5 sm:px-5">
              <div>
                <h2 className="text-sm font-semibold">Recent savings activity</h2>
                <p className="text-xs text-[#737373]">
                  Tap any entry to inspect ledger details or undo.
                </p>
              </div>
              <Link
                href="/transactions"
                className="text-xs font-medium text-[#737373] hover:text-[#171717]"
              >
                All activity
              </Link>
            </div>

            {data.recent_activity.length === 0 ? (
              <p className="px-5 py-6 text-center text-xs text-[#737373]">
                No savings deposits or withdrawals recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[#EDEDED]">
                {data.recent_activity.map((tx) => {
                  const isDeposit =
                    tx.type === "transfer" &&
                    savingsWalletIds.has(tx.destination_wallet_id) &&
                    !savingsWalletIds.has(tx.source_wallet_id);
                  const isWithdraw =
                    tx.type === "transfer" &&
                    savingsWalletIds.has(tx.source_wallet_id) &&
                    !savingsWalletIds.has(tx.destination_wallet_id);

                  const label = isDeposit
                    ? `Deposit • ${walletNameMap.get(tx.source_wallet_id) ?? ""} → ${
                        walletNameMap.get(tx.destination_wallet_id) ?? ""
                      }`
                    : isWithdraw
                    ? `Withdrawal • ${walletNameMap.get(tx.source_wallet_id) ?? ""} → ${
                        walletNameMap.get(tx.destination_wallet_id) ?? ""
                      }`
                    : tx.merchant || tx.note || "Savings wallet entry";

                  return (
                    <Link
                      key={tx.transaction_id}
                      href={`/transactions/${tx.transaction_id}`}
                      className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-3 hover:bg-[#FAFAFA] sm:px-5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
                          {isDeposit ? (
                            <ArrowDownLeft className="h-4 w-4 text-[#3E7E26]" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#171717]">
                            {label}
                          </p>
                          <p className="text-[11px] text-[#737373]">
                            {formatIstDateTime(tx.occurred_at)}
                            {tx.note ? ` • ${tx.note}` : ""}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-sm font-semibold tabular-nums ${
                          isDeposit ? "text-[#3E7E26]" : "text-[#171717]"
                        }`}
                      >
                        {isDeposit ? "+" : "-"}
                        {formatPaiseToInr(tx.amount_paise)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}

      {/* Sheets */}
      {depositOpen && (
        <SavingsDepositSheet
          open={depositOpen}
          onClose={() => setDepositOpen(false)}
          fundingWallets={data.funding_wallets}
          savingsWallets={data.savings_wallets}
          goals={data.goals}
        />
      )}

      {withdrawOpen && (
        <SavingsWithdrawSheet
          open={withdrawOpen}
          onClose={() => setWithdrawOpen(false)}
          fundingWallets={data.funding_wallets}
          savingsWallets={data.savings_wallets}
          goals={data.goals}
        />
      )}

      {targetOpen && (
        <SavingsTargetSheet
          open={targetOpen}
          onClose={() => setTargetOpen(false)}
          month={month}
          overview={data}
        />
      )}

      {newGoalOpen && (
        <SavingsGoalSheet
          open={newGoalOpen}
          onClose={() => setNewGoalOpen(false)}
          savingsWallets={data.savings_wallets}
        />
      )}

      <ManageGoalSheet
        key={managingGoal?.goal_id ?? "none"}
        goal={managingGoal}
        wallet={data.savings_wallets.find(
          (w) => w.wallet_id === managingGoal?.linked_wallet_id
        )}
        onClose={() => setManagingGoal(null)}
      />

      {walletSetupOpen && (
        <CreateOrLinkSavingsWalletSheet
          open={walletSetupOpen}
          onClose={() => setWalletSetupOpen(false)}
          nonSavingsWallets={data.funding_wallets}
        />
      )}
    </div>
  );
}
