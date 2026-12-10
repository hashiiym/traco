import { resolveAuthenticatedIdentity, type ResolvedAuthIdentity } from "./auth";
import { getSafeEnvDiagnostics, type SafeEnvDiagnostics } from "@/lib/config/env";
import { getRepository } from "@/lib/repositories";
import {
  IdentityConflictError,
  TracoService,
} from "@/lib/repositories/service";
import {
  AppsScriptGatewayError,
  DatabaseConnectivityError,
  ForbiddenAccountError,
  MissingConfigurationError,
  UnauthorizedError,
  UserInitializationError,
} from "@/lib/security/errors";
import type { UserRecord } from "@/types/domain";

export {
  AppsScriptGatewayError,
  DatabaseConnectivityError,
  ForbiddenAccountError,
  MissingConfigurationError,
  UnauthorizedError,
  UserInitializationError,
};

export function getSafeDatabaseEnvDiagnostics(): SafeEnvDiagnostics {
  return getSafeEnvDiagnostics();
}

function classifyPersistenceError(err: unknown): Error {
  if (
    err instanceof UnauthorizedError ||
    err instanceof ForbiddenAccountError ||
    err instanceof MissingConfigurationError ||
    err instanceof DatabaseConnectivityError ||
    err instanceof AppsScriptGatewayError ||
    err instanceof UserInitializationError
  ) {
    return err;
  }

  if (err instanceof IdentityConflictError) {
    return new UserInitializationError(err.message, "IDENTITY_CONFLICT");
  }

  const msg = err instanceof Error ? err.message : "Unknown persistence error";
  const lower = msg.toLowerCase();

  if (
    lower.includes("must be configured in production") ||
    lower.includes("invalid google sheets configuration") ||
    lower.includes("invalid apps script gateway configuration") ||
    lower.includes("invalid traco production environment")
  ) {
    return new MissingConfigurationError(msg);
  }

  if (
    lower.includes("apps script") ||
    lower.includes("apps_script") ||
    lower.includes("write gateway")
  ) {
    return new AppsScriptGatewayError(msg);
  }

  if (
    lower.includes("google sheets") ||
    lower.includes("spreadsheet") ||
    lower.includes("schema mismatch") ||
    lower.includes("quota") ||
    lower.includes("oauth") ||
    lower.includes("econn") ||
    lower.includes("etimedout") ||
    lower.includes("fetch failed")
  ) {
    return new DatabaseConnectivityError(msg);
  }

  return new UserInitializationError(msg);
}

export async function getAuthenticatedContext(): Promise<{
  identity: ResolvedAuthIdentity;
  user: UserRecord;
  service: TracoService;
  hasCompletedOnboarding: boolean;
}> {
  // 1. Authenticate & enforce ALLOWED_EMAIL (throws UnauthorizedError / ForbiddenAccountError / MissingConfigurationError)
  const identity = await resolveAuthenticatedIdentity();

  // 2. Connect to repository and resolve/map user identity without catching auth errors as AccessDenied
  try {
    const repo = getRepository();
    const service = new TracoService(repo);
    const user = await service.ensureClerkUserIdentity({
      clerk_user_id: identity.clerkUserId,
      email: identity.email,
      display_name: identity.displayName,
      google_subject: identity.googleSubject,
    });

    const snapshot = await service.getSnapshot();
    const hasWallets = snapshot.wallets.some(
      (w) => w.user_id === user.user_id && w.status === "active"
    );
    const onboardSetting = snapshot.settings.some(
      (s) =>
        s.user_id === user.user_id &&
        s.setting_key === "onboarding_completed" &&
        s.setting_value === "true"
    );

    return {
      identity,
      user,
      service,
      hasCompletedOnboarding: hasWallets || onboardSetting,
    };
  } catch (err) {
    throw classifyPersistenceError(err);
  }
}
