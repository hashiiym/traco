"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  FileUp,
  Home,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";

const PRIMARY_NAV = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/transactions", label: "Activity", icon: ArrowLeftRight },
  { href: "/people", label: "People", icon: Users },
  { href: "/insights", label: "Insights", icon: BarChart3 },
  { href: "/wallets", label: "Wallets", icon: Wallet },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-screen bg-[#EDEDED] text-[#171717]">
      {/* Desktop minimal sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col justify-between border-r border-[#DDDDDD] bg-white p-5 lg:flex">
        <div>
          <Link
            href="/dashboard"
            className="flex items-center gap-3 px-2 py-2"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#202123] text-sm font-bold tracking-tight text-white">
              T
            </div>
            <div>
              <span className="block text-base font-semibold tracking-tight text-[#171717]">
                TRACO
              </span>
              <span className="block text-[11px] text-[#737373]">
                Money, made clear.
              </span>
            </div>
          </Link>

          <nav className="mt-8 space-y-1.5" aria-label="Primary navigation">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-150",
                    active
                      ? "bg-[#202123] text-white"
                      : "text-[#737373] hover:bg-[#EDEDED] hover:text-[#171717]"
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 border-t border-[#DDDDDD] pt-5 space-y-1.5">
            <Link
              href="/import"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-150",
                isActive("/import")
                  ? "bg-[#202123] text-white"
                  : "text-[#737373] hover:bg-[#EDEDED] hover:text-[#171717]"
              )}
            >
              <FileUp className="h-[18px] w-[18px]" />
              <span>Import PDF</span>
            </Link>
            <Link
              href="/budgets"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-150",
                isActive("/budgets")
                  ? "bg-[#202123] text-white"
                  : "text-[#737373] hover:bg-[#EDEDED] hover:text-[#171717]"
              )}
            >
              <BarChart3 className="h-[18px] w-[18px]" />
              <span>Budgets</span>
            </Link>
          </div>
        </div>

        <Link
          href="/settings"
          className={cn(
            "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-150",
            isActive("/settings")
              ? "bg-[#202123] text-white"
              : "text-[#737373] hover:bg-[#EDEDED] hover:text-[#171717]"
          )}
        >
          <Settings className="h-[18px] w-[18px]" />
          <span>Settings</span>
        </Link>
      </aside>

      {/* Main content canvas */}
      <main className="mx-auto min-h-screen max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:pl-72 lg:pr-8 lg:pb-12 lg:pt-8">
        {children}
      </main>

      {/* Mobile & Tablet Floating Pill Navigation (#101010) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-4 left-1/2 z-40 flex w-[calc(100%-32px)] max-w-md -translate-x-1/2 items-center justify-around rounded-full bg-[#101010] px-2 py-2 shadow-[0_12px_32px_rgba(16,16,16,0.28)] lg:hidden"
      >
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-h-[44px] min-w-[54px] flex-col items-center justify-center gap-0.5 rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors duration-150",
                active
                  ? "bg-white text-[#101010]"
                  : "text-white/70 hover:text-white"
              )}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
