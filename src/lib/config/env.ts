import { z } from "zod";
import { getRealEnvValue } from "@/lib/utils/env";

if (typeof window !== "undefined") {
  throw new Error("Server environment configuration must never be imported in client bundles.");
}

const normalizePrivateKey = (raw: string | undefined): string | undefined => {
  const real = getRealEnvValue(raw);
  if (!real) return undefined;
  return real.replace(/\\n/g, "\n");
};

export const AuthEnvSchema = z.object({
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  AUTH_GOOGLE_ID: z.string().min(10, "AUTH_GOOGLE_ID is invalid or missing"),
  AUTH_GOOGLE_SECRET: z.string().min(8, "AUTH_GOOGLE_SECRET is invalid or missing"),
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

function readRawEnvObject(env: NodeJS.ProcessEnv = process.env) {
  return {
    AUTH_SECRET:
      getRealEnvValue(env.AUTH_SECRET) ?? getRealEnvValue(env.NEXTAUTH_SECRET),
    AUTH_GOOGLE_ID:
      getRealEnvValue(env.AUTH_GOOGLE_ID) ?? getRealEnvValue(env.GOOGLE_CLIENT_ID),
    AUTH_GOOGLE_SECRET:
      getRealEnvValue(env.AUTH_GOOGLE_SECRET) ??
      getRealEnvValue(env.GOOGLE_CLIENT_SECRET),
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

export interface SafeEnvDiagnostics {
  auth_ready: boolean;
  allowed_email_configured: boolean;
  sheets_read_ready: boolean;
  apps_script_ready: boolean;
  full_production_ready: boolean;
  invalid_or_missing_keys: string[];
}

export function getSafeEnvDiagnostics(
  env: NodeJS.ProcessEnv = process.env
): SafeEnvDiagnostics {
  const raw = readRawEnvObject(env);
  const authRes = AuthEnvSchema.safeParse(raw);
  const sheetsRes = SheetsReadEnvSchema.safeParse(raw);
  const scriptRes = AppsScriptEnvSchema.safeParse(raw);
  const fullRes = ProductionEnvSchema.safeParse(raw);

  const invalidKeys = fullRes.success
    ? []
    : Array.from(new Set(fullRes.error.issues.map((i) => String(i.path[0] ?? "unknown"))));

  return {
    auth_ready: authRes.success,
    allowed_email_configured: Boolean(raw.ALLOWED_EMAIL),
    sheets_read_ready: sheetsRes.success,
    apps_script_ready: scriptRes.success,
    full_production_ready: fullRes.success,
    invalid_or_missing_keys: invalidKeys,
  };
}
