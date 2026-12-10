import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { AuthRecoveryCard } from "@/components/auth/auth-recovery-card";
import { getSafeAuthDiagnostics } from "@/lib/auth/auth";
import {
  AppsScriptGatewayError,
  DatabaseConnectivityError,
  ForbiddenAccountError,
  getAuthenticatedContext,
  getSafeDatabaseEnvDiagnostics,
  MissingConfigurationError,
  UnauthorizedError,
  UserInitializationError,
} from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const diag = getSafeAuthDiagnostics();
  let ctx: Awaited<ReturnType<typeof getAuthenticatedContext>>;

  try {
    ctx = await getAuthenticatedContext();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenAccountError) {
      return (
        <AuthRecoveryCard
          mode="unauthorized"
          clerkEnabled={diag.clerk_configured}
        />
      );
    }
    if (err instanceof MissingConfigurationError) {
      const envDiag = getSafeDatabaseEnvDiagnostics();
      return (
        <AuthRecoveryCard
          mode="missing_config"
          clerkEnabled={diag.clerk_configured}
          missingKeys={envDiag.missing_keys}
          invalidKeys={envDiag.invalid_keys}
        />
      );
    }
    if (err instanceof AppsScriptGatewayError) {
      return (
        <AuthRecoveryCard
          mode="apps_script_error"
          clerkEnabled={diag.clerk_configured}
        />
      );
    }
    if (err instanceof DatabaseConnectivityError) {
      return (
        <AuthRecoveryCard
          mode="database_error"
          clerkEnabled={diag.clerk_configured}
        />
      );
    }
    if (err instanceof UserInitializationError) {
      return (
        <AuthRecoveryCard
          mode="user_init_error"
          clerkEnabled={diag.clerk_configured}
        />
      );
    }
    throw err;
  }

  if (!ctx.hasCompletedOnboarding) {
    redirect("/onboarding");
  }

  return <AppShell>{children}</AppShell>;
}
