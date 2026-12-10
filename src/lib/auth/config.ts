import {
  getRealEnvValue,
  isValidEmailAddress,
  normalizeEmail,
} from "@/lib/utils/env";

if (typeof window !== "undefined") {
  throw new Error("Server auth configuration must never be imported in client bundles.");
}

export type AuthRejectionReason =
  | "UNAUTHENTICATED"
  | "MISSING_EMAIL"
  | "EMAIL_NOT_VERIFIED"
  | "ALLOWED_EMAIL_NOT_CONFIGURED"
  | "ALLOWED_EMAIL_MISMATCH"
  | "CLERK_NOT_CONFIGURED"
  | "IDENTITY_CONFLICT";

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

export function getClerkPublishableKey(): string | undefined {
  const key = getRealEnvValue(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  if (!key || !/^pk_(test|live)_\S{10,}$/.test(key)) return undefined;
  return key;
}

export function getClerkSecretKey(): string | undefined {
  const key = getRealEnvValue(process.env.CLERK_SECRET_KEY);
  if (!key || !/^sk_(test|live)_\S{10,}$/.test(key)) return undefined;
  return key;
}

export function hasClerkKeyModeMismatch(): boolean {
  const pk = getClerkPublishableKey();
  const sk = getClerkSecretKey();
  if (!pk || !sk) return false;
  const pkMode = pk.startsWith("pk_live_") ? "live" : "test";
  const skMode = sk.startsWith("sk_live_") ? "live" : "test";
  return pkMode !== skMode;
}

export function isClerkConfigured(): boolean {
  return Boolean(
    getClerkPublishableKey() && getClerkSecretKey() && !hasClerkKeyModeMismatch()
  );
}

export function isLocalDevAuthEnabled(): boolean {
  // Strictly disabled in production and on all Vercel deployments regardless of TRACO_DEV_MODE
  if (isProductionRuntime() || process.env.VERCEL === "1") {
    return false;
  }
  return !isClerkConfigured() && process.env.TRACO_DEV_MODE === "true";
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
 * Evaluates whether an authenticated Clerk (or local-dev) identity is authorized
 * for this Traco workspace. Enforces fail-closed ALLOWED_EMAIL checks in production.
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

  if (params.emailVerified !== true) {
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
 * Never prints secrets, tokens, private keys, email addresses, or profile payloads.
 */
export function logAuthRejection(
  reason: AuthRejectionReason,
  context: { stage: "signIn" | "session" | "loginPage" | "proxy"; provider?: string | null }
): void {
  console.warn(
    JSON.stringify({
      event: "traco_auth_rejected",
      reason,
      stage: context.stage,
      provider: context.provider ?? "clerk",
      is_production: isProductionRuntime(),
    })
  );
}

export interface SafeAuthDiagnostics {
  auth_provider: "clerk";
  publishable_key_configured: boolean;
  secret_key_configured: boolean;
  allowed_email_configured: boolean;
  key_mode_mismatch: boolean;
  clerk_configured: boolean;
  local_dev_auth_enabled: boolean;
  is_production: boolean;
  vercel_env: string;
}

export function getSafeAuthDiagnostics(): SafeAuthDiagnostics {
  const pkConfigured = Boolean(getClerkPublishableKey());
  const skConfigured = Boolean(getClerkSecretKey());
  const allowedEmailConfigured = Boolean(getNormalizedAllowedEmail());
  const mismatch = hasClerkKeyModeMismatch();

  return {
    auth_provider: "clerk",
    publishable_key_configured: pkConfigured,
    secret_key_configured: skConfigured,
    allowed_email_configured: allowedEmailConfigured,
    key_mode_mismatch: mismatch,
    clerk_configured: pkConfigured && skConfigured && !mismatch,
    local_dev_auth_enabled: isLocalDevAuthEnabled(),
    is_production: isProductionRuntime(),
    vercel_env: process.env.VERCEL_ENV ?? "local",
  };
}
