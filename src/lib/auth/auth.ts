import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import { getRealEnvValue } from "@/lib/utils/env";

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    getRealEnvValue(process.env.AUTH_GOOGLE_ID) &&
      getRealEnvValue(process.env.AUTH_GOOGLE_SECRET)
  );
}

export function isLocalDevAuthEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    (!isGoogleOAuthConfigured() || process.env.TRACO_DEV_MODE === "true")
  );
}

function getAuthSecret(): string | undefined {
  const realSecret = getRealEnvValue(process.env.AUTH_SECRET);
  if (realSecret) return realSecret;
  if (process.env.NODE_ENV !== "production" || process.env.TRACO_DEV_MODE === "true") {
    return "traco-local-development-only-secret-change-in-production";
  }
  return undefined;
}

const providers: Provider[] = [];

const googleClientId = getRealEnvValue(process.env.AUTH_GOOGLE_ID);
const googleClientSecret = getRealEnvValue(process.env.AUTH_GOOGLE_SECRET);

if (googleClientId && googleClientSecret) {
  providers.push(
    Google({
      clientId: googleClientId,
      clientSecret: googleClientSecret,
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
        const rawEmail = String(credentials?.email ?? "student@traco.local").trim().toLowerCase();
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

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: getAuthSecret(),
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
      const email = (user.email ?? (profile?.email as string | undefined) ?? "")
        .trim()
        .toLowerCase();
      if (!email) return false;

      if (account?.provider === "google") {
        const emailVerified = (profile as { email_verified?: boolean } | undefined)?.email_verified;
        if (emailVerified === false) return false;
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
});
