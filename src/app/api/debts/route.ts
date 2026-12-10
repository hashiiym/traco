import { NextRequest } from "next/server";
import { CreateDebtSchema } from "@/domain/validation/schemas";
import { getAuthenticatedContext } from "@/lib/auth/session";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `debts:post:${user.user_id}`);

    const body = await req.json();
    const parsed = CreateDebtSchema.parse(body);
    const res = await service.createDebt(user.user_id, parsed);
    return privateJson(res, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
