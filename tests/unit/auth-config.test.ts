import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildAuthConfig,
  getSafeAuthDiagnostics,
  isGoogleOAuthConfigured,
  isLocalDevAuthEnabled,
} from "@/lib/auth/config";

const ORIG_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIG_ENV };
});

function hasProviderId(providers: ReturnType<typeof buildAuthConfig>["providers"], id: string): boolean {
  return providers.some((p) => typeof p === "object" && p !== null && "id" in p && p.id === id);
}

describe("Auth.js production OAuth configuration & security", () => {
  it("reads AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET dynamically at request time (even with quotes)", () => {
    delete process.env.AUTH_GOOGLE_ID;
    delete process.env.AUTH_GOOGLE_SECRET;
    expect(isGoogleOAuthConfigured()).toBe(false);
    expect(hasProviderId(buildAuthConfig().providers, "google")).toBe(false);

    // Mutate env AFTER module import to prove lazy evaluation works
    process.env.AUTH_GOOGLE_ID = ' "123456-test.apps.googleusercontent.com" ';
    process.env.AUTH_GOOGLE_SECRET = '"GOCSPX-test-secret"';

    expect(isGoogleOAuthConfigured()).toBe(true);
    const config = buildAuthConfig();
    expect(hasProviderId(config.providers, "google")).toBe(true);
  });

  it("blocks TRACO_DEV_MODE from enabling local dev auth or fallback secret in production", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    process.env.TRACO_DEV_MODE = "true";
    delete process.env.AUTH_SECRET;
    delete process.env.NEXTAUTH_SECRET;

    expect(isLocalDevAuthEnabled()).toBe(false);
    const config = buildAuthConfig();
    expect(hasProviderId(config.providers, "local-dev")).toBe(false);
    expect(config.secret).toBeUndefined();
  });

  it("enforces verified Google email and ALLOWED_EMAIL in signIn callback", async () => {
    process.env.AUTH_GOOGLE_ID = "client-id-123";
    process.env.AUTH_GOOGLE_SECRET = "client-secret-123";
    process.env.ALLOWED_EMAIL = "owner@gmail.com";

    const config = buildAuthConfig();
    const signIn = config.callbacks?.signIn;
    expect(signIn).toBeDefined();

    // Unverified Google email rejected
    await expect(
      signIn!({
        user: { id: "1", email: "owner@gmail.com" },
        account: { provider: "google", type: "oauth", providerAccountId: "1" },
        profile: { email: "owner@gmail.com", email_verified: false },
      })
    ).resolves.toBe(false);

    // Unauthorized email rejected
    await expect(
      signIn!({
        user: { id: "2", email: "intruder@gmail.com" },
        account: { provider: "google", type: "oauth", providerAccountId: "2" },
        profile: { email: "intruder@gmail.com", email_verified: true },
      })
    ).resolves.toBe(false);

    // Verified authorized email allowed (case-insensitive)
    await expect(
      signIn!({
        user: { id: "3", email: "Owner@gmail.com" },
        account: { provider: "google", type: "oauth", providerAccountId: "3" },
        profile: { email: "Owner@gmail.com", email_verified: true },
      })
    ).resolves.toBe(true);
  });

  it("reports only boolean presence flags in diagnostics without exposing secret values", () => {
    process.env.AUTH_GOOGLE_ID = "secret-client-id-value";
    process.env.AUTH_GOOGLE_SECRET = "secret-client-secret-value";
    process.env.AUTH_SECRET = "super-secret-auth-key-value";
    process.env.ALLOWED_EMAIL = "owner@gmail.com";

    const diag = getSafeAuthDiagnostics();
    const serialized = JSON.stringify(diag);

    expect(diag.google_oauth_configured).toBe(true);
    expect(diag.has_auth_secret).toBe(true);
    expect(diag.has_allowed_email).toBe(true);
    expect(serialized).not.toContain("secret-client-id-value");
    expect(serialized).not.toContain("secret-client-secret-value");
    expect(serialized).not.toContain("super-secret-auth-key-value");
    expect(serialized).not.toContain("owner@gmail.com");
  });

  it("forces dynamic Node.js rendering on /login and /api/auth/[...nextauth]", () => {
    const loginSource = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "(auth)", "login", "page.tsx"),
      "utf8"
    );
    const routeSource = fs.readFileSync(
      path.join(
        process.cwd(),
        "src",
        "app",
        "api",
        "auth",
        "[...nextauth]",
        "route.ts"
      ),
      "utf8"
    );
    expect(loginSource).toContain('export const dynamic = "force-dynamic"');
    expect(loginSource).toContain('export const runtime = "nodejs"');
    expect(routeSource).toContain('export const dynamic = "force-dynamic"');
    expect(routeSource).toContain('export const runtime = "nodejs"');
  });
});
