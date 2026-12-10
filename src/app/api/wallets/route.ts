import { NextRequest } from "next/server";
import { CreateWalletSchema } from "@/domain/validation/schemas";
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
    enforceApiRateLimit(req, `wallets:get:${user.user_id}`);
    const wallets = await service.getWalletsWithBalances(user.user_id);
    return privateJson({ wallets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `wallets:post:${user.user_id}`);

    const body = await req.json();
    const parsed = CreateWalletSchema.parse(body);
    const wallet = await service.createWallet(user.user_id, parsed);
    return privateJson({ wallet }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
