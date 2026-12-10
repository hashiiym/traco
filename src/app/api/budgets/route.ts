import { NextRequest } from "next/server";
import { computeBudgetUtilizations } from "@/domain/budgets/engine";
import { CreateBudgetSchema } from "@/domain/validation/schemas";
import { getAuthenticatedContext } from "@/lib/auth/session";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";
import { getIstMonthKey } from "@/lib/utils/dates";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `budgets:get:${user.user_id}`);

    const monthParam = req.nextUrl.searchParams.get("month");
    const monthKey =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : getIstMonthKey(new Date());

    const snapshot = await service.getSnapshot();
    const userBudgets = snapshot.budgets.filter((b) => b.user_id === user.user_id);
    const userCategories = snapshot.categories.filter((c) => c.user_id === user.user_id);
    const userTxs = snapshot.transactions.filter((t) => t.user_id === user.user_id);

    const utilizations = computeBudgetUtilizations(
      userBudgets,
      userCategories,
      userTxs,
      monthKey
    );

    // Previous month comparison
    const [y, m] = monthKey.split("-").map((n) => Number.parseInt(n, 10));
    const prevDate = new Date(Date.UTC(y, m - 2, 15));
    const prevMonthKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, "0")}`;
    const prevUtilizations = computeBudgetUtilizations(
      userBudgets,
      userCategories,
      userTxs,
      prevMonthKey
    );

    return privateJson({
      month: monthKey,
      previous_month: prevMonthKey,
      previous_total_net_expense_paise: prevUtilizations.total_net_expense_paise,
      utilizations,
      expense_categories: userCategories.filter(
        (c) => c.type === "expense" && c.status === "active"
      ),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `budgets:post:${user.user_id}`);

    const body = await req.json();
    const parsed = CreateBudgetSchema.parse(body);
    const budget = await service.upsertBudget(user.user_id, parsed);
    return privateJson({ budget }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
