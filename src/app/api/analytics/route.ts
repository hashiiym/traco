import { NextRequest } from "next/server";
import { computeAnalyticsReport } from "@/domain/analytics/engine";
import { computeBudgetUtilizations } from "@/domain/budgets/engine";
import { computeTotalDebtPosition } from "@/domain/debts/engine";
import { computeWalletsWithBalances } from "@/domain/finance/engine";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";
import { getIstDayRangeUtc, getIstMonthKey, getPresetRangeUtc } from "@/lib/utils/dates";
import type { TransactionType } from "@/types/domain";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `analytics:${user.user_id}`);

    const sp = req.nextUrl.searchParams;
    const preset = sp.get("preset") ?? "this_month";
    const startDate = sp.get("startDate");
    const endDate = sp.get("endDate");
    const walletId = sp.get("walletId") || undefined;
    const categoryId = sp.get("categoryId") || undefined;
    const type = (sp.get("type") || undefined) as TransactionType | undefined;

    let startUtc: string;
    let endUtc: string;

    if (preset === "custom" && startDate && endDate) {
      startUtc = getIstDayRangeUtc(startDate).startUtc;
      endUtc = getIstDayRangeUtc(endDate).endUtc;
    } else if (
      preset === "today" ||
      preset === "this_week" ||
      preset === "this_month" ||
      preset === "last_month" ||
      preset === "last_3_months"
    ) {
      const range = getPresetRangeUtc(preset);
      startUtc = range.startUtc;
      endUtc = range.endUtc;
    } else {
      const range = getPresetRangeUtc("this_month");
      startUtc = range.startUtc;
      endUtc = range.endUtc;
    }

    const snapshot = await service.getSnapshot();
    const userTxs = snapshot.transactions.filter((t) => t.user_id === user.user_id);
    const userCategories = snapshot.categories.filter((c) => c.user_id === user.user_id);
    const wallets = computeWalletsWithBalances(snapshot, user.user_id);

    const report = computeAnalyticsReport({
      transactions: userTxs,
      categories: userCategories,
      wallets,
      startUtc,
      endUtc,
      filters: { walletId, categoryId, type },
    });

    const monthKey = getIstMonthKey(endUtc);
    const budgets = computeBudgetUtilizations(
      snapshot.budgets.filter((b) => b.user_id === user.user_id),
      userCategories,
      userTxs,
      monthKey
    );
    const debts = computeTotalDebtPosition(snapshot, user.user_id);

    return privateJson({
      report,
      budgets,
      debts,
      wallets,
      categories: userCategories,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
