import { z } from "zod";
import { getRealEnvValue } from "@/lib/utils/env";

if (typeof window !== "undefined") {
  throw new Error("Server environment configuration must never be imported in client bundles.");
}

/**
 * Normalizes PEM private keys from either:
 * - single-line escaped `\n` or `\\n` strings (`.env` / Vercel single-line input)
 * - multiline PEM values with LF or CRLF line endings
 */
export function normalizePrivateKey(raw: string | undefined): string | undefined {
  const real = getRealEnvValue(raw);
  if (!real) return undefined;
  return real
    .replace(/\\+r\\+n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\\+n/g, "\n")
    .trim();
}

export const AuthEnvSchema = z.object({
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z
    .string()
    .regex(
      /^pk_(test|live)_\S{10,}$/,
      "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is invalid or missing"
    ),
  CLERK_SECRET_KEY: z
    .string()
    .regex(
      /^sk_(test|live)_\S{10,}$/,
      "CLERK_SECRET_KEY is invalid or missing"
    ),
  ALLOWED_EMAIL: z.string().email("ALLOWED_EMAIL must be a valid email address"),
});

export const SheetsReadEnvSchema = z.object({
  GOOGLE_SHEET_ID: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{10,}$/, "GOOGLE_SHEET_ID format is invalid"),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z
    .string()
    .email("GOOGLE_SERVICE_ACCOUNT_EMAIL must be a valid email"),
  GOOGLE_PRIVATE_KEY: z
    .string()
    .refine(
      (val) =>
        val.includes("-----BEGIN PRIVATE KEY-----") &&
        val.includes("-----END PRIVATE KEY-----"),
      "GOOGLE_PRIVATE_KEY must be a valid PEM private key"
    ),
});

export const AppsScriptEnvSchema = z.object({
  APPS_SCRIPT_URL: z
    .string()
    .url("APPS_SCRIPT_URL must be a valid URL")
    .refine((u) => u.startsWith("https://"), "APPS_SCRIPT_URL must use HTTPS"),
  APPS_SCRIPT_SIGNING_SECRET: z
    .string()
    .min(16, "APPS_SCRIPT_SIGNING_SECRET must be at least 16 characters"),
});

export const ProductionEnvSchema = AuthEnvSchema.merge(SheetsReadEnvSchema).merge(
  AppsScriptEnvSchema
);

export type ProductionEnv = z.infer<typeof ProductionEnvSchema>;
export type SheetsReadEnv = z.infer<typeof SheetsReadEnvSchema>;
export type AppsScriptEnv = z.infer<typeof AppsScriptEnvSchema>;

const DATABASE_ENV_KEYS = [
  "GOOGLE_SHEET_ID",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_PRIVATE_KEY",
  "APPS_SCRIPT_URL",
  "APPS_SCRIPT_SIGNING_SECRET",
] as const;

type EnvKey = keyof ProductionEnv;

function readRawEnvObject(env: NodeJS.ProcessEnv = process.env) {
  return {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: getRealEnvValue(
      env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
    ),
    CLERK_SECRET_KEY: getRealEnvValue(env.CLERK_SECRET_KEY),
    ALLOWED_EMAIL: getRealEnvValue(env.ALLOWED_EMAIL)?.toLowerCase(),
    GOOGLE_SHEET_ID: getRealEnvValue(env.GOOGLE_SHEET_ID),
    GOOGLE_SERVICE_ACCOUNT_EMAIL: getRealEnvValue(env.GOOGLE_SERVICE_ACCOUNT_EMAIL),
    GOOGLE_PRIVATE_KEY: normalizePrivateKey(env.GOOGLE_PRIVATE_KEY),
    APPS_SCRIPT_URL: getRealEnvValue(env.APPS_SCRIPT_URL),
    APPS_SCRIPT_SIGNING_SECRET: getRealEnvValue(env.APPS_SCRIPT_SIGNING_SECRET),
  };
}

function formatZodEnvError(prefix: string, err: z.ZodError): Error {
  // Include only variable names & schema messages, never raw values
  const details = err.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  return new Error(`${prefix}: ${details}`);
}

export function getValidatedSheetsReadEnv(
  env: NodeJS.ProcessEnv = process.env
): SheetsReadEnv {
  const parsed = SheetsReadEnvSchema.safeParse(readRawEnvObject(env));
  if (!parsed.success) {
    throw formatZodEnvError("Invalid Google Sheets configuration", parsed.error);
  }
  return parsed.data;
}

export function getValidatedAppsScriptEnv(
  env: NodeJS.ProcessEnv = process.env
): AppsScriptEnv {
  const parsed = AppsScriptEnvSchema.safeParse(readRawEnvObject(env));
  if (!parsed.success) {
    throw formatZodEnvError("Invalid Apps Script gateway configuration", parsed.error);
  }
  return parsed.data;
}

export function getValidatedProductionEnv(
  env: NodeJS.ProcessEnv = process.env
): ProductionEnv {
  const parsed = ProductionEnvSchema.safeParse(readRawEnvObject(env));
  if (!parsed.success) {
    throw formatZodEnvError("Invalid TRACO production environment", parsed.error);
  }
  return parsed.data;
}

export interface EnvKeyIssue {
  status: "missing" | "invalid";
  message: string;
}

export interface SafeEnvDiagnostics {
  auth_ready: boolean;
  allowed_email_configured: boolean;
  sheets_read_ready: boolean;
  apps_script_ready: boolean;
  full_production_ready: boolean;
  missing_keys: string[];
  invalid_keys: string[];
  invalid_or_missing_keys: string[];
  database_missing_keys: string[];
  database_invalid_keys: string[];
  key_issues: Record<string, EnvKeyIssue>;
}

export function getSafeEnvDiagnostics(
  env: NodeJS.ProcessEnv = process.env
): SafeEnvDiagnostics {
  const raw = readRawEnvObject(env);
  const authRes = AuthEnvSchema.safeParse(raw);
  const sheetsRes = SheetsReadEnvSchema.safeParse(raw);
  const scriptRes = AppsScriptEnvSchema.safeParse(raw);
  const fullRes = ProductionEnvSchema.safeParse(raw);

  const missingKeys: string[] = [];
  const invalidKeys: string[] = [];
  const keyIssues: Record<string, EnvKeyIssue> = {};

  if (!fullRes.success) {
    for (const issue of fullRes.error.issues) {
      const key = String(issue.path[0] ?? "unknown") as EnvKey;
      if (keyIssues[key]) continue;
      const rawValue = raw[key];
      const status: "missing" | "invalid" = rawValue === undefined ? "missing" : "invalid";
      if (status === "missing") {
        missingKeys.push(key);
      } else {
        invalidKeys.push(key);
      }
      keyIssues[key] = {
        status,
        message:
          status === "missing"
            ? `${key} is missing or still set to a placeholder`
            : issue.message,
      };
    }
  }

  const dbSet = new Set<string>(DATABASE_ENV_KEYS);
  const databaseMissingKeys = missingKeys.filter((k) => dbSet.has(k));
  const databaseInvalidKeys = invalidKeys.filter((k) => dbSet.has(k));

  return {
    auth_ready: authRes.success,
    allowed_email_configured: Boolean(raw.ALLOWED_EMAIL),
    sheets_read_ready: sheetsRes.success,
    apps_script_ready: scriptRes.success,
    full_production_ready: fullRes.success,
    missing_keys: missingKeys,
    invalid_keys: invalidKeys,
    invalid_or_missing_keys: [...missingKeys, ...invalidKeys],
    database_missing_keys: databaseMissingKeys,
    database_invalid_keys: databaseInvalidKeys,
    key_issues: keyIssues,
  };
}

export function formatDatabaseConfigDiagnosticMessage(
  diag: SafeEnvDiagnostics
): string {
  const parts: string[] = [];
  if (diag.database_missing_keys.length > 0) {
    parts.push(`Missing: ${diag.database_missing_keys.join(", ")}`);
  }
  if (diag.database_invalid_keys.length > 0) {
    parts.push(`Invalid format: ${diag.database_invalid_keys.join(", ")}`);
  }
  if (parts.length === 0) {
    return "Database configuration is ready.";
  }
  return `Google Sheets / Apps Script configuration incomplete. ${parts.join(". ")}.`;
}
