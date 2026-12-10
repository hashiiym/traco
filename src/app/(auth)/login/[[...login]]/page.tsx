import { redirect } from "next/navigation";
import {
  getSafeAuthDiagnostics,
  resolveAuthenticatedIdentity,
} from "@/lib/auth/auth";
import {
  ForbiddenAccountError,
  MissingConfigurationError,
  UnauthorizedError,
} from "@/lib/security/errors";
import { AuthRecoveryCard } from "@/components/auth/auth-recovery-card";
import { ClerkAuthPanel } from "@/components/auth/clerk-auth-panel";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const sp = await searchParams;
  const errorCode = sp.error ?? null;
  const diag = getSafeAuthDiagnostics();

  const missingEnvKeys: string[] = [];
  if (!diag.publishable_key_configured) {
    missingEnvKeys.push("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  }
  if (!diag.secret_key_configured) {
    missingEnvKeys.push("CLERK_SECRET_KEY");
  }
  if (diag.is_production && !diag.allowed_email_configured) {
    missingEnvKeys.push("ALLOWED_EMAIL");
  }

  let isAuthorized = false;
  let isUnauthorized = errorCode === "AccessDenied";

  try {
    await resolveAuthenticatedIdentity();
    isAuthorized = true;
  } catch (err) {
    if (err instanceof ForbiddenAccountError) {
      isUnauthorized = true;
    } else if (err instanceof MissingConfigurationError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[#EDEDED] px-4 py-10">
          <ClerkAuthPanel
            mode="sign-in"
            clerkConfigured={false}
            localDevEnabled={false}
            missingEnvKeys={missingEnvKeys}
            keyModeMismatch={diag.key_mode_mismatch}
          />
        </div>
      );
    } else if (!(err instanceof UnauthorizedError)) {
      return (
        <AuthRecoveryCard
          mode="auth_service_error"
          clerkEnabled={diag.clerk_configured}
        />
      );
    }
  }

  if (isUnauthorized) {
    return (
      <AuthRecoveryCard
        mode="unauthorized"
        clerkEnabled={diag.clerk_configured}
      />
    );
  }

  if (!errorCode && isAuthorized) {
    redirect("/dashboard");
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#EDEDED] px-4 py-10">
      <ClerkAuthPanel
        mode="sign-in"
        clerkConfigured={diag.clerk_configured}
        localDevEnabled={diag.local_dev_auth_enabled}
        missingEnvKeys={missingEnvKeys}
        keyModeMismatch={diag.key_mode_mismatch}
        initialErrorMessage={
          errorCode
            ? "Authentication could not be completed. Please try again."
            : null
        }
      />
    </div>
  );
}
