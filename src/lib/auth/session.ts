import {
  auth,
  authorizeAccountAccess,
  isProductionRuntime,
  logAuthRejection,
} from "./auth";
import { getRepository } from "@/lib/repositories";
import { TracoService } from "@/lib/repositories/service";
import { ForbiddenAccountError, UnauthorizedError } from "@/lib/security/errors";
import { getFirstRealEnvValue } from "@/lib/utils/env";
import type { UserRecord } from "@/types/domain";

export { ForbiddenAccountError, UnauthorizedError };

export async function getAuthenticatedContext(): Promise<{
  user: UserRecord;
  service: TracoService;
  hasCompletedOnboarding: boolean;
}> {
  if (
    isProductionRuntime() &&
    !getFirstRealEnvValue(process.env.AUTH_SECRET, process.env.NEXTAUTH_SECRET)
  ) {
    throw new Error("AUTH_SECRET must be configured in production");
  }
  const session = await auth();
  if (!session?.user) {
    throw new UnauthorizedError();
  }

  const emailVerified =
    (session.user as unknown as { emailVerifiedClaim?: boolean }).emailVerifiedClaim !==
    false;
  const decision = authorizeAccountAccess({
    email: session.user.email,
    provider: "google",
    emailVerified,
  });

  if (!decision.authorized) {
    logAuthRejection(decision.reason, { stage: "session", provider: "session" });
    if (decision.reason === "MISSING_EMAIL") {
      throw new UnauthorizedError();
    }
    throw new ForbiddenAccountError();
  }

  const email = decision.normalizedEmail;

  const googleSubject =
    (session.user as { googleSubject?: string }).googleSubject ||
    `sub_${email}`;
  const displayName = session.user.name || email.split("@")[0] || "Traco User";

  const repo = getRepository();
  const service = new TracoService(repo);
  const user = await service.ensureUser({
    google_subject: googleSubject,
    email,
    display_name: displayName,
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
    user,
    service,
    hasCompletedOnboarding: hasWallets || onboardSetting,
  };
}
