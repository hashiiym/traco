import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const clerkAuthMock = vi.fn();
const currentUserMock = vi.fn();

vi.mock("@clerk/nextjs/server", () => ({
  auth: (...args: unknown[]) => clerkAuthMock(...args),
  currentUser: (...args: unknown[]) => currentUserMock(...args),
  clerkMiddleware: () => () => new Response(null, { status: 200 }),
  createRouteMatcher: () => () => false,
}));

const repoOverride: { repo: unknown } = { repo: null };
vi.mock("@/lib/repositories", () => ({
  getRepository: () => {
    if (!repoOverride.repo) {
      throw new Error("Google Sheets and Apps Script credentials must be configured in production.");
    }
    return repoOverride.repo;
  },
  isGoogleSheetsConfigured: () => false,
}));

import {
  authorizeAccountAccess,
  getNormalizedAllowedEmail,
  getSafeAuthDiagnostics,
  hasClerkKeyModeMismatch,
  isClerkConfigured,
  isLocalDevAuthEnabled,
} from "@/lib/auth/config";
import { resolveAuthenticatedIdentity } from "@/lib/auth/auth";
import {
  AppsScriptGatewayError,
  DatabaseConnectivityError,
  ForbiddenAccountError,
  getAuthenticatedContext,
  MissingConfigurationError,
  UnauthorizedError,
  UserInitializationError,
} from "@/lib/auth/session";
import { LocalJsonRepository } from "@/lib/repositories/local-repository";
import { TracoService } from "@/lib/repositories/service";
import { handleApiError } from "@/lib/security/api-utils";
import type { TracoRepository } from "@/lib/repositories/types";

const ORIG_ENV = { ...process.env };

function setValidClerkEnv() {
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_test_valid_clerk_key_12345";
  process.env.CLERK_SECRET_KEY = "sk_test_valid_clerk_secret_12345";
  process.env.ALLOWED_EMAIL = "owner@gmail.com";
}

afterEach(() => {
  process.env = { ...ORIG_ENV };
  repoOverride.repo = null;
  clerkAuthMock.mockReset();
  currentUserMock.mockReset();
  vi.restoreAllMocks();
});

describe("Clerk authentication, authorization & identity migration", () => {
  it("validates Clerk configuration dynamically and detects test/live key mismatches", () => {
    delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
    delete process.env.CLERK_SECRET_KEY;
    expect(isClerkConfigured()).toBe(false);

    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = ' "pk_test_valid_clerk_key_12345" ';
    process.env.CLERK_SECRET_KEY = '"sk_live_mismatched_clerk_secret_12345"';
    expect(hasClerkKeyModeMismatch()).toBe(true);
    expect(isClerkConfigured()).toBe(false);

    process.env.CLERK_SECRET_KEY = '"sk_test_valid_clerk_secret_12345"';
    expect(hasClerkKeyModeMismatch()).toBe(false);
    expect(isClerkConfigured()).toBe(true);
  });

  it("blocks TRACO_DEV_MODE in production and on Vercel regardless of key presence", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    process.env.TRACO_DEV_MODE = "true";
    delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
    delete process.env.CLERK_SECRET_KEY;

    expect(isLocalDevAuthEnabled()).toBe(false);
  });

  it("normalizes ALLOWED_EMAIL and fails closed on missing/invalid/unverified/mismatched identities", () => {
    process.env.ALLOWED_EMAIL = ' "Owner.Name@Gmail.COM" ';
    expect(getNormalizedAllowedEmail()).toBe("owner.name@gmail.com");

    expect(
      authorizeAccountAccess({
        email: "  owner.name@gmail.com ",
        emailVerified: true,
        provider: "clerk",
      })
    ).toEqual({ authorized: true, normalizedEmail: "owner.name@gmail.com" });

    expect(
      authorizeAccountAccess({
        email: "   ",
        emailVerified: true,
        provider: "clerk",
      })
    ).toEqual({ authorized: false, reason: "MISSING_EMAIL" });

    expect(
      authorizeAccountAccess({
        email: "owner.name@gmail.com",
        emailVerified: false,
        provider: "clerk",
      })
    ).toEqual({ authorized: false, reason: "EMAIL_NOT_VERIFIED" });

    expect(
      authorizeAccountAccess({
        email: "intruder@gmail.com",
        emailVerified: true,
        provider: "clerk",
      })
    ).toEqual({ authorized: false, reason: "ALLOWED_EMAIL_MISMATCH" });

    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.ALLOWED_EMAIL;
    expect(
      authorizeAccountAccess({
        email: "owner.name@gmail.com",
        emailVerified: true,
        provider: "clerk",
      })
    ).toEqual({ authorized: false, reason: "ALLOWED_EMAIL_NOT_CONFIGURED" });
  });

  it("rejects unauthenticated, expired, unverified, and unauthorized Clerk sessions with 401/403", async () => {
    setValidClerkEnv();

    // Unauthenticated -> UnauthorizedError -> 401
    clerkAuthMock.mockResolvedValue({ userId: null });
    await expect(resolveAuthenticatedIdentity()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(handleApiError(new UnauthorizedError()).status).toBe(401);

    // Expired/missing Clerk user -> UnauthorizedError -> 401
    clerkAuthMock.mockResolvedValue({ userId: "user_123" });
    currentUserMock.mockResolvedValue(null);
    await expect(resolveAuthenticatedIdentity()).rejects.toBeInstanceOf(UnauthorizedError);

    // Unverified email -> ForbiddenAccountError -> 403
    currentUserMock.mockResolvedValue({
      id: "user_123",
      primaryEmailAddressId: "em_1",
      emailAddresses: [
        {
          id: "em_1",
          emailAddress: "owner@gmail.com",
          verification: { status: "unverified" },
        },
      ],
      externalAccounts: [],
      firstName: "Owner",
      lastName: "",
      fullName: "Owner",
    });
    const unverifiedErr = await resolveAuthenticatedIdentity().catch((e) => e);
    expect(unverifiedErr).toBeInstanceOf(ForbiddenAccountError);
    expect(handleApiError(unverifiedErr).status).toBe(403);

    // Unauthorized email mismatch -> ForbiddenAccountError -> 403 + safe log
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    currentUserMock.mockResolvedValue({
      id: "user_999",
      primaryEmailAddressId: "em_2",
      emailAddresses: [
        {
          id: "em_2",
          emailAddress: "other@gmail.com",
          verification: { status: "verified" },
        },
      ],
      externalAccounts: [],
      firstName: "Other",
      lastName: "",
      fullName: "Other",
    });
    await expect(resolveAuthenticatedIdentity()).rejects.toBeInstanceOf(
      ForbiddenAccountError
    );
    const logged = warnSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("ALLOWED_EMAIL_MISMATCH");
    expect(logged).not.toContain("other@gmail.com");
    expect(logged).not.toContain("sk_test_valid_clerk_secret_12345");
  });

  it("preserves existing user_id, google_subject, wallets, and onboarding state on Clerk migration and rejects conflicts", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "traco-clerk-mig-"));
    const dbPath = path.join(tmpDir, "db.json");
    const repo = new LocalJsonRepository(dbPath);
    const service = new TracoService(repo);

    // 1. Seed existing pre-Clerk Auth.js user + completed onboarding + wallet
    const legacyUser = await service.ensureUser({
      google_subject: "google-sub-111222",
      email: "owner@gmail.com",
      display_name: "Legacy Owner",
    });
    await service.completeOnboarding(legacyUser.user_id, {
      operation_id: "onboard_legacy_1",
      display_name: "Legacy Owner",
      opening_balance_at: "2026-12-01T00:00:00.000Z",
      cash_wallet_name: "Cash in hand",
      cash_opening_balance_paise: 50000,
      bank_wallets: [
        {
          name: "Primary Bank",
          type: "bank",
          bank_name: "SBI",
          masked_identifier: "1234",
          opening_balance_paise: 250000,
        },
      ],
      existing_debts: [],
    });

    const beforeSnapshot = await service.getSnapshot();
    const beforeCategoriesCount = beforeSnapshot.categories.length;

    // 2. Link Clerk identity to existing user without altering user_id, google_subject, wallets, or categories
    const migratedUser = await service.ensureClerkUserIdentity({
      clerk_user_id: "user_clerk_abc123",
      email: "OWNER@gmail.com",
      display_name: "Legacy Owner",
      google_subject: "google-sub-111222",
    });

    expect(migratedUser.user_id).toBe(legacyUser.user_id);
    expect(migratedUser.google_subject).toBe("google-sub-111222");

    const afterSnapshot = await service.getSnapshot();
    expect(afterSnapshot.users).toHaveLength(1);
    expect(afterSnapshot.categories).toHaveLength(beforeCategoriesCount);
    expect(afterSnapshot.wallets).toHaveLength(2);
    expect(
      afterSnapshot.settings.some(
        (s) =>
          s.user_id === legacyUser.user_id &&
          s.setting_key === "clerk_user_id" &&
          s.setting_value === "user_clerk_abc123"
      )
    ).toBe(true);
    expect(
      afterSnapshot.settings.some(
        (s) =>
          s.user_id === legacyUser.user_id &&
          s.setting_key === "onboarding_completed" &&
          s.setting_value === "true"
      )
    ).toBe(true);

    // 3. Reject conflicting Clerk user ID claiming same existing Traco user
    await expect(
      service.ensureClerkUserIdentity({
        clerk_user_id: "user_clerk_different",
        email: "owner@gmail.com",
        display_name: "Intruder",
        google_subject: "",
      })
    ).rejects.toThrow(/already linked to a different Clerk identity/i);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("classifies Sheets, Apps Script, and missing-config failures separately from AccessDenied (503, never 403)", async () => {
    setValidClerkEnv();
    clerkAuthMock.mockResolvedValue({ userId: "user_ok" });
    currentUserMock.mockResolvedValue({
      id: "user_ok",
      primaryEmailAddressId: "em_ok",
      emailAddresses: [
        {
          id: "em_ok",
          emailAddress: "owner@gmail.com",
          verification: { status: "verified" },
        },
      ],
      externalAccounts: [
        {
          provider: "oauth_google",
          emailAddress: "owner@gmail.com",
          providerUserId: "google-sub-ok",
          verification: { status: "verified" },
        },
      ],
      firstName: "Owner",
      lastName: "",
      fullName: "Owner",
    });

    // Missing production sheets config
    repoOverride.repo = null;
    await expect(getAuthenticatedContext()).rejects.toBeInstanceOf(
      MissingConfigurationError
    );

    // Google Sheets read failure -> DatabaseConnectivityError (HTTP 503)
    const failingSheetsRepo: TracoRepository = {
      mode: "google_sheets",
      getSnapshot: async () => {
        throw new Error("Google Sheets API error (503): unavailable");
      },
      commitMutation: async () => ({ status: "committed" }),
    };
    repoOverride.repo = failingSheetsRepo;
    const dbErr = await getAuthenticatedContext().catch((e) => e);
    expect(dbErr).toBeInstanceOf(DatabaseConnectivityError);
    expect(handleApiError(dbErr).status).toBe(503);

    // Apps Script failure on user bootstrap -> AppsScriptGatewayError (HTTP 503)
    const failingScriptRepo: TracoRepository = {
      mode: "google_sheets",
      getSnapshot: async () => ({
        users: [],
        wallets: [],
        transactions: [],
        ledgerEntries: [],
        contacts: [],
        debts: [],
        settlements: [],
        categories: [],
        budgets: [],
        importBatches: [],
        merchantRules: [],
        reconciliations: [],
        auditLogs: [],
        settings: [],
        savingsTargets: [],
        savingsGoals: [],
        goalAllocations: [],
        wishlist: [],
      }),
      commitMutation: async () => {
        throw new Error("Apps Script write gateway rejected: timeout");
      },
    };
    repoOverride.repo = failingScriptRepo;
    const scriptErr = await getAuthenticatedContext().catch((e) => e);
    expect(scriptErr).toBeInstanceOf(AppsScriptGatewayError);
    expect(handleApiError(scriptErr).status).toBe(503);

    // Identity conflict -> UserInitializationError (HTTP 503)
    const conflictRepo: TracoRepository = {
      mode: "google_sheets",
      getSnapshot: async () => ({
        users: [
          {
            user_id: "u1",
            google_subject: "sub_1",
            email: "owner@gmail.com",
            display_name: "Owner",
            currency: "INR",
            timezone: "Asia/Kolkata",
            created_at: "2026-01-01T00:00:00.000Z",
            status: "active",
          },
        ],
        wallets: [],
        transactions: [],
        ledgerEntries: [],
        contacts: [],
        debts: [],
        settlements: [],
        categories: [],
        budgets: [],
        importBatches: [],
        merchantRules: [],
        reconciliations: [],
        auditLogs: [],
        settings: [
          {
            user_id: "u1",
            setting_key: "clerk_user_id",
            setting_value: "user_other_clerk",
            updated_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        savingsTargets: [],
        savingsGoals: [],
        goalAllocations: [],
        wishlist: [],
      }),
      commitMutation: async () => ({ status: "committed" }),
    };
    repoOverride.repo = conflictRepo;
    const initErr = await getAuthenticatedContext().catch((e) => e);
    expect(initErr).toBeInstanceOf(UserInitializationError);
    expect(handleApiError(initErr).status).toBe(503);
  });

  it("reports safe Clerk diagnostics without secrets and removes all next-auth dependencies", () => {
    setValidClerkEnv();
    const diag = getSafeAuthDiagnostics();
    const serialized = JSON.stringify(diag);

    expect(diag.auth_provider).toBe("clerk");
    expect(diag.publishable_key_configured).toBe(true);
    expect(diag.secret_key_configured).toBe(true);
    expect(diag.allowed_email_configured).toBe(true);
    expect(serialized).not.toContain("sk_test_valid_clerk_secret_12345");
    expect(serialized).not.toContain("owner@gmail.com");

    const pkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    ) as { dependencies: Record<string, string> };
    expect(pkg.dependencies["@clerk/nextjs"]).toBeDefined();
    expect(pkg.dependencies["next-auth"]).toBeUndefined();
    expect(
      fs.existsSync(path.join(process.cwd(), "src", "proxy.ts"))
    ).toBe(true);
    expect(
      fs.existsSync(path.join(process.cwd(), "src", "app", "api", "auth", "[...nextauth]", "route.ts"))
    ).toBe(false);
    expect(
      fs.existsSync(path.join(process.cwd(), "src", "app", "(auth)", "login", "[[...login]]", "page.tsx"))
    ).toBe(true);
    expect(
      fs.existsSync(path.join(process.cwd(), "src", "app", "(auth)", "sign-up", "[[...sign-up]]", "page.tsx"))
    ).toBe(true);

    // Check same-origin/API helper contract still works with NextRequest import
    const req = new NextRequest("http://localhost:3000/api/health/auth");
    expect(req.nextUrl.pathname).toBe("/api/health/auth");
  });
});
