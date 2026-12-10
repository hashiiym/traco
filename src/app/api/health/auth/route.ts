import { NextRequest } from "next/server";
import { getSafeAuthDiagnostics } from "@/lib/auth/auth";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Safe server-side OAuth configuration diagnostics.
 * Reports ONLY boolean presence flags and environment scope — never secret values or emails.
 */
export async function GET(req: NextRequest) {
  try {
    enforceApiRateLimit(req, "health:auth");
    const diagnostics = getSafeAuthDiagnostics();
    const allowedEmailOk =
      !diagnostics.is_production || diagnostics.has_valid_allowed_email;
    return privateJson({
      ok:
        diagnostics.google_oauth_configured &&
        diagnostics.has_auth_secret &&
        allowedEmailOk,
      ...diagnostics,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
