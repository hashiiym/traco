import { getDaysRemainingInIstMonth, getIstMonthRangeUtc } from "@/lib/utils/dates";
import type { BudgetRecord, CategoryRecord, TransactionRecord } from "@/types/domain";
import { isDisplayableTransaction } from "@/domain/finance/engine";

export interface BudgetUtilization {
  budget_id: string;
  category_id: string;
  category_name: string;
  month: string;
  limit_paise: number;
  spent_paise: number;
  remaining_paise: number;
  percent_used: number;
  status: "ok" | "warning" | "exceeded";
}

/**
 * Computes qualifying net expenses per category in an IST month.
 * Borrowing, lending, repayments, transfers, and adjustments never consume expense budgets.
 */
export function computeCategoryNetExpensesForMonth(
  transactions: TransactionRecord[],
  monthKey: string
): Map<string, number> {
  const { startUtc, endUtc } = getIstMonthRangeUtc(monthKey);
  const startMs = Date.parse(startUtc);
  const endMs = Date.parse(endUtc);
  const map = new Map<string, number>();

  for (const tx of transactions) {
    if (!isDisplayableTransaction(tx)) continue;
    const ms = Date.parse(tx.occurred_at);
    if (ms < startMs || ms > endMs) continue;

    if (tx.type === "expense") {
      const cat = tx.category_id || "uncategorized";
      map.set(cat, (map.get(cat) ?? 0) + tx.amount_paise);
    } else if (tx.type === "refund") {
      const cat = tx.category_id || "uncategorized";
      map.set(cat, (map.get(cat) ?? 0) - tx.amount_paise);
    }
  }

  for (const [cat, val] of map.entries()) {
    if (val < 0) map.set(cat, 0);
  }
  return map;
}

export function computeBudgetUtilizations(
  budgets: BudgetRecord[],
  categories: CategoryRecord[],
  transactions: TransactionRecord[],
  monthKey: string
): {
  overall: BudgetUtilization | null;
  categories: BudgetUtilization[];
  total_net_expense_paise: number;
} {
  const categoryMap = new Map(categories.map((c) => [c.category_id, c.name]));
  const expensesByCategory = computeCategoryNetExpensesForMonth(transactions, monthKey);
  let totalNetExpense = 0;
  for (const val of expensesByCategory.values()) {
    totalNetExpense += val;
  }

  const monthBudgets = budgets.filter((b) => b.month === monthKey);
  let overall: BudgetUtilization | null = null;
  const categoryItems: BudgetUtilization[] = [];

  for (const b of monthBudgets) {
    const isOverall = b.category_id === "overall";
    const spent = isOverall
      ? totalNetExpense
      : expensesByCategory.get(b.category_id) ?? 0;
    const remaining = b.limit_paise - spent;
    const pct =
      b.limit_paise > 0 ? Math.round((spent * 100) / b.limit_paise) : spent > 0 ? 100 : 0;
    const status: BudgetUtilization["status"] =
      spent > b.limit_paise ? "exceeded" : pct >= 80 ? "warning" : "ok";

    const item: BudgetUtilization = {
      budget_id: b.budget_id,
      category_id: b.category_id,
      category_name: isOverall
        ? "Overall monthly budget"
        : categoryMap.get(b.category_id) ?? "Category",
      month: monthKey,
      limit_paise: b.limit_paise,
      spent_paise: spent,
      remaining_paise: remaining,
      percent_used: pct,
      status,
    };

    if (isOverall) {
      overall = item;
    } else {
      categoryItems.push(item);
    }
  }

  return {
    overall,
    categories: categoryItems,
    total_net_expense_paise: totalNetExpense,
  };
}

/**
 * Estimates daily safe-to-spend amount in integer paise.
 * Clearly labeled in UI as an estimate based on remaining budget or available balance and days left in month.
 */
export function computeSafeToSpendEstimatePaise(params: {
  availableBalancePaise: number;
  overallBudgetRemainingPaise: number | null;
  referenceDate?: Date;
}): {
  daily_estimate_paise: number;
  days_remaining: number;
  basis: "budget_and_balance" | "available_balance";
} {
  const daysRemaining = getDaysRemainingInIstMonth(params.referenceDate);
  const available = Math.max(0, params.availableBalancePaise);

  if (params.overallBudgetRemainingPaise !== null) {
    const budgetRemaining = Math.max(0, params.overallBudgetRemainingPaise);
    const pool = Math.min(available, budgetRemaining);
    return {
      daily_estimate_paise: Math.floor(pool / daysRemaining),
      days_remaining: daysRemaining,
      basis: "budget_and_balance",
    };
  }

  return {
    daily_estimate_paise: Math.floor(available / daysRemaining),
    days_remaining: daysRemaining,
    basis: "available_balance",
  };
}
