import { NextRequest } from "next/server";
import {
  computeBudgetUtilizations,
  computeSafeToSpendEstimatePaise,
} from "@/domain/budgets/engine";
import { computeTotalDebtPosition } from "@/domain/debts/engine";
import { computeSavingsOverview } from "@/domain/savings/engine";
import { computeWishlistOverview } from "@/domain/wishlist/engine";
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

    const savingsOverview = computeSavingsOverview(snapshot, user.user_id, monthKey);
    const wishlistOverview = computeWishlistOverview(snapshot, user.user_id);
    const safeToSpendBalancePaise = savingsOverview.exclude_savings_from_safe_to_spend
      ? savingsOverview.balances.spendable_outside_savings_paise
      : availableBalancePaise;

    const safeToSpend = computeSafeToSpendEstimatePaise({
      availableBalancePaise: safeToSpendBalancePaise,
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
        reserved_savings_paise: savingsOverview.balances.total_savings_balance_paise,
        spendable_outside_savings_paise:
          savingsOverview.balances.spendable_outside_savings_paise,
        net_financial_position_paise: netFinancialPositionPaise,
      },
      debts,
      monthly_summary: monthlySummary,
      budget: budgetOverview.overall,
      safe_to_spend: safeToSpend,
      savings: {
        total_savings_balance_paise:
          savingsOverview.balances.total_savings_balance_paise,
        spendable_outside_savings_paise:
          savingsOverview.balances.spendable_outside_savings_paise,
        exclude_savings_from_safe_to_spend:
          savingsOverview.exclude_savings_from_safe_to_spend,
        target: savingsOverview.target,
        savings_wallet_count: savingsOverview.savings_wallets.length,
        active_goals_count: savingsOverview.goals.filter(
          (g) => g.status === "active"
        ).length,
      },
      wishlist: {
        planned_count: wishlistOverview.summary.planned_count,
        ready_count: wishlistOverview.summary.ready_count,
        total_estimated_planned_paise:
          wishlistOverview.summary.total_estimated_planned_paise,
      },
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
