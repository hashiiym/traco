import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import {
  ForbiddenAccountError,
  getAuthenticatedContext,
  UnauthorizedError,
} from "@/lib/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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
    if (err instanceof ForbiddenAccountError) {
      redirect("/login?error=AccessDenied");
    }
    throw err;
  }

  if (!ctx.hasCompletedOnboarding) {
    redirect("/onboarding");
  }

  return <AppShell>{children}</AppShell>;
}
