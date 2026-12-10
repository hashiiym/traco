"use client";

import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, ArrowRight, Lock, ShieldCheck } from "lucide-react";
import { Button, Card, FieldLabel, Input } from "@/components/ui/primitives";

export function LoginCard({
  googleEnabled,
  localDevEnabled,
  errorCode,
}: {
  googleEnabled: boolean;
  localDevEnabled: boolean;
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
      ? "This Google account is not authorized for this Traco instance."
      : errorCode
      ? "Authentication could not be completed. Please try again."
      : null);

  async function handleGoogleSignIn() {
    setLoading(true);
    setLocalError(null);
    await signIn("google", { callbackUrl: "/dashboard" });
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
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#202123] text-base font-bold text-white">
          T
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#171717]">
            Sign in to TRACO
          </h1>
          <p className="text-xs text-[#737373]">Money, made clear.</p>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-xs text-[#962F2F]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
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
            onClick={handleGoogleSignIn}
          >
            <span>Continue with Google</span>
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
          <div className="rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4 text-xs text-[#737373]">
            Google OAuth is not configured yet. Set <code>AUTH_GOOGLE_ID</code> and{" "}
            <code>AUTH_GOOGLE_SECRET</code> in server environment variables.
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
