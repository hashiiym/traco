import { redirect } from "next/navigation";
import { auth, isGoogleOAuthConfigured, isLocalDevAuthEnabled } from "@/lib/auth/auth";
import { LoginCard } from "@/components/auth/login-card";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (session?.user) {
    redirect("/dashboard");
  }

  const sp = await searchParams;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#EDEDED] px-4 py-10">
      <LoginCard
        googleEnabled={isGoogleOAuthConfigured()}
        localDevEnabled={isLocalDevAuthEnabled()}
        errorCode={sp.error ?? null}
      />
    </div>
  );
}
