import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import {
  getFirstRealEnvValue,
  getRealEnvValue,
  isValidEmailAddress,
  normalizeEmail,
} from "@/lib/utils/env";

if (typeof window !== "undefined") {
  throw new Error("Auth configuration must never be imported in browser bundles.");
}

export type AuthRejectionReason =
  | "MISSING_EMAIL"
  | "EMAIL_NOT_VERIFIED"
  | "ALLOWED_EMAIL_NOT_CONFIGURED"
  | "ALLOWED_EMAIL_MISMATCH";

export type AccountAccessDecision =
  | {
      authorized: true;
      normalizedEmail: string;
    }
  | {
      authorized: false;
      reason: AuthRejectionReason;
    };

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  );
}

/**
 * Normalizes ALLOWED_EMAIL by stripping whitespace and accidental matching quotes
 * and converting to lowercase. Returns undefined if unset, placeholder, or invalid email.
 */
export function getNormalizedAllowedEmail(): string | undefined {
  const real = getRealEnvValue(process.env.ALLOWED_EMAIL);
  const normalized = normalizeEmail(real);
  if (!normalized || !isValidEmailAddress(normalized)) {
    return undefined;
  }
  return normalized;
}

/**
 * Evaluates whether an authenticated identity is authorized for this Traco instance.
 * Enforces fail-closed authorization in production if ALLOWED_EMAIL is missing or invalid,
 * and rejects invalid ALLOWED_EMAIL configurations in all environments.
 */
export function authorizeAccountAccess(params: {
  email?: string | null;
  provider?: string | null;
  emailVerified?: boolean | null;
}): AccountAccessDecision {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail || !isValidEmailAddress(normalizedEmail)) {
    return { authorized: false, reason: "MISSING_EMAIL" };
  }

  if (params.provider === "google" && params.emailVerified !== true) {
    return { authorized: false, reason: "EMAIL_NOT_VERIFIED" };
  }

  const rawAllowedEnv = getRealEnvValue(process.env.ALLOWED_EMAIL);
  const allowedEmail = getNormalizedAllowedEmail();
  const mustRequireAllowedEmail =
    isProductionRuntime() ||
    process.env.VERCEL === "1" ||
    Boolean(rawAllowedEnv);

  if (mustRequireAllowedEmail && !allowedEmail) {
    return { authorized: false, reason: "ALLOWED_EMAIL_NOT_CONFIGURED" };
  }

  if (allowedEmail && normalizedEmail !== allowedEmail) {
    return { authorized: false, reason: "ALLOWED_EMAIL_MISMATCH" };
  }

  return { authorized: true, normalizedEmail };
}

/**
 * Emits a safe server-side diagnostic log for rejected authentication attempts.
 * Never prints secrets, tokens, private keys, email addresses, or full profile data.
 */
export function logAuthRejection(
  reason: AuthRejectionReason,
  context: { stage: "signIn" | "session" | "loginPage"; provider?: string | null }
): void {
  console.warn(
    JSON.stringify({
      event: "traco_auth_rejected",
      reason,
      stage: context.stage,
      provider: context.provider ?? "unknown",
      is_production: isProductionRuntime(),
    })
  );
}

function resolveGoogleCredentials(): {
  clientId: string | undefined;
  clientSecret: string | undefined;
} {
  return {
    clientId: getFirstRealEnvValue(
      process.env.AUTH_GOOGLE_ID,
      process.env.GOOGLE_CLIENT_ID
    ),
    clientSecret: getFirstRealEnvValue(
      process.env.AUTH_GOOGLE_SECRET,
      process.env.GOOGLE_CLIENT_SECRET
    ),
  };
}

function resolveAuthSecret(): string | undefined {
  const realSecret = getFirstRealEnvValue(
    process.env.AUTH_SECRET,
    process.env.NEXTAUTH_SECRET
  );
  if (realSecret) return realSecret;

  // Never allow dev secret fallback in production, regardless of TRACO_DEV_MODE
  if (!isProductionRuntime()) {
    return "traco-local-development-only-secret-change-in-production";
  }
  return undefined;
}

export function isGoogleOAuthConfigured(): boolean {
  const { clientId, clientSecret } = resolveGoogleCredentials();
  return Boolean(clientId && clientSecret);
}

export function isLocalDevAuthEnabled(): boolean {
  // Strictly disabled in production regardless of TRACO_DEV_MODE
  if (isProductionRuntime() || process.env.VERCEL === "1") {
    return false;
  }
  return !isGoogleOAuthConfigured() || process.env.TRACO_DEV_MODE === "true";
}

export interface SafeAuthDiagnostics {
  google_oauth_configured: boolean;
  has_auth_google_id: boolean;
  has_auth_google_secret: boolean;
  has_auth_secret: boolean;
  has_allowed_email: boolean;
  has_valid_allowed_email: boolean;
  local_dev_auth_enabled: boolean;
  is_production: boolean;
  vercel_env: string;
}

export function getSafeAuthDiagnostics(): SafeAuthDiagnostics {
  const { clientId, clientSecret } = resolveGoogleCredentials();
  const hasSecret = Boolean(
    getFirstRealEnvValue(process.env.AUTH_SECRET, process.env.NEXTAUTH_SECRET)
  );
  const hasAllowedEmail = Boolean(getRealEnvValue(process.env.ALLOWED_EMAIL));
  const hasValidAllowedEmail = Boolean(getNormalizedAllowedEmail());

  return {
    google_oauth_configured: Boolean(clientId && clientSecret),
    has_auth_google_id: Boolean(clientId),
    has_auth_google_secret: Boolean(clientSecret),
    has_auth_secret: hasSecret,
    has_allowed_email: hasAllowedEmail,
    has_valid_allowed_email: hasValidAllowedEmail,
    local_dev_auth_enabled: isLocalDevAuthEnabled(),
    is_production: isProductionRuntime(),
    vercel_env: process.env.VERCEL_ENV ?? "local",
  };
}

/**
 * Builds Auth.js configuration dynamically at request time so serverless
 * runtime environment variables are always read fresh (never frozen at build time).
 */
export function buildAuthConfig(): NextAuthConfig {
  const providers: Provider[] = [];
  const { clientId, clientSecret } = resolveGoogleCredentials();

  if (clientId && clientSecret) {
    providers.push(
      Google({
        clientId,
        clientSecret,
        authorization: {
          params: {
            prompt: "select_account",
          },
        },
      })
    );
  }

  if (isLocalDevAuthEnabled()) {
    providers.push(
      Credentials({
        id: "local-dev",
        name: "Local Development Account",
        credentials: {
          email: { label: "Email", type: "email" },
          name: { label: "Display Name", type: "text" },
        },
        async authorize(credentials) {
          if (isProductionRuntime() || process.env.VERCEL === "1") {
            return null;
          }
          const rawEmail = normalizeEmail(
            String(credentials?.email ?? "student@traco.local")
          );
          const decision = authorizeAccountAccess({
            email: rawEmail,
            provider: "local-dev",
            emailVerified: true,
          });
          if (!decision.authorized) {
            logAuthRejection(decision.reason, {
              stage: "signIn",
              provider: "local-dev",
            });
            return null;
          }
          return {
            id: `dev_${decision.normalizedEmail}`,
            email: decision.normalizedEmail,
            name: String(credentials?.name ?? "Traco Student").trim() || "Traco Student",
          };
        },
      })
    );
  }

  return {
    secret: resolveAuthSecret(),
    trustHost: true,
    session: {
      strategy: "jwt",
      maxAge: 30 * 24 * 60 * 60, // 30 days
    },
    pages: {
      signIn: "/login",
      error: "/login",
    },
    providers,
    callbacks: {
      async signIn({ user, account, profile }) {
        const candidateEmail =
          (profile?.email as string | undefined) ?? user.email ?? undefined;
        const googleProfile = profile as { email_verified?: unknown } | undefined;
        const emailVerified =
          account?.provider === "google"
            ? googleProfile?.email_verified === true
            : true;

        const decision = authorizeAccountAccess({
          email: candidateEmail,
          provider: account?.provider ?? null,
          emailVerified,
        });

        if (!decision.authorized) {
          logAuthRejection(decision.reason, {
            stage: "signIn",
            provider: account?.provider ?? null,
          });
          return false;
        }

        return true;
      },
      async jwt({ token, user, account, profile }) {
        if (user) {
          token.email = normalizeEmail(user.email) ?? user.email;
          token.name = user.name;
        }
        if (account?.provider === "google") {
          const googleProfile = profile as { email_verified?: unknown; sub?: string } | undefined;
          token.emailVerifiedClaim = googleProfile?.email_verified === true;
          if (googleProfile?.sub) {
            token.googleSubject = String(googleProfile.sub);
          }
        } else if (account) {
          token.emailVerifiedClaim = true;
        }
        if (!token.googleSubject && token.sub) {
          token.googleSubject = String(token.sub);
        }
        return token;
      },
      async session({ session, token }) {
        if (session.user) {
          session.user.email =
            normalizeEmail(String(token.email ?? session.user.email ?? "")) ?? "";
          session.user.name = String(token.name ?? session.user.name ?? "Traco User");
          const sessionUser = session.user as unknown as {
            googleSubject?: string;
            emailVerifiedClaim?: boolean;
          };
          sessionUser.googleSubject = String(
            token.googleSubject ?? token.sub ?? ""
          );
          sessionUser.emailVerifiedClaim =
            token.emailVerifiedClaim !== false;
        }
        return session;
      },
    },
  };
}
