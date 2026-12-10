import { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `imports:list:${user.user_id}`);

    const snapshot = await service.getSnapshot();
    const batches = snapshot.importBatches
      .filter((b) => b.user_id === user.user_id)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    return privateJson({ batches });
  } catch (err) {
    return handleApiError(err);
  }
}
