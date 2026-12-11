import { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";
import { getIstMonthKey } from "@/lib/utils/dates";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `savings:get:${user.user_id}`);

    const monthParam = req.nextUrl.searchParams.get("month");
    const monthKey =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : getIstMonthKey(new Date());

    const overview = await service.getSavingsOverview(user.user_id, monthKey);
    return privateJson(overview);
  } catch (err) {
    return handleApiError(err);
  }
}
