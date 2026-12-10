import { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { isGoogleOAuthConfigured } from "@/lib/auth/auth";
import { isGoogleSheetsConfigured } from "@/lib/repositories";
import { getRealEnvValue } from "@/lib/utils/env";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `settings:${user.user_id}`);
    const snapshot = await service.getSnapshot();

    const userBatchCount = snapshot.importBatches.filter(
      (b) => b.user_id === user.user_id
    ).length;
    const userRuleCount = snapshot.merchantRules.filter(
      (r) => r.user_id === user.user_id
    ).length;

    return privateJson({
      user: {
        user_id: user.user_id,
        email: user.email,
        display_name: user.display_name,
        currency: user.currency,
        timezone: user.timezone,
        created_at: user.created_at,
      },
      environment: {
        persistence_mode: isGoogleSheetsConfigured() ? "google_sheets" : "local_dev",
        google_oauth_configured: isGoogleOAuthConfigured(),
        single_account_restricted: Boolean(getRealEnvValue(process.env.ALLOWED_EMAIL)),
      },
      stats: {
        import_batches: userBatchCount,
        learned_merchant_rules: userRuleCount,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
