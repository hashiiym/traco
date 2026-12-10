import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  authorizeAccountAccess,
  buildAuthConfig,
  getNormalizedAllowedEmail,
  getSafeAuthDiagnostics,
  isGoogleOAuthConfigured,
  isLocalDevAuthEnabled,
} from "@/lib/auth/config";

const ORIG_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIG_ENV };
  vi.restoreAllMocks();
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

  it("normalizes ALLOWED_EMAIL and authenticated Google email consistently", () => {
    process.env.ALLOWED_EMAIL = ' "Owner.Name@Gmail.COM" ';
    expect(getNormalizedAllowedEmail()).toBe("owner.name@gmail.com");

    const decision = authorizeAccountAccess({
      email: "  owner.name@gmail.com  ",
      provider: "google",
      emailVerified: true,
    });
    expect(decision).toEqual({
      authorized: true,
      normalizedEmail: "owner.name@gmail.com",
    });
  });

  it("fails closed in production when ALLOWED_EMAIL is missing or invalid", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    process.env.AUTH_GOOGLE_ID = "client-id-123";
    process.env.AUTH_GOOGLE_SECRET = "client-secret-123";
    delete process.env.ALLOWED_EMAIL;

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(
      authorizeAccountAccess({
        email: "anyone@gmail.com",
        provider: "google",
        emailVerified: true,
      })
    ).toEqual({ authorized: false, reason: "ALLOWED_EMAIL_NOT_CONFIGURED" });

    const config = buildAuthConfig();
    await expect(
      config.callbacks!.signIn!({
        user: { id: "1", email: "anyone@gmail.com" },
        account: { provider: "google", type: "oauth", providerAccountId: "1" },
        profile: { email: "anyone@gmail.com", email_verified: true },
      })
    ).resolves.toBe(false);

    process.env.ALLOWED_EMAIL = "not-an-email";
    expect(
      authorizeAccountAccess({
        email: "anyone@gmail.com",
        provider: "google",
        emailVerified: true,
      })
    ).toEqual({ authorized: false, reason: "ALLOWED_EMAIL_NOT_CONFIGURED" });

    expect(warnSpy).toHaveBeenCalled();
    const logPayload = String(warnSpy.mock.calls[0]?.[0] ?? "");
    expect(logPayload).toContain("ALLOWED_EMAIL_NOT_CONFIGURED");
    expect(logPayload).not.toContain("anyone@gmail.com");
    expect(logPayload).not.toContain("client-secret-123");
  });

  it("returns safe diagnostic reason codes for missing, unverified, and mismatched emails", async () => {
    process.env.AUTH_GOOGLE_ID = "client-id-123";
    process.env.AUTH_GOOGLE_SECRET = "client-secret-123";
    process.env.ALLOWED_EMAIL = " 'Owner@gmail.com' ";

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(
      authorizeAccountAccess({
        email: "   ",
        provider: "google",
        emailVerified: true,
      })
    ).toEqual({ authorized: false, reason: "MISSING_EMAIL" });

    expect(
      authorizeAccountAccess({
        email: "owner@gmail.com",
        provider: "google",
        emailVerified: false,
      })
    ).toEqual({ authorized: false, reason: "EMAIL_NOT_VERIFIED" });

    expect(
      authorizeAccountAccess({
        email: "intruder@gmail.com",
        provider: "google",
        emailVerified: true,
      })
    ).toEqual({ authorized: false, reason: "ALLOWED_EMAIL_MISMATCH" });

    const config = buildAuthConfig();
    const signIn = config.callbacks?.signIn;
    expect(signIn).toBeDefined();

    await expect(
      signIn!({
        user: { id: "1", email: "owner@gmail.com" },
        account: { provider: "google", type: "oauth", providerAccountId: "1" },
        profile: { email: "owner@gmail.com", email_verified: false },
      })
    ).resolves.toBe(false);

    await expect(
      signIn!({
        user: { id: "2", email: "intruder@gmail.com" },
        account: { provider: "google", type: "oauth", providerAccountId: "2" },
        profile: { email: "intruder@gmail.com", email_verified: true },
      })
    ).resolves.toBe(false);

    await expect(
      signIn!({
        user: { id: "3", email: "  OWNER@GMAIL.COM " },
        account: { provider: "google", type: "oauth", providerAccountId: "3" },
        profile: { email: "  OWNER@GMAIL.COM ", email_verified: true },
      })
    ).resolves.toBe(true);

    // Ensure safe warnings never expose email addresses or secrets
    const allLogs = warnSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(allLogs).toContain("EMAIL_NOT_VERIFIED");
    expect(allLogs).toContain("ALLOWED_EMAIL_MISMATCH");
    expect(allLogs).not.toContain("owner@gmail.com");
    expect(allLogs).not.toContain("intruder@gmail.com");
    expect(allLogs).not.toContain("client-secret-123");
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
    expect(diag.has_valid_allowed_email).toBe(true);
    expect(serialized).not.toContain("secret-client-id-value");
    expect(serialized).not.toContain("secret-client-secret-value");
    expect(serialized).not.toContain("super-secret-auth-key-value");
    expect(serialized).not.toContain("owner@gmail.com");
  });

  it("forces dynamic Node.js rendering, loop-safe redirects, and failed login recovery UI", () => {
    const loginSource = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "(auth)", "login", "page.tsx"),
      "utf8"
    );
    const loginLoadingExists = fs.existsSync(
      path.join(process.cwd(), "src", "app", "(auth)", "login", "loading.tsx")
    );
    const loginCardSource = fs.readFileSync(
      path.join(process.cwd(), "src", "components", "auth", "login-card.tsx"),
      "utf8"
    );
    const dashboardLayoutSource = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "(dashboard)", "layout.tsx"),
      "utf8"
    );
    const sessionSource = fs.readFileSync(
      path.join(process.cwd(), "src", "lib", "auth", "session.ts"),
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
    expect(loginSource).toContain("!errorCode && hasSession && sessionDecision?.authorized");
    expect(loginLoadingExists).toBe(true);
    expect(loginCardSource).toContain("Try again");
    expect(loginCardSource).toContain("Switch Google account");
    expect(loginCardSource).toContain('prompt: "select_account"');
    expect(dashboardLayoutSource).toContain("ForbiddenAccountError");
    expect(sessionSource).toContain("authorizeAccountAccess");
    expect(routeSource).toContain('export const dynamic = "force-dynamic"');
    expect(routeSource).toContain('export const runtime = "nodejs"');
  });
});
