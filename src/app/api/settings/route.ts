import { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { getNormalizedAllowedEmail, isClerkConfigured } from "@/lib/auth/config";
import { isGoogleSheetsConfigured } from "@/lib/repositories";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export async function GET(req: NextRequest) {
  try {
    const { identity, user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `settings:${user.user_id}`);
    const snapshot = await service.getSnapshot();

    const userBatchCount = snapshot.importBatches.filter(
      (b) => b.user_id === user.user_id
    ).length;
    const userRuleCount = snapshot.merchantRules.filter(
      (r) => r.user_id === user.user_id
    ).length;
    const clerkReady = isClerkConfigured();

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
        auth_provider: identity.authProvider,
        clerk_configured: clerkReady,
        google_oauth_configured: clerkReady,
        single_account_restricted: Boolean(getNormalizedAllowedEmail()),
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
