import { redirect } from "next/navigation";
import {
  auth,
  authorizeAccountAccess,
  getSafeAuthDiagnostics,
  logAuthRejection,
} from "@/lib/auth/auth";
import { LoginCard } from "@/components/auth/login-card";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  let session = null;
  try {
    session = await auth();
  } catch {
    // Allow /login to render safely and surface missing-config diagnostics
    session = null;
  }

  const sp = await searchParams;
  const errorCode = sp.error ?? null;

  const hasSession = Boolean(session?.user);
  const sessionDecision = hasSession
    ? authorizeAccountAccess({
        email: session?.user?.email,
        provider: "google",
        emailVerified:
          (session?.user as unknown as { emailVerifiedClaim?: boolean } | undefined)
            ?.emailVerifiedClaim !== false,
      })
    : null;

  if (hasSession && sessionDecision && !sessionDecision.authorized) {
    logAuthRejection(sessionDecision.reason, {
      stage: "loginPage",
      provider: "session",
    });
  }

  // Never redirect in a loop when an auth error is present or the active session is unauthorized
  if (!errorCode && hasSession && sessionDecision?.authorized) {
    redirect("/dashboard");
  }

  const diag = getSafeAuthDiagnostics();

  const missingOAuthVars: string[] = [];
  if (!diag.has_auth_google_id) missingOAuthVars.push("AUTH_GOOGLE_ID");
  if (!diag.has_auth_google_secret) missingOAuthVars.push("AUTH_GOOGLE_SECRET");
  if (diag.is_production && !diag.has_auth_secret) missingOAuthVars.push("AUTH_SECRET");

  const hasUnauthorizedSession = Boolean(
    hasSession && sessionDecision && !sessionDecision.authorized
  );
  const effectiveErrorCode =
    errorCode ?? (hasUnauthorizedSession ? "AccessDenied" : null);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#EDEDED] px-4 py-10">
      <LoginCard
        key={effectiveErrorCode ?? "clean"}
        googleEnabled={diag.google_oauth_configured}
        localDevEnabled={diag.local_dev_auth_enabled}
        missingOAuthVars={missingOAuthVars}
        allowedEmailConfigured={
          !diag.is_production || diag.has_valid_allowed_email
        }
        hasUnauthorizedSession={hasUnauthorizedSession}
        errorCode={effectiveErrorCode}
      />
    </div>
  );
}
