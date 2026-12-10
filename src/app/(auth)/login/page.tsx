import { redirect } from "next/navigation";
import { auth, getSafeAuthDiagnostics } from "@/lib/auth/auth";
import { LoginCard } from "@/components/auth/login-card";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  let session = null;
  try {
    session = await auth();
  } catch {
    // Allow /login to render safely and surface missing-config diagnostics
    session = null;
  }

  if (session?.user) {
    redirect("/dashboard");
  }

  const sp = await searchParams;
  const diag = getSafeAuthDiagnostics();

  const missingOAuthVars: string[] = [];
  if (!diag.has_auth_google_id) missingOAuthVars.push("AUTH_GOOGLE_ID");
  if (!diag.has_auth_google_secret) missingOAuthVars.push("AUTH_GOOGLE_SECRET");
  if (diag.is_production && !diag.has_auth_secret) missingOAuthVars.push("AUTH_SECRET");

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#EDEDED] px-4 py-10">
      <LoginCard
        googleEnabled={diag.google_oauth_configured}
        localDevEnabled={diag.local_dev_auth_enabled}
        missingOAuthVars={missingOAuthVars}
        errorCode={sp.error ?? null}
      />
    </div>
  );
}
