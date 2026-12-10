import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  formatDatabaseConfigDiagnosticMessage,
  getSafeEnvDiagnostics,
  getValidatedProductionEnv,
  normalizePrivateKey,
} from "@/lib/config/env";

const VALID_TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_dGVzdC1jbGVyay1wdWJsaXNoYWJsZS1rZXk$",
  CLERK_SECRET_KEY: "sk_test_test_clerk_secret_key_value_12345",
  ALLOWED_EMAIL: "student@gmail.com",
  GOOGLE_SHEET_ID: "1AbCdEfGhIjKlMnOpQrStUvWxYz123456789",
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "traco-sa@traco-project.iam.gserviceaccount.com",
  GOOGLE_PRIVATE_KEY:
    "-----BEGIN PRIVATE KEY-----\\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcw\\n-----END PRIVATE KEY-----\\n",
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbxTestDeployId/exec",
  APPS_SCRIPT_SIGNING_SECRET: "hmac-signing-secret-at-least-16-chars",
};

describe("Zod server environment validation (Clerk + Sheets)", () => {
  it("accepts a complete valid production environment", () => {
    const validated = getValidatedProductionEnv(VALID_TEST_ENV);
    expect(validated.ALLOWED_EMAIL).toBe("student@gmail.com");
    expect(validated.GOOGLE_PRIVATE_KEY).toContain("\n");

    const diag = getSafeEnvDiagnostics(VALID_TEST_ENV);
    expect(diag.full_production_ready).toBe(true);
    expect(diag.invalid_or_missing_keys).toEqual([]);
  });

  it("rejects placeholders, insecure URLs, and invalid Clerk keys without leaking values", () => {
    const secretVal = "not-a-valid-clerk-secret";
    const badEnv: NodeJS.ProcessEnv = {
      ...VALID_TEST_ENV,
      CLERK_SECRET_KEY: secretVal,
      APPS_SCRIPT_URL: "http://insecure.example.com/exec",
      ALLOWED_EMAIL: "you@example.com",
    };

    let thrownMessage = "";
    try {
      getValidatedProductionEnv(badEnv);
    } catch (err) {
      thrownMessage = err instanceof Error ? err.message : "";
    }

    expect(thrownMessage).toContain("CLERK_SECRET_KEY");
    expect(thrownMessage).toContain("APPS_SCRIPT_URL");
    expect(thrownMessage).toContain("ALLOWED_EMAIL");
    expect(thrownMessage).not.toContain(secretVal);
    expect(thrownMessage).not.toContain("hmac-signing-secret-at-least-16-chars");
  });

  it("distinguishes missing keys from invalid-format keys and supports both escaped and multiline PEM keys", () => {
    const escapedPem =
      '"-----BEGIN PRIVATE KEY-----\\\\nABC123\\\\n-----END PRIVATE KEY-----\\\\n"';
    const multilinePem =
      "-----BEGIN PRIVATE KEY-----\r\nABC123\r\n-----END PRIVATE KEY-----";

    expect(normalizePrivateKey(escapedPem)).toBe(
      "-----BEGIN PRIVATE KEY-----\nABC123\n-----END PRIVATE KEY-----"
    );
    expect(normalizePrivateKey(multilinePem)).toBe(
      "-----BEGIN PRIVATE KEY-----\nABC123\n-----END PRIVATE KEY-----"
    );

    const mixedEnv: NodeJS.ProcessEnv = {
      ...VALID_TEST_ENV,
      GOOGLE_SHEET_ID: "short", // invalid format
      APPS_SCRIPT_URL: undefined, // missing
      APPS_SCRIPT_SIGNING_SECRET: "too-short", // invalid format
    };

    const diag = getSafeEnvDiagnostics(mixedEnv);
    expect(diag.sheets_read_ready).toBe(false);
    expect(diag.apps_script_ready).toBe(false);
    expect(diag.missing_keys).toEqual(["APPS_SCRIPT_URL"]);
    expect(diag.invalid_keys).toEqual([
      "GOOGLE_SHEET_ID",
      "APPS_SCRIPT_SIGNING_SECRET",
    ]);
    expect(diag.invalid_or_missing_keys).toEqual([
      "APPS_SCRIPT_URL",
      "GOOGLE_SHEET_ID",
      "APPS_SCRIPT_SIGNING_SECRET",
    ]);

    const msg = formatDatabaseConfigDiagnosticMessage(diag);
    expect(msg).toContain("Missing: APPS_SCRIPT_URL");
    expect(msg).toContain("Invalid format: GOOGLE_SHEET_ID, APPS_SCRIPT_SIGNING_SECRET");
    expect(msg).not.toContain("too-short");

    const healthRouteSource = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "api", "health", "db", "route.ts"),
      "utf8"
    );
    expect(healthRouteSource).toContain("resolveAuthenticatedIdentity");
    expect(healthRouteSource).not.toContain("getAuthenticatedContext");
  });

  it("ensures no client code accesses server-only env vars or defines NEXT_PUBLIC secret vars", () => {
    const clientDirs = [
      path.join(process.cwd(), "src", "components"),
      path.join(process.cwd(), "src", "app", "(auth)"),
      path.join(process.cwd(), "src", "app", "(dashboard)"),
    ];
    const forbiddenPatterns = [
      /process\.env\.GOOGLE_PRIVATE_KEY/,
      /process\.env\.GOOGLE_SERVICE_ACCOUNT_EMAIL/,
      /process\.env\.APPS_SCRIPT_SIGNING_SECRET/,
      /process\.env\.APPS_SCRIPT_URL/,
      /process\.env\.CLERK_SECRET_KEY/,
      /NEXT_PUBLIC_GOOGLE_PRIVATE_KEY/,
      /NEXT_PUBLIC_APPS_SCRIPT/,
      /NEXT_PUBLIC_CLERK_SECRET_KEY/,
      /@\/lib\/config\/env/,
    ];

    const walk = (dir: string): string[] => {
      if (!fs.existsSync(dir)) return [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walk(full));
        else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
          files.push(full);
        }
      }
      return files;
    };

    for (const dir of clientDirs) {
      for (const file of walk(dir)) {
        const content = fs.readFileSync(file, "utf8");
        for (const pattern of forbiddenPatterns) {
          expect(content).not.toMatch(pattern);
        }
      }
    }
  });
});
