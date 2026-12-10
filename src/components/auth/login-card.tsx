"use client";

import { signIn, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, Card, FieldLabel, Input } from "@/components/ui/primitives";

export function LoginCard({
  googleEnabled,
  localDevEnabled,
  missingOAuthVars = [],
  allowedEmailConfigured = true,
  hasUnauthorizedSession = false,
  errorCode,
}: {
  googleEnabled: boolean;
  localDevEnabled: boolean;
  missingOAuthVars?: string[];
  allowedEmailConfigured?: boolean;
  hasUnauthorizedSession?: boolean;
  errorCode: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("student@traco.local");
  const [name, setName] = useState("Aarav");
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorMessage =
    localError ||
    (errorCode === "AccessDenied"
      ? !allowedEmailConfigured
        ? "Access is disabled because ALLOWED_EMAIL is not configured with a valid email in Production."
        : "Access denied. This Google account is not authorized or its email is unverified."
      : errorCode
      ? "Authentication could not be completed. Please try again."
      : null);

  async function handleGoogleSignIn(forceAccountSwitch = false) {
    setLoading(true);
    setLocalError(null);
    const safetyReset = window.setTimeout(() => {
      setLoading(false);
    }, 10000);
    try {
      if (hasUnauthorizedSession) {
        await signOut({ redirect: false });
      }
      await signIn(
        "google",
        { callbackUrl: "/dashboard" },
        forceAccountSwitch ? { prompt: "select_account" } : undefined
      );
    } catch {
      window.clearTimeout(safetyReset);
      setLocalError("Could not start Google sign-in. Please try again.");
      setLoading(false);
    }
  }

  function handleResetErrorView() {
    setLocalError(null);
    setLoading(false);
    router.replace("/login");
  }

  async function handleLocalDevSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setLocalError(null);
    const res = await signIn("local-dev", {
      email,
      name,
      redirect: false,
      callbackUrl: "/dashboard",
    });
    if (res?.error) {
      setLocalError("Sign-in rejected. Check ALLOWED_EMAIL configuration.");
      setLoading(false);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <Card className="w-full max-w-md rounded-[28px] p-7">
      <div className="space-y-3">
        <BrandLogo variant="light" size="lg" showTagline priority />
        <h1 className="text-xl font-semibold tracking-tight text-[#171717]">
          Sign in to Traco
        </h1>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 space-y-3 rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-xs text-[#962F2F]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          {googleEnabled && (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={handleResetErrorView}
                className="min-h-[44px] border-[#DDDDDD] bg-white text-[#171717]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Try again</span>
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={loading}
                onClick={() => void handleGoogleSignIn(true)}
                className="min-h-[44px] border-[#DDDDDD] bg-white text-[#171717]"
              >
                <UserRoundCheck className="h-3.5 w-3.5" />
                <span>Switch Google account</span>
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 space-y-4">
        {googleEnabled && (
          <Button
            type="button"
            variant="primary"
            size="lg"
            className="w-full justify-between"
            disabled={loading}
            onClick={() => void handleGoogleSignIn(Boolean(errorCode))}
          >
            <span>{loading ? "Redirecting to Google..." : "Continue with Google"}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}

        {localDevEnabled && (
          <form
            onSubmit={handleLocalDevSignIn}
            className="space-y-3 rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#171717]">
                Local development sign-in
              </span>
              <span className="text-[11px] text-[#737373]">Dev mode</span>
            </div>
            <div>
              <FieldLabel htmlFor="dev-name">Display name</FieldLabel>
              <Input
                id="dev-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="dev-email">Email</FieldLabel>
              <Input
                id="dev-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <Button
              type="submit"
              variant={googleEnabled ? "secondary" : "primary"}
              className="w-full"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Continue in local mode"}
            </Button>
          </form>
        )}

        {!googleEnabled && !localDevEnabled && (
          <div className="space-y-2 rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4 text-xs text-[#737373]">
            <p>
              Google OAuth is not configured yet. Set{" "}
              <code>AUTH_GOOGLE_ID</code> and <code>AUTH_GOOGLE_SECRET</code>{" "}
              (plus <code>AUTH_SECRET</code>) in server environment variables,
              then trigger a new deployment.
            </p>
            {missingOAuthVars.length > 0 && (
              <p className="text-[11px] text-[#962F2F]">
                Not detected in runtime environment:{" "}
                <code>{missingOAuthVars.join(", ")}</code>
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 space-y-2 border-t border-[#DDDDDD] pt-4 text-xs text-[#737373]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#3E7E26]" />
          <span>Single-account isolation enforced server-side.</span>
        </div>
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#171717]" />
          <span>No SMS, OTP, or banking credentials are ever requested.</span>
        </div>
      </div>
    </Card>
  );
}
