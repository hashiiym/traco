import { NextRequest } from "next/server";
import { getSafeAuthDiagnostics } from "@/lib/auth/config";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Safe server-side Clerk & authorization configuration diagnostics.
 * Reports ONLY boolean presence flags and provider metadata — never secret keys or emails.
 * Note: A healthy auth configuration does NOT imply database connectivity (/api/health/db).
 */
export async function GET(req: NextRequest) {
  try {
    enforceApiRateLimit(req, "health:auth");
    const diagnostics = getSafeAuthDiagnostics();
    const ok =
      diagnostics.publishable_key_configured &&
      diagnostics.secret_key_configured &&
      diagnostics.allowed_email_configured &&
      !diagnostics.key_mode_mismatch;

    return privateJson({
      ok,
      ...diagnostics,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
