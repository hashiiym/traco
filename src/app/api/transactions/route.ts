import { NextRequest } from "next/server";
import { isDisplayableTransaction } from "@/domain/finance/engine";
import { CreateTransactionSchema } from "@/domain/validation/schemas";
import { getAuthenticatedContext } from "@/lib/auth/session";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `tx:get:${user.user_id}`);

    const snapshot = await service.getSnapshot();
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim().toLowerCase() ?? "";
    const walletId = sp.get("walletId") ?? "";
    const categoryId = sp.get("categoryId") ?? "";
    const type = sp.get("type") ?? "";
    const source = sp.get("source") ?? "";
    const startUtc = sp.get("start") ?? "";
    const endUtc = sp.get("end") ?? "";
    const includeVoided = sp.get("includeVoided") === "true";

    const startMs = startUtc ? Date.parse(startUtc) : null;
    const endMs = endUtc ? Date.parse(endUtc) : null;

    const transactions = snapshot.transactions
      .filter((tx) => {
        if (tx.user_id !== user.user_id) return false;
        if (!includeVoided && !isDisplayableTransaction(tx)) return false;
        if (tx.reversal_of && !includeVoided) return false;
        if (walletId && tx.source_wallet_id !== walletId && tx.destination_wallet_id !== walletId) {
          return false;
        }
        if (categoryId && tx.category_id !== categoryId) return false;
        if (type && tx.type !== type) return false;
        if (source && tx.source !== source) return false;

        const ms = Date.parse(tx.occurred_at);
        if (startMs !== null && !Number.isNaN(startMs) && ms < startMs) return false;
        if (endMs !== null && !Number.isNaN(endMs) && ms > endMs) return false;

        if (q) {
          const hay = `${tx.merchant} ${tx.note} ${tx.external_reference} ${tx.type}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));

    return privateJson({
      transactions,
      wallets: snapshot.wallets.filter((w) => w.user_id === user.user_id),
      categories: snapshot.categories.filter((c) => c.user_id === user.user_id),
      contacts: snapshot.contacts.filter((c) => c.user_id === user.user_id),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `tx:post:${user.user_id}`);

    const body = await req.json();
    const parsed = CreateTransactionSchema.parse(body);
    const res = await service.createTransaction(user.user_id, parsed);
    return privateJson(res, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
