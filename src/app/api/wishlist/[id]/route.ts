import { NextRequest } from "next/server";
import { UpdateWishlistItemSchema } from "@/domain/validation/schemas";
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
    enforceApiRateLimit(req, `wishlist:patch:${user.user_id}`);
    const { id } = await context.params;

    const body = await req.json();
    const parsed = UpdateWishlistItemSchema.parse(body);
    await service.updateWishlistItem(user.user_id, id, parsed);
    return privateJson({ ok: true });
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
    enforceApiRateLimit(req, `wishlist:delete:${user.user_id}`);
    const { id } = await context.params;

    const opId = req.nextUrl.searchParams.get("operation_id") ?? "";
    if (opId.length < 8) {
      return privateJson({ error: "operation_id query param is required" }, 400);
    }

    await service.removeWishlistItem(user.user_id, id, opId);
    return privateJson({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
