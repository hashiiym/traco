import { NextRequest } from "next/server";
import { isDisplayableTransaction } from "@/domain/finance/engine";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { DomainNotFoundError } from "@/lib/repositories/service";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `contacts:detail:${user.user_id}`);
    const { id } = await context.params;

    const snapshot = await service.getSnapshot();
    const summaries = await service.getContactSummaries(user.user_id);
    const summary = summaries.find((c) => c.contact_id === id);
    if (!summary) throw new DomainNotFoundError("Person not found");

    const transactions = snapshot.transactions
      .filter(
        (t) =>
          t.user_id === user.user_id &&
          t.contact_id === id &&
          isDisplayableTransaction(t)
      )
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));

    const settlements = snapshot.settlements.filter(
      (s) =>
        s.user_id === user.user_id &&
        summary.debts.some((d) => d.debt_id === s.debt_id)
    );

    const wallets = snapshot.wallets.filter(
      (w) => w.user_id === user.user_id && w.status === "active"
    );

    return privateJson({
      contact: summary,
      transactions,
      settlements,
      wallets,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
