import { NextRequest } from "next/server";
import { CreateContactSchema } from "@/domain/validation/schemas";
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
    enforceApiRateLimit(req, `contacts:get:${user.user_id}`);
    const contacts = await service.getContactSummaries(user.user_id);
    return privateJson({ contacts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `contacts:post:${user.user_id}`);

    const body = await req.json();
    const parsed = CreateContactSchema.parse(body);
    const contact = await service.createContact(user.user_id, parsed);
    return privateJson({ contact }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
