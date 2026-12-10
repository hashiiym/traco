import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import { getFirstRealEnvValue, getRealEnvValue } from "@/lib/utils/env";

if (typeof window !== "undefined") {
  throw new Error("Auth configuration must never be imported in browser bundles.");
}

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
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

  return {
    google_oauth_configured: Boolean(clientId && clientSecret),
    has_auth_google_id: Boolean(clientId),
    has_auth_google_secret: Boolean(clientSecret),
    has_auth_secret: hasSecret,
    has_allowed_email: hasAllowedEmail,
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
          const rawEmail = String(credentials?.email ?? "student@traco.local")
            .trim()
            .toLowerCase();
          const allowed = getRealEnvValue(process.env.ALLOWED_EMAIL)?.toLowerCase();
          if (allowed && rawEmail !== allowed) {
            return null;
          }
          return {
            id: `dev_${rawEmail}`,
            email: rawEmail,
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
        const email = (
          (profile?.email as string | undefined) ??
          user.email ??
          ""
        )
          .trim()
          .toLowerCase();
        if (!email) return false;

        if (account?.provider === "google") {
          const googleProfile = profile as { email_verified?: boolean } | undefined;
          // Require explicitly verified Google email before authorizing session
          if (googleProfile?.email_verified !== true) {
            return false;
          }
        }

        const allowedEmail = getRealEnvValue(process.env.ALLOWED_EMAIL)?.toLowerCase();
        if (allowedEmail && email !== allowedEmail) {
          return false;
        }

        return true;
      },
      async jwt({ token, user, account, profile }) {
        if (user) {
          token.email = user.email;
          token.name = user.name;
        }
        if (account?.provider === "google" && profile?.sub) {
          token.googleSubject = String(profile.sub);
        } else if (!token.googleSubject && token.sub) {
          token.googleSubject = String(token.sub);
        }
        return token;
      },
      async session({ session, token }) {
        if (session.user) {
          session.user.email = String(token.email ?? session.user.email ?? "");
          session.user.name = String(token.name ?? session.user.name ?? "Traco User");
          (session.user as { googleSubject?: string }).googleSubject = String(
            token.googleSubject ?? token.sub ?? ""
          );
        }
        return session;
      },
    },
  };
}
