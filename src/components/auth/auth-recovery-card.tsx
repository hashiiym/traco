"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useClerk } from "@clerk/nextjs";
import {
  AlertCircle,
  Database,
  Home,
  LogOut,
  RefreshCw,
  ShieldAlert,
  UserRoundCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, Card } from "@/components/ui/primitives";

export type RecoveryMode =
  | "unauthorized"
  | "expired_session"
  | "auth_service_error"
  | "missing_config"
  | "database_error"
  | "apps_script_error"
  | "user_init_error";

interface RecoveryCopy {
  title: string;
  description: string;
  isDatabaseIssue: boolean;
}

const RECOVERY_COPY: Record<RecoveryMode, RecoveryCopy> = {
  unauthorized: {
    title: "Account not authorized",
    description:
      "This Google account is not permitted to access this Traco workspace, or its email could not be verified. Sign out or switch to your authorized Google account.",
    isDatabaseIssue: false,
  },
  expired_session: {
    title: "Session expired",
    description:
      "Your session has expired or could not be verified. Sign in again to continue.",
    isDatabaseIssue: false,
  },
  auth_service_error: {
    title: "Authentication service error",
    description:
      "Authentication could not be completed right now. No financial data was modified.",
    isDatabaseIssue: false,
  },
  missing_config: {
    title: "Server configuration incomplete",
    description:
      "Required authentication or database environment variables are missing or mismatched on the server.",
    isDatabaseIssue: false,
  },
  database_error: {
    title: "Ledger temporarily unavailable",
    description:
      "Traco could not reach your Google Sheets ledger. Your account is still signed in and your financial data remains safe.",
    isDatabaseIssue: true,
  },
  apps_script_error: {
    title: "Write gateway unavailable",
    description:
      "Traco could not reach the Google Apps Script write gateway to complete account setup. Please retry in a moment.",
    isDatabaseIssue: true,
  },
  user_init_error: {
    title: "Profile initialization issue",
    description:
      "Traco could not map or initialize your account profile safely without risking duplicate records.",
    isDatabaseIssue: true,
  },
};

function ClerkRecoveryButtons({
  showRetry,
  onRetry,
  showSwitchAccount,
  onClearAndNavigate,
}: {
  showRetry: boolean;
  onRetry: () => void;
  showSwitchAccount: boolean;
  onClearAndNavigate: (target: string) => void;
}) {
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);

  async function handleClerkSignOut(redirectUrl: string) {
    setBusy(true);
    try {
      await signOut({ redirectUrl });
    } catch {
      onClearAndNavigate(redirectUrl);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 flex flex-wrap gap-2.5">
      {showRetry && (
        <Button
          type="button"
          variant="primary"
          disabled={busy}
          onClick={onRetry}
          className="min-h-[44px]"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Try again</span>
        </Button>
      )}
      {showSwitchAccount && (
        <Button
          type="button"
          variant={showRetry ? "secondary" : "primary"}
          disabled={busy}
          onClick={() => void handleClerkSignOut("/login")}
          className="min-h-[44px]"
        >
          <UserRoundCheck className="h-4 w-4" />
          <span>Switch account</span>
        </Button>
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={busy}
        onClick={() => void handleClerkSignOut("/login")}
        className="min-h-[44px]"
      >
        <LogOut className="h-4 w-4" />
        <span>Sign out</span>
      </Button>
      <Link
        href="/"
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F7F7F7]"
      >
        <Home className="h-4 w-4" />
        <span>Return to home</span>
      </Link>
    </div>
  );
}

function LocalRecoveryButtons({
  showRetry,
  onRetry,
  showSwitchAccount,
  onClearLocalAndNavigate,
}: {
  showRetry: boolean;
  onRetry: () => void;
  showSwitchAccount: boolean;
  onClearLocalAndNavigate: (target: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function handleLocalSignOut(target: string) {
    setBusy(true);
    try {
      await fetch("/api/dev-session", { method: "DELETE" });
    } catch {
      // Ignore network errors on local cleanup
    } finally {
      setBusy(false);
      onClearLocalAndNavigate(target);
    }
  }

  return (
    <div className="mt-6 flex flex-wrap gap-2.5">
      {showRetry && (
        <Button
          type="button"
          variant="primary"
          disabled={busy}
          onClick={onRetry}
          className="min-h-[44px]"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Try again</span>
        </Button>
      )}
      {showSwitchAccount && (
        <Button
          type="button"
          variant={showRetry ? "secondary" : "primary"}
          disabled={busy}
          onClick={() => void handleLocalSignOut("/login")}
          className="min-h-[44px]"
        >
          <UserRoundCheck className="h-4 w-4" />
          <span>Switch account</span>
        </Button>
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={busy}
        onClick={() => void handleLocalSignOut("/login")}
        className="min-h-[44px]"
      >
        <LogOut className="h-4 w-4" />
        <span>Sign out</span>
      </Button>
      <Link
        href="/"
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-5 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F7F7F7]"
      >
        <Home className="h-4 w-4" />
        <span>Return to home</span>
      </Link>
    </div>
  );
}

export function AuthRecoveryCard({
  mode,
  clerkEnabled,
  missingKeys = [],
  invalidKeys = [],
}: {
  mode: RecoveryMode;
  clerkEnabled: boolean;
  missingKeys?: string[];
  invalidKeys?: string[];
}) {
  const router = useRouter();
  const copy = RECOVERY_COPY[mode];

  function handleRetry() {
    router.refresh();
  }

  function handleClearAndNavigate(target: string) {
    router.replace(target);
    router.refresh();
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#EDEDED] px-4 py-10">
      <Card className="w-full max-w-lg rounded-[28px] p-7">
        <div className="space-y-4">
          <BrandLogo variant="light" size="md" showTagline priority />
          <div className="flex items-start gap-3 rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4">
            {copy.isDatabaseIssue ? (
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-[#DF9B52]" />
            ) : mode === "unauthorized" ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#B84545]" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B84545]" />
            )}
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold tracking-tight text-[#171717]">
                {copy.title}
              </h1>
              <p className="text-sm leading-relaxed text-[#737373]">
                {copy.description}
              </p>
              {missingKeys.length > 0 && (
                <p className="pt-1 text-xs text-[#962F2F]">
                  Missing environment keys:{" "}
                  <code>{missingKeys.join(", ")}</code>
                </p>
              )}
              {invalidKeys.length > 0 && (
                <p className="pt-1 text-xs text-[#962F2F]">
                  Invalid format keys:{" "}
                  <code>{invalidKeys.join(", ")}</code>
                </p>
              )}
              {mode === "missing_config" && (
                <p className="pt-1 text-xs text-[#737373]">
                  Inspect live diagnostics at{" "}
                  <a
                    href="/api/health/db"
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-[#171717]"
                  >
                    /api/health/db
                  </a>
                  .
                </p>
              )}
            </div>
          </div>
        </div>

        {clerkEnabled ? (
          <ClerkRecoveryButtons
            showRetry={mode !== "unauthorized"}
            onRetry={handleRetry}
            showSwitchAccount={mode === "unauthorized" || mode === "expired_session"}
            onClearAndNavigate={handleClearAndNavigate}
          />
        ) : (
          <LocalRecoveryButtons
            showRetry={mode !== "unauthorized"}
            onRetry={handleRetry}
            showSwitchAccount={mode === "unauthorized" || mode === "expired_session"}
            onClearLocalAndNavigate={handleClearAndNavigate}
          />
        )}
      </Card>
    </div>
  );
}
