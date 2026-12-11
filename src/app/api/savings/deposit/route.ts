import { NextRequest } from "next/server";
import { SavingsDepositSchema } from "@/domain/validation/schemas";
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
    enforceApiRateLimit(req, `savings:deposit:${user.user_id}`);

    const body = await req.json();
    const parsed = SavingsDepositSchema.parse(body);
    const result = await service.depositToSavings(user.user_id, parsed);
    return privateJson(result, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
