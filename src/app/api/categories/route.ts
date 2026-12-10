import { NextRequest } from "next/server";
import { CreateCategorySchema } from "@/domain/validation/schemas";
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
    enforceApiRateLimit(req, `categories:get:${user.user_id}`);
    const snapshot = await service.getSnapshot();
    const categories = snapshot.categories.filter(
      (c) => c.user_id === user.user_id && c.status === "active"
    );
    return privateJson({ categories });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `categories:post:${user.user_id}`);

    const body = await req.json();
    const parsed = CreateCategorySchema.parse(body);
    const category = await service.createCategory(user.user_id, parsed);
    return privateJson({ category }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
