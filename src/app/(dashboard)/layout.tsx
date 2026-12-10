import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getAuthenticatedContext, UnauthorizedError } from "@/lib/auth/session";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let ctx: Awaited<ReturnType<typeof getAuthenticatedContext>>;
  try {
    ctx = await getAuthenticatedContext();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    redirect("/login?error=AccessDenied");
  }

  if (!ctx.hasCompletedOnboarding) {
    redirect("/onboarding");
  }

  return <AppShell>{children}</AppShell>;
}
