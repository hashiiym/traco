import { cache } from "react";
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { auth as clerkAuth, currentUser } from "@clerk/nextjs/server";
import {
  authorizeAccountAccess,
  getSafeAuthDiagnostics,
  isClerkConfigured,
  isLocalDevAuthEnabled,
  isProductionRuntime,
  logAuthRejection,
  type AccountAccessDecision,
  type AuthRejectionReason,
  type SafeAuthDiagnostics,
} from "./config";
import {
  ForbiddenAccountError,
  MissingConfigurationError,
  UnauthorizedError,
} from "@/lib/security/errors";
import { normalizeEmail } from "@/lib/utils/env";

export {
  authorizeAccountAccess,
  getSafeAuthDiagnostics,
  isClerkConfigured,
  isLocalDevAuthEnabled,
  isProductionRuntime,
  logAuthRejection,
  type AccountAccessDecision,
  type AuthRejectionReason,
  type SafeAuthDiagnostics,
};

// Re-export helper name cleanly for settings status checks
export const isOAuthConfigured = isClerkConfigured;

export interface ResolvedAuthIdentity {
  authProvider: "clerk" | "local-dev";
  clerkUserId: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  googleSubject: string;
}

const DEV_COOKIE_NAME = "traco_dev_session";
const DEV_COOKIE_KEY = "traco-local-dev-ephemeral-cookie-key";

export function signLocalDevCookiePayload(payload: {
  email: string;
  name: string;
}): string {
  const json = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", DEV_COOKIE_KEY).update(json).digest("base64url");
  return `${json}.${sig}`;
}

export function verifyLocalDevCookiePayload(
  rawCookie: string | undefined
): { email: string; name: string } | null {
  if (!rawCookie || isProductionRuntime() || process.env.VERCEL === "1") {
    return null;
  }
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = createHmac("sha256", DEV_COOKIE_KEY)
    .update(payloadB64)
    .digest("base64url");
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { email?: string; name?: string };
    const email = normalizeEmail(parsed.email);
    if (!email) return null;
    return {
      email,
      name: String(parsed.name ?? "Traco Student").trim() || "Traco Student",
    };
  } catch {
    return null;
  }
}

export const LOCAL_DEV_COOKIE_NAME = DEV_COOKIE_NAME;

/**
 * Request-scoped memoized resolver for the current authenticated Clerk (or local-dev) user.
 * Never trusts frontend-supplied user IDs or email values.
 */
export const resolveAuthenticatedIdentity = cache(
  async (): Promise<ResolvedAuthIdentity> => {
    if (isLocalDevAuthEnabled()) {
      const cookieStore = await cookies();
      const raw = cookieStore.get(DEV_COOKIE_NAME)?.value;
      const verified = verifyLocalDevCookiePayload(raw);
      if (!verified) {
        throw new UnauthorizedError("Authentication required");
      }
      const decision = authorizeAccountAccess({
        email: verified.email,
        provider: "local-dev",
        emailVerified: true,
      });
      if (!decision.authorized) {
        logAuthRejection(decision.reason, {
          stage: "session",
          provider: "local-dev",
        });
        throw new ForbiddenAccountError(
          "This account is not authorized for this Traco workspace.",
          decision.reason
        );
      }
      return {
        authProvider: "local-dev",
        clerkUserId: `dev_${decision.normalizedEmail}`,
        email: decision.normalizedEmail,
        emailVerified: true,
        displayName: verified.name,
        googleSubject: "",
      };
    }

    if (!isClerkConfigured()) {
      logAuthRejection("CLERK_NOT_CONFIGURED", {
        stage: "session",
        provider: "clerk",
      });
      throw new MissingConfigurationError(
        "Clerk authentication keys are missing or mismatched on the server."
      );
    }

    const { userId } = await clerkAuth();
    if (!userId) {
      throw new UnauthorizedError("Authentication required");
    }

    const user = await currentUser();
    if (!user) {
      throw new UnauthorizedError("Active Clerk session could not be loaded");
    }

    const primaryEmailObj =
      user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId) ??
      user.emailAddresses[0];

    const googleExternal = user.externalAccounts.find(
      (acc) => acc.provider === "oauth_google" || acc.provider === "google"
    );

    const candidateEmail =
      primaryEmailObj?.emailAddress ?? googleExternal?.emailAddress ?? null;

    const emailVerified =
      primaryEmailObj?.verification?.status === "verified" ||
      googleExternal?.verification?.status === "verified";

    const decision = authorizeAccountAccess({
      email: candidateEmail,
      provider: "clerk",
      emailVerified,
    });

    if (!decision.authorized) {
      logAuthRejection(decision.reason, { stage: "session", provider: "clerk" });
      throw new ForbiddenAccountError(
        "This Google account is not authorized for this Traco workspace.",
        decision.reason
      );
    }

    const fullName = [user.firstName, user.lastName]
      .filter(Boolean)
      .join(" ")
      .trim();
    const displayName =
      user.fullName?.trim() ||
      fullName ||
      decision.normalizedEmail.split("@")[0] ||
      "Traco User";

    // Preserve Google subject if Clerk exposes an external Google account ID,
    // never conflating Clerk user_... IDs with Google OAuth subjects.
    const googleSubject =
      (googleExternal as { externalId?: string; providerUserId?: string } | undefined)
        ?.providerUserId ||
      (googleExternal as { externalId?: string } | undefined)?.externalId ||
      "";

    return {
      authProvider: "clerk",
      clerkUserId: user.id,
      email: decision.normalizedEmail,
      emailVerified: true,
      displayName,
      googleSubject,
    };
  }
);
