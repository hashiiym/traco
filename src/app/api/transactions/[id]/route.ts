import { NextRequest } from "next/server";
import { CorrectTransactionSchema } from "@/domain/validation/schemas";
import { getAuthenticatedContext } from "@/lib/auth/session";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";
import { DomainNotFoundError } from "@/lib/repositories/service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `tx:detail:${user.user_id}`);
    const { id } = await context.params;

    const snapshot = await service.getSnapshot();
    const transaction = snapshot.transactions.find(
      (t) => t.transaction_id === id && t.user_id === user.user_id
    );
    if (!transaction) throw new DomainNotFoundError("Transaction not found");

    const ledgerEntries = snapshot.ledgerEntries.filter(
      (e) => e.transaction_id === id && e.user_id === user.user_id
    );
    return privateJson({
      transaction,
      ledger_entries: ledgerEntries,
      wallets: snapshot.wallets.filter((w) => w.user_id === user.user_id),
      categories: snapshot.categories.filter((c) => c.user_id === user.user_id),
      contacts: snapshot.contacts.filter((c) => c.user_id === user.user_id),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `tx:patch:${user.user_id}`);
    const { id } = await context.params;

    const body = await req.json();
    const parsed = CorrectTransactionSchema.parse(body);
    const res = await service.correctTransaction(user.user_id, id, parsed);
    return privateJson(res);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `tx:delete:${user.user_id}`);
    const { id } = await context.params;

    const opId =
      req.nextUrl.searchParams.get("operation_id") ||
      `void_${id}_${Date.now()}`;
    const res = await service.voidTransaction(user.user_id, id, opId);
    return privateJson(res);
  } catch (err) {
    return handleApiError(err);
  }
}
