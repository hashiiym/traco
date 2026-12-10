"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClerkLoaded, ClerkLoading, SignIn, SignUp } from "@clerk/nextjs";
import { AlertCircle, Lock, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button, Card, FieldLabel, Input } from "@/components/ui/primitives";
import { TRACO_CLERK_APPEARANCE } from "@/lib/auth/clerk-appearance";

export function ClerkAuthPanel({
  mode,
  clerkConfigured,
  localDevEnabled,
  missingEnvKeys = [],
  keyModeMismatch = false,
  initialErrorMessage = null,
}: {
  mode: "sign-in" | "sign-up";
  clerkConfigured: boolean;
  localDevEnabled: boolean;
  missingEnvKeys?: string[];
  keyModeMismatch?: boolean;
  initialErrorMessage?: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("student@traco.local");
  const [name, setName] = useState("Aarav");
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(initialErrorMessage);

  async function handleLocalDevSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setLocalError(null);
    try {
      const res = await fetch("/api/dev-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setLocalError(
          body.error || "Sign-in rejected. Check ALLOWED_EMAIL configuration."
        );
        setLoading(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setLocalError("Could not complete local sign-in. Please try again.");
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md rounded-[28px] p-7">
      <div className="space-y-3">
        <BrandLogo variant="light" size="lg" showTagline priority />
        <h1 className="text-xl font-semibold tracking-tight text-[#171717]">
          {mode === "sign-in" ? "Sign in to Traco" : "Authorize Traco access"}
        </h1>
        <p className="text-xs text-[#737373]">
          {mode === "sign-in"
            ? "Use your authorized Google account to access your private ledger."
            : "Access is restricted to the single authorized account configured in ALLOWED_EMAIL."}
        </p>
      </div>

      {localError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-xs text-[#962F2F]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      <div className="mt-6 space-y-4">
        {clerkConfigured && (
          <>
            <ClerkLoading>
              <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading sign-in">
                <div className="h-12 w-full animate-pulse rounded-full bg-[#EDEDED]" />
                <div className="h-10 w-full animate-pulse rounded-xl bg-[#F5F5F5]" />
              </div>
            </ClerkLoading>
            <ClerkLoaded>
              {mode === "sign-in" ? (
                <SignIn
                  path="/login"
                  routing="path"
                  signUpUrl="/sign-up"
                  fallbackRedirectUrl="/dashboard"
                  appearance={TRACO_CLERK_APPEARANCE}
                />
              ) : (
                <SignUp
                  path="/sign-up"
                  routing="path"
                  signInUrl="/login"
                  fallbackRedirectUrl="/onboarding"
                  appearance={TRACO_CLERK_APPEARANCE}
                />
              )}
            </ClerkLoaded>
          </>
        )}

        {!clerkConfigured && localDevEnabled && (
          <form
            onSubmit={handleLocalDevSignIn}
            className="space-y-3 rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#171717]">
                Local development sign-in
              </span>
              <span className="text-[11px] text-[#737373]">Dev harness</span>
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
              variant="primary"
              className="w-full"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Continue in local mode"}
            </Button>
          </form>
        )}

        {!clerkConfigured && !localDevEnabled && (
          <div className="space-y-2 rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4 text-xs text-[#737373]">
            <p>
              {keyModeMismatch
                ? "Clerk keys are mismatched between test and live modes. Ensure NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY belong to the same Clerk instance."
                : "Clerk authentication is not configured yet. Set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY in environment variables, then redeploy."}
            </p>
            {missingEnvKeys.length > 0 && (
              <p className="text-[11px] text-[#962F2F]">
                Not detected in runtime environment:{" "}
                <code>{missingEnvKeys.join(", ")}</code>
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
