import { redirect } from "next/navigation";
import { getAuthenticatedContext, UnauthorizedError } from "@/lib/auth/session";
import { OnboardingWizard } from "@/components/auth/onboarding-wizard";

export default async function OnboardingPage() {
  let ctx: Awaited<ReturnType<typeof getAuthenticatedContext>>;
  try {
    ctx = await getAuthenticatedContext();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    redirect("/login?error=AccessDenied");
  }

  if (ctx.hasCompletedOnboarding) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-[#EDEDED] px-4 py-8 sm:px-6 sm:py-12">
      <OnboardingWizard
        defaultName={ctx.user.display_name}
        email={ctx.user.email}
      />
    </div>
  );
}
