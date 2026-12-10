import { NextRequest } from "next/server";
import { UpdateWalletSchema } from "@/domain/validation/schemas";
import { getAuthenticatedContext } from "@/lib/auth/session";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `wallets:patch:${user.user_id}`);
    const { id } = await context.params;

    const body = await req.json();
    const parsed = UpdateWalletSchema.parse(body);
    await service.updateWallet(user.user_id, id, parsed);
    return privateJson({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
