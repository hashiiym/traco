"use client";

import { signOut } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { Download, History, LogOut, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Button, Card, SkeletonCard, StatusPill } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/utils/api-client";

interface SettingsResponse {
  user: {
    user_id: string;
    email: string;
    display_name: string;
    currency: string;
    timezone: string;
    created_at: string;
  };
  environment: {
    persistence_mode: "google_sheets" | "local_dev";
    google_oauth_configured: boolean;
    single_account_restricted: boolean;
  };
  stats: {
    import_batches: number;
    learned_merchant_rules: number;
  };
}

export default function SettingsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: () => apiFetch<SettingsResponse>("/api/settings"),
  });

  if (isLoading) return <SkeletonCard className="h-64" />;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings &amp; security</h1>
        <p className="text-xs text-[#737373]">
          Account isolation, persistence status, and data export.
        </p>
      </header>

      {data && (
        <>
          <Card className="space-y-3">
            <h2 className="text-base font-semibold">Profile</h2>
            <div className="grid gap-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#737373]">Display name</span>
                <span className="font-medium">{data.user.display_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#737373]">Email</span>
                <span className="font-medium">{data.user.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#737373]">Currency &amp; timezone</span>
                <span className="font-medium">
                  {data.user.currency} • {data.user.timezone}
                </span>
              </div>
            </div>
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Security &amp; storage</h2>
              <ShieldCheck className="h-4 w-4 text-[#3E7E26]" />
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[#737373]">Database adapter</span>
                <StatusPill
                  tone={
                    data.environment.persistence_mode === "google_sheets"
                      ? "income"
                      : "warning"
                  }
                >
                  {data.environment.persistence_mode === "google_sheets"
                    ? "Google Sheets + Apps Script"
                    : "Local Dev JSON Store"}
                </StatusPill>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#737373]">Single-account restriction</span>
                <StatusPill
                  tone={data.environment.single_account_restricted ? "income" : "neutral"}
                >
                  {data.environment.single_account_restricted ? "Enforced" : "Unrestricted"}
                </StatusPill>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#737373]">Learned merchant rules</span>
                <span className="font-medium tabular-nums">
                  {data.stats.learned_merchant_rules}
                </span>
              </div>
            </div>
          </Card>
        </>
      )}

      <Card className="space-y-3">
        <h2 className="text-base font-semibold">Data &amp; imports</h2>
        <div className="flex flex-wrap gap-3">
          <a
            href="/api/export"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-5 text-sm font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <Download className="h-4 w-4" />
            <span>Export full ledger CSV</span>
          </a>
          <Link
            href="/import/history"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-5 text-sm font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <History className="h-4 w-4" />
            <span>Import history</span>
          </Link>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button
          variant="danger"
          onClick={() => signOut({ callbackUrl: "/login" })}
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </Button>
      </div>
    </div>
  );
}
