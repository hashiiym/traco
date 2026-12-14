import { NextRequest } from "next/server";
import { MarkWishlistPurchasedSchema } from "@/domain/validation/schemas";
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
    enforceApiRateLimit(req, `wishlist:purchase:${user.user_id}`);
    const { id } = await context.params;

    const body = await req.json();
    const parsed = MarkWishlistPurchasedSchema.parse(body);
    const result = await service.markWishlistPurchased(user.user_id, id, parsed);
    return privateJson(result, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
