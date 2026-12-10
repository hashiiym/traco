import { NextRequest } from "next/server";
import {
  computeBudgetUtilizations,
  computeSafeToSpendEstimatePaise,
} from "@/domain/budgets/engine";
import { computeTotalDebtPosition } from "@/domain/debts/engine";
import {
  computePeriodSummary,
  computeWalletsWithBalances,
  isDisplayableTransaction,
} from "@/domain/finance/engine";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";
import { getIstMonthKey, getIstMonthRangeUtc } from "@/lib/utils/dates";

export async function GET(req: NextRequest) {
  try {
    const { user, service, hasCompletedOnboarding } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `dashboard:${user.user_id}`);

    const monthParam = req.nextUrl.searchParams.get("month");
    const monthKey =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : getIstMonthKey(new Date());

    const snapshot = await service.getSnapshot();
    const wallets = computeWalletsWithBalances(snapshot, user.user_id);

    let cashBalancePaise = 0;
    let bankBalancePaise = 0;
    for (const w of wallets) {
      if (w.type === "cash") cashBalancePaise += w.current_balance_paise;
      else bankBalancePaise += w.current_balance_paise;
    }
    const availableBalancePaise = cashBalancePaise + bankBalancePaise;

    const debts = computeTotalDebtPosition(snapshot, user.user_id);
    const netFinancialPositionPaise =
      availableBalancePaise +
      debts.total_receivable_paise -
      debts.total_payable_paise;

    const userTxs = snapshot.transactions.filter((t) => t.user_id === user.user_id);
    const { startUtc, endUtc } = getIstMonthRangeUtc(monthKey);
    const monthlySummary = computePeriodSummary(userTxs, startUtc, endUtc);

    const userBudgets = snapshot.budgets.filter((b) => b.user_id === user.user_id);
    const userCategories = snapshot.categories.filter((c) => c.user_id === user.user_id);
    const budgetOverview = computeBudgetUtilizations(
      userBudgets,
      userCategories,
      userTxs,
      monthKey
    );

    const safeToSpend = computeSafeToSpendEstimatePaise({
      availableBalancePaise,
      overallBudgetRemainingPaise: budgetOverview.overall?.remaining_paise ?? null,
    });

    const recentTransactions = userTxs
      .filter(isDisplayableTransaction)
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
      .slice(0, 8);

    const contacts = snapshot.contacts.filter((c) => c.user_id === user.user_id);

    return privateJson({
      user,
      has_completed_onboarding: hasCompletedOnboarding,
      month: monthKey,
      balances: {
        available_balance_paise: availableBalancePaise,
        cash_balance_paise: cashBalancePaise,
        bank_balance_paise: bankBalancePaise,
        net_financial_position_paise: netFinancialPositionPaise,
      },
      debts,
      monthly_summary: monthlySummary,
      budget: budgetOverview.overall,
      safe_to_spend: safeToSpend,
      wallets,
      categories: userCategories,
      contacts,
      recent_transactions: recentTransactions,
      last_transaction: recentTransactions[0] ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
