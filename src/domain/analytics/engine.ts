import { computePeriodSummary, isDisplayableTransaction } from "@/domain/finance/engine";
import { getIstDateKey, getIstMonthKey, getIstMonthRangeUtc } from "@/lib/utils/dates";
import type {
  CategoryRecord,
  TransactionRecord,
  TransactionType,
  WalletWithBalance,
} from "@/types/domain";

export interface CategoryBreakdownItem {
  category_id: string;
  name: string;
  colour: string;
  amount_paise: number;
  percentage: number;
}

export interface DailySpendItem {
  date: string;
  label: string;
  expense_paise: number;
  income_paise: number;
}

export interface MonthlyTrendItem {
  month: string;
  income_paise: number;
  expense_paise: number;
  surplus_paise: number;
}

export interface AnalyticsReport {
  period_start: string;
  period_end: string;
  summary: ReturnType<typeof computePeriodSummary>;
  average_daily_expense_paise: number;
  highest_spending_category: CategoryBreakdownItem | null;
  category_breakdown: CategoryBreakdownItem[];
  daily_spending: DailySpendItem[];
  monthly_trend: MonthlyTrendItem[];
  wallet_distribution: Array<{
    label: string;
    type: string;
    balance_paise: number;
  }>;
  cash_vs_bank: {
    cash_paise: number;
    bank_and_digital_paise: number;
  };
}

export function computeAnalyticsReport(params: {
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  wallets: WalletWithBalance[];
  startUtc: string;
  endUtc: string;
  filters?: { walletId?: string; categoryId?: string; type?: TransactionType };
}): AnalyticsReport {
  const { transactions, categories, wallets, startUtc, endUtc, filters } = params;
  const summary = computePeriodSummary(transactions, startUtc, endUtc, filters);

  const startMs = Date.parse(startUtc);
  const endMs = Date.parse(endUtc);
  const dayCount = Math.max(1, Math.ceil((endMs - startMs + 1) / (24 * 60 * 60 * 1000)));
  const averageDailyExpense = Math.round(summary.net_expense_paise / dayCount);

  const catMap = new Map(categories.map((c) => [c.category_id, c]));
  const catTotals = new Map<string, number>();
  const dailyMap = new Map<string, { expense: number; income: number }>();

  for (const tx of transactions) {
    if (!isDisplayableTransaction(tx)) continue;
    const ms = Date.parse(tx.occurred_at);
    if (ms < startMs || ms > endMs) continue;

    if (
      filters?.walletId &&
      tx.source_wallet_id !== filters.walletId &&
      tx.destination_wallet_id !== filters.walletId
    ) {
      continue;
    }
    if (filters?.categoryId && tx.category_id !== filters.categoryId) continue;
    if (filters?.type && tx.type !== filters.type) continue;

    const dayKey = getIstDateKey(tx.occurred_at);
    const dayBucket = dailyMap.get(dayKey) ?? { expense: 0, income: 0 };

    if (tx.type === "expense") {
      const catId = tx.category_id || "uncategorized";
      catTotals.set(catId, (catTotals.get(catId) ?? 0) + tx.amount_paise);
      dayBucket.expense += tx.amount_paise;
    } else if (tx.type === "refund") {
      const catId = tx.category_id || "uncategorized";
      catTotals.set(catId, (catTotals.get(catId) ?? 0) - tx.amount_paise);
      dayBucket.expense = Math.max(0, dayBucket.expense - tx.amount_paise);
    } else if (tx.type === "income") {
      dayBucket.income += tx.amount_paise;
    }

    dailyMap.set(dayKey, dayBucket);
  }

  const palette = ["#202123", "#8197CF", "#67B54B", "#DF9B52", "#525252", "#737373", "#A3A3A3"];
  const rawCats: Array<{ category_id: string; name: string; colour: string; amount: number }> = [];
  let positiveTotal = 0;

  for (const [catId, val] of catTotals.entries()) {
    if (val <= 0) continue;
    const cat = catMap.get(catId);
    positiveTotal += val;
    rawCats.push({
      category_id: catId,
      name: cat?.name ?? "Uncategorized",
      colour: cat?.colour ?? palette[rawCats.length % palette.length],
      amount: val,
    });
  }

  rawCats.sort((a, b) => b.amount - a.amount);
  const categoryBreakdown: CategoryBreakdownItem[] = rawCats.map((item) => ({
    category_id: item.category_id,
    name: item.name,
    colour: item.colour,
    amount_paise: item.amount,
    percentage: positiveTotal > 0 ? Math.round((item.amount * 100) / positiveTotal) : 0,
  }));

  const dailySpending: DailySpendItem[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({
      date,
      label: date.slice(5),
      expense_paise: vals.expense,
      income_paise: vals.income,
    }));

  // 6-month trend ending in endUtc's IST month
  const endMonth = getIstMonthKey(endUtc);
  const [endY, endM] = endMonth.split("-").map((n) => Number.parseInt(n, 10));
  const monthlyTrend: MonthlyTrendItem[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(endY, endM - 1 - offset, 15));
    const mKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const range = getIstMonthRangeUtc(mKey);
    const mSum = computePeriodSummary(transactions, range.startUtc, range.endUtc, {
      walletId: filters?.walletId,
      categoryId: filters?.categoryId,
    });
    monthlyTrend.push({
      month: mKey,
      income_paise: mSum.income_paise,
      expense_paise: mSum.net_expense_paise,
      surplus_paise: mSum.surplus_paise,
    });
  }

  let cashPaise = 0;
  let bankPaise = 0;
  const walletDistribution = wallets.map((w) => {
    if (w.type === "cash") cashPaise += w.current_balance_paise;
    else bankPaise += w.current_balance_paise;
    return {
      label: w.name,
      type: w.type,
      balance_paise: w.current_balance_paise,
    };
  });

  return {
    period_start: startUtc,
    period_end: endUtc,
    summary,
    average_daily_expense_paise: averageDailyExpense,
    highest_spending_category: categoryBreakdown[0] ?? null,
    category_breakdown: categoryBreakdown,
    daily_spending: dailySpending,
    monthly_trend: monthlyTrend,
    wallet_distribution: walletDistribution,
    cash_vs_bank: {
      cash_paise: cashPaise,
      bank_and_digital_paise: bankPaise,
    },
  };
}
