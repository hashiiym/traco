import { computeWalletsWithBalances, isDisplayableTransaction } from "@/domain/finance/engine";
import {
  getIstMonthRangeUtc,
  getMonthsUntilTargetDate,
  getRecentIstMonthKeys,
  shiftMonthKey,
} from "@/lib/utils/dates";
import type {
  DatabaseSnapshot,
  SavingsGoalRecord,
  SavingsTargetRecord,
  TransactionRecord,
  WalletRecord,
  WalletWithBalance,
} from "@/types/domain";

export interface SavingsScopeBalances {
  total_wallet_balance_paise: number;
  total_savings_balance_paise: number;
  spendable_outside_savings_paise: number;
}

export interface MonthlySavingsProgress {
  month: string;
  target_paise: number;
  is_default_fallback: boolean;
  default_target_paise: number;
  deposits_paise: number;
  withdrawals_paise: number;
  direct_expense_paise: number;
  net_saved_paise: number;
  remaining_paise: number;
  percent_completed: number;
  achieved: boolean;
}

export interface SavingsWalletSummary extends WalletWithBalance {
  allocated_paise: number;
  unallocated_paise: number;
}

export interface SavingsGoalSummary extends SavingsGoalRecord {
  wallet_name: string;
  allocated_paise: number;
  remaining_paise: number;
  percent_completed: number;
  estimated_monthly_contribution_paise: number | null;
}

export interface SavingsHistoryPoint {
  month: string;
  deposits_paise: number;
  withdrawals_paise: number;
  net_saved_paise: number;
  target_paise: number;
  achieved: boolean;
}

export interface SavingsOverview {
  month: string;
  previous_month: string;
  balances: SavingsScopeBalances;
  exclude_savings_from_safe_to_spend: boolean;
  target: MonthlySavingsProgress;
  previous_target: MonthlySavingsProgress;
  monthly_history: SavingsHistoryPoint[];
  savings_wallets: SavingsWalletSummary[];
  funding_wallets: WalletWithBalance[];
  goals: SavingsGoalSummary[];
  recent_activity: TransactionRecord[];
}

export function isSavingsWallet(wallet: Pick<WalletRecord, "type">): boolean {
  return wallet.type === "savings";
}

export function computeSavingsScopeBalances(
  wallets: WalletWithBalance[]
): SavingsScopeBalances {
  let totalWalletBalance = 0;
  let totalSavingsBalance = 0;
  for (const w of wallets) {
    totalWalletBalance += w.current_balance_paise;
    if (isSavingsWallet(w)) {
      totalSavingsBalance += w.current_balance_paise;
    }
  }
  return {
    total_wallet_balance_paise: totalWalletBalance,
    total_savings_balance_paise: totalSavingsBalance,
    spendable_outside_savings_paise: totalWalletBalance - totalSavingsBalance,
  };
}

export function getExcludeSavingsFromSafeToSpend(
  snapshot: DatabaseSnapshot,
  userId: string
): boolean {
  const setting = snapshot.settings
    .filter(
      (s) =>
        s.user_id === userId &&
        s.setting_key === "exclude_savings_from_safe_to_spend"
    )
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];

  if (!setting) return true; // Safe default: keep reserved savings outside daily spend estimate
  return setting.setting_value === "true";
}

export function computeMonthlySavingsProgress(params: {
  transactions: TransactionRecord[];
  savingsWallets: Pick<WalletRecord, "wallet_id" | "type">[];
  targets: SavingsTargetRecord[];
  monthKey: string;
}): MonthlySavingsProgress {
  const { startUtc, endUtc } = getIstMonthRangeUtc(params.monthKey);
  const startMs = Date.parse(startUtc);
  const endMs = Date.parse(endUtc);
  const savingsIds = new Set(
    params.savingsWallets.filter(isSavingsWallet).map((w) => w.wallet_id)
  );

  let deposits = 0;
  let withdrawals = 0;
  let directExpense = 0;

  for (const tx of params.transactions) {
    if (!isDisplayableTransaction(tx)) continue;
    if (tx.type === "balance_adjustment") continue;

    const ms = Date.parse(tx.occurred_at);
    if (ms < startMs || ms > endMs) continue;

    if (tx.type === "transfer") {
      const fromSavings = savingsIds.has(tx.source_wallet_id);
      const toSavings = savingsIds.has(tx.destination_wallet_id);
      if (!fromSavings && toSavings) {
        deposits += tx.amount_paise;
      } else if (fromSavings && !toSavings) {
        withdrawals += tx.amount_paise;
      }
      // Savings -> Savings transfer stays net zero within the savings tracking scope
    } else if (tx.type === "expense" && savingsIds.has(tx.source_wallet_id)) {
      directExpense += tx.amount_paise;
    } else if (tx.type === "refund" && savingsIds.has(tx.destination_wallet_id)) {
      directExpense -= tx.amount_paise;
    }
  }

  if (directExpense < 0) directExpense = 0;

  const netSaved = deposits - withdrawals - directExpense;

  const monthTarget = params.targets.find((t) => t.month === params.monthKey);
  const defaultTarget = params.targets.find((t) => t.month === "default");
  const resolvedTargetPaise = monthTarget
    ? monthTarget.target_paise
    : defaultTarget?.target_paise ?? 0;

  const remaining = Math.max(0, resolvedTargetPaise - netSaved);
  const percentCompleted =
    resolvedTargetPaise > 0
      ? Math.max(0, Math.round((netSaved * 100) / resolvedTargetPaise))
      : 0;
  const achieved = resolvedTargetPaise > 0 && netSaved >= resolvedTargetPaise;

  return {
    month: params.monthKey,
    target_paise: resolvedTargetPaise,
    is_default_fallback: !monthTarget && Boolean(defaultTarget),
    default_target_paise: defaultTarget?.target_paise ?? 0,
    deposits_paise: deposits,
    withdrawals_paise: withdrawals,
    direct_expense_paise: directExpense,
    net_saved_paise: netSaved,
    remaining_paise: remaining,
    percent_completed: percentCompleted,
    achieved,
  };
}

export function computeSavingsOverview(
  snapshot: DatabaseSnapshot,
  userId: string,
  monthKey: string
): SavingsOverview {
  const wallets = computeWalletsWithBalances(snapshot, userId);
  const balances = computeSavingsScopeBalances(wallets);
  const savingsWalletsRaw = wallets.filter(isSavingsWallet);
  const fundingWallets = wallets.filter((w) => !isSavingsWallet(w));
  const savingsIds = new Set(savingsWalletsRaw.map((w) => w.wallet_id));

  const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
  const userTargets = snapshot.savingsTargets.filter((t) => t.user_id === userId);
  const userGoals = snapshot.savingsGoals.filter(
    (g) => g.user_id === userId && g.status !== "archived"
  );
  const userAllocations = snapshot.goalAllocations.filter(
    (a) => a.user_id === userId
  );

  const allocatedByGoal = new Map<string, number>();
  for (const alloc of userAllocations) {
    allocatedByGoal.set(
      alloc.goal_id,
      (allocatedByGoal.get(alloc.goal_id) ?? 0) + alloc.signed_amount_paise
    );
  }

  const walletMap = new Map(wallets.map((w) => [w.wallet_id, w]));
  const allocatedByWallet = new Map<string, number>();

  const goals: SavingsGoalSummary[] = userGoals.map((goal) => {
    const rawAllocated = Math.max(0, allocatedByGoal.get(goal.goal_id) ?? 0);
    allocatedByWallet.set(
      goal.linked_wallet_id,
      (allocatedByWallet.get(goal.linked_wallet_id) ?? 0) + rawAllocated
    );
    const remaining = Math.max(0, goal.target_amount_paise - rawAllocated);
    const percentCompleted =
      goal.target_amount_paise > 0
        ? Math.min(100, Math.round((rawAllocated * 100) / goal.target_amount_paise))
        : 0;
    const monthsLeft = getMonthsUntilTargetDate(monthKey, goal.target_date);
    const estimatedMonthly =
      monthsLeft && remaining > 0 ? Math.ceil(remaining / monthsLeft) : null;

    return {
      ...goal,
      wallet_name: walletMap.get(goal.linked_wallet_id)?.name ?? "Savings wallet",
      allocated_paise: rawAllocated,
      remaining_paise: remaining,
      percent_completed: percentCompleted,
      estimated_monthly_contribution_paise: estimatedMonthly,
    };
  });

  const savingsWallets: SavingsWalletSummary[] = savingsWalletsRaw.map((w) => {
    const allocated = allocatedByWallet.get(w.wallet_id) ?? 0;
    return {
      ...w,
      allocated_paise: allocated,
      unallocated_paise: Math.max(0, w.current_balance_paise - allocated),
    };
  });

  const target = computeMonthlySavingsProgress({
    transactions: userTxs,
    savingsWallets: savingsWalletsRaw,
    targets: userTargets,
    monthKey,
  });

  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const previousTarget = computeMonthlySavingsProgress({
    transactions: userTxs,
    savingsWallets: savingsWalletsRaw,
    targets: userTargets,
    monthKey: prevMonthKey,
  });

  const historyMonths = getRecentIstMonthKeys(monthKey, 6);
  const monthlyHistory: SavingsHistoryPoint[] = historyMonths.map((mk) => {
    const prog = computeMonthlySavingsProgress({
      transactions: userTxs,
      savingsWallets: savingsWalletsRaw,
      targets: userTargets,
      monthKey: mk,
    });
    return {
      month: mk,
      deposits_paise: prog.deposits_paise,
      withdrawals_paise: prog.withdrawals_paise,
      net_saved_paise: prog.net_saved_paise,
      target_paise: prog.target_paise,
      achieved: prog.achieved,
    };
  });

  const recentActivity = userTxs
    .filter(
      (tx) =>
        isDisplayableTransaction(tx) &&
        (savingsIds.has(tx.source_wallet_id) ||
          savingsIds.has(tx.destination_wallet_id))
    )
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .slice(0, 15);

  return {
    month: monthKey,
    previous_month: prevMonthKey,
    balances,
    exclude_savings_from_safe_to_spend: getExcludeSavingsFromSafeToSpend(
      snapshot,
      userId
    ),
    target,
    previous_target: previousTarget,
    monthly_history: monthlyHistory,
    savings_wallets: savingsWallets,
    funding_wallets: fundingWallets,
    goals,
    recent_activity: recentActivity,
  };
}
