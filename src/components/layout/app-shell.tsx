"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Bookmark,
  FileUp,
  Home,
  PiggyBank,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { BrandLogo } from "@/components/brand/brand-logo";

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
    <div className="min-h-dvh bg-[#EDEDED] text-[#171717]">
      {/* Desktop minimal sidebar (1024px+) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col justify-between border-r border-[#DDDDDD] bg-white p-5 lg:flex">
        <div>
          <Link
            href="/dashboard"
            className="block px-2 py-2"
            aria-label="Traco dashboard"
          >
            <BrandLogo variant="light" size="md" showTagline priority />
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
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 space-y-1.5 border-t border-[#DDDDDD] pt-5">
            <Link
              href="/import"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-150",
                isActive("/import")
                  ? "bg-[#202123] text-white"
                  : "text-[#737373] hover:bg-[#EDEDED] hover:text-[#171717]"
              )}
            >
              <FileUp className="h-[18px] w-[18px] shrink-0" />
              <span>Import PDF</span>
            </Link>
            <Link
              href="/savings"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-150",
                isActive("/savings")
                  ? "bg-[#202123] text-white"
                  : "text-[#737373] hover:bg-[#EDEDED] hover:text-[#171717]"
              )}
            >
              <PiggyBank className="h-[18px] w-[18px] shrink-0" />
              <span>Savings</span>
            </Link>
            <Link
              href="/wishlist"
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-150",
                isActive("/wishlist")
                  ? "bg-[#202123] text-white"
                  : "text-[#737373] hover:bg-[#EDEDED] hover:text-[#171717]"
              )}
            >
              <Bookmark className="h-[18px] w-[18px] shrink-0" />
              <span>Wishlist</span>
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
              <BarChart3 className="h-[18px] w-[18px] shrink-0" />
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
          <Settings className="h-[18px] w-[18px] shrink-0" />
          <span>Settings</span>
        </Link>
      </aside>

      {/* Main content canvas with safe-area padding */}
      <main className="mx-auto min-h-dvh max-w-6xl px-4 pb-[calc(6.75rem+env(safe-area-inset-bottom))] pt-[max(0.875rem,env(safe-area-inset-top))] sm:px-6 lg:pb-12 lg:pl-72 lg:pr-8 lg:pt-8">
        {/* Compact mobile & tablet brand header */}
        <div className="mb-4 flex items-center justify-between lg:hidden">
          <Link href="/dashboard" aria-label="Traco dashboard" className="py-1">
            <BrandLogo variant="light" size="sm" priority />
          </Link>
          <Link
            href="/settings"
            aria-label="Settings"
            className={cn(
              "flex h-11 w-11 items-center justify-center rounded-full border border-[#DDDDDD] bg-white text-[#171717] transition-colors active:scale-95 hover:bg-[#F7F7F7]",
              isActive("/settings") && "border-[#202123] bg-[#202123] text-white"
            )}
          >
            <Settings className="h-[18px] w-[18px]" />
          </Link>
        </div>
        {children}
      </main>

      {/* Mobile & Tablet Floating Pill Navigation (#101010) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100%-24px)] max-w-[440px] -translate-x-1/2 items-center justify-between gap-1 rounded-full bg-[#101010] p-1.5 shadow-[0_12px_32px_rgba(16,16,16,0.28)] lg:hidden"
      >
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[10px] min-[360px]:text-[11px] font-medium transition-all duration-150 active:scale-95",
                active
                  ? "bg-white text-[#101010] shadow-xs"
                  : "text-white/70 hover:text-white"
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
