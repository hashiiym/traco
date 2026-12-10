import Link from "next/link";
import { ArrowRight, FileText, Lock, ShieldCheck, Users, Wallet } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { auth, authorizeAccountAccess } from "@/lib/auth/auth";

export default async function LandingPage() {
  let isAuthorizedSession = false;
  try {
    const session = await auth();
    if (session?.user) {
      const decision = authorizeAccountAccess({
        email: session.user.email,
        provider: "google",
        emailVerified:
          (session.user as unknown as { emailVerifiedClaim?: boolean })
            .emailVerifiedClaim !== false,
      });
      isAuthorizedSession = decision.authorized;
    }
  } catch {
    isAuthorizedSession = false;
  }

  return (
    <div className="min-h-screen bg-[#EDEDED] text-[#171717]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <Link href="/" aria-label="Traco home" className="py-1">
          <BrandLogo variant="light" size="md" priority />
        </Link>

        <div className="flex items-center gap-3">
          {isAuthorizedSession ? (
            <Link
              href="/dashboard"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-sm font-medium text-white transition-colors hover:bg-[#101010]"
            >
              <span>Open dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-sm font-medium text-white transition-colors hover:bg-[#101010]"
            >
              <span>Sign in</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:px-8 sm:pt-14">
        <section className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-3.5 py-1.5 text-xs font-medium text-[#737373]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#3E7E26]" />
              Zero SMS permissions • Private Google Sheets ledger
            </p>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-[#171717] sm:text-5xl">
              Money, made clear.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#737373]">
              Traco is a minimal personal financial operating system built for students and
              hostelers. Keep cash and bank balances distinct, track money lent and borrowed
              with friends, and import Google Pay PDF statements locally in your browser.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={isAuthorizedSession ? "/dashboard" : "/login"}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#202123] px-6 text-sm font-medium text-white transition-colors hover:bg-[#101010]"
              >
                <span>{isAuthorizedSession ? "Go to dashboard" : "Continue with Google"}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#principles"
                className="inline-flex min-h-[48px] items-center rounded-full border border-[#DDDDDD] bg-white px-6 text-sm font-medium text-[#171717] transition-colors hover:bg-[#F7F7F7]"
              >
                How privacy works
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-[28px] bg-[#202123] p-7 text-white shadow-[0_12px_32px_rgba(16,16,16,0.14)]">
              <div className="mb-4 flex items-center justify-between">
                <BrandLogo variant="dark" size="sm" />
                <span className="text-xs text-white/60">Sample preview</span>
              </div>
              <div className="text-xs text-white/70">
                <span>Available balance</span>
              </div>
              <p className="mt-2 text-[38px] font-semibold leading-tight tracking-tight tabular-nums">
                ₹4,620
              </p>
              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 text-xs">
                <div>
                  <span className="block text-white/60">Cash in hand</span>
                  <span className="mt-1 block text-base font-medium tabular-nums">₹920</span>
                </div>
                <div>
                  <span className="block text-white/60">Bank wallets</span>
                  <span className="mt-1 block text-base font-medium tabular-nums">₹3,700</span>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-xs">
                <span className="text-white/80">Friends owe you</span>
                <span className="font-semibold text-[#67B54B] tabular-nums">+₹650</span>
              </div>
            </div>
          </div>
        </section>

        <section
          id="principles"
          className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {[
            {
              icon: Wallet,
              title: "Separate cash & bank",
              body: "Withdrawals move money between wallets without inflating your monthly spending.",
            },
            {
              icon: FileText,
              title: "Local GPay PDF import",
              body: "PDF.js reads statements inside your browser. Original PDFs are never uploaded.",
            },
            {
              icon: Users,
              title: "People & partial debts",
              body: "Track lending, borrowing, and partial settlements cleanly outside expense budgets.",
            },
            {
              icon: Lock,
              title: "Your Google Sheet",
              body: "Zero paid servers required. All mutations serialize safely via Apps Script.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-[22px] border border-[#DDDDDD] bg-white p-5"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-[15px] font-semibold text-[#171717]">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#737373]">
                  {item.body}
                </p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
