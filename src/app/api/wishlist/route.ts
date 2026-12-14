import { NextRequest } from "next/server";
import { CreateWishlistItemSchema } from "@/domain/validation/schemas";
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
    enforceApiRateLimit(req, `wishlist:get:${user.user_id}`);
    const overview = await service.getWishlistOverview(user.user_id);
    return privateJson(overview);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `wishlist:post:${user.user_id}`);

    const body = await req.json();
    const parsed = CreateWishlistItemSchema.parse(body);
    const result = await service.createWishlistItem(user.user_id, parsed);
    return privateJson(result, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
