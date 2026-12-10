"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/primitives";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#EDEDED] px-4">
      <div className="w-full max-w-md rounded-[28px] border border-[#DDDDDD] bg-white p-8 text-center">
        <div className="mb-5 flex justify-center">
          <BrandLogo variant="light" size="md" priority />
        </div>
        <h1 className="text-xl font-semibold text-[#171717]">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-[#737373]">
          An unexpected error occurred while rendering this view. Your recorded ledger
          balances remain safe.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button type="button" onClick={reset}>
            <RefreshCw className="h-4 w-4" />
            <span>Try again</span>
          </Button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center rounded-full border border-[#DDDDDD] bg-white px-5 text-sm font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
