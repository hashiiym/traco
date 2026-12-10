import { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `imports:reverse:${user.user_id}`);
    const { id } = await context.params;

    const body = (await req.json().catch(() => ({}))) as { operation_id?: string };
    const opId = body.operation_id || `rev_batch_${id}_${Date.now()}`;
    const res = await service.reverseImportBatch(user.user_id, id, opId);
    return privateJson(res);
  } catch (err) {
    return handleApiError(err);
  }
}
