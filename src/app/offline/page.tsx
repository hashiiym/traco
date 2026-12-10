import Link from "next/link";
import { WifiOff } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#EDEDED] px-4">
      <div className="max-w-md rounded-[28px] border border-[#DDDDDD] bg-white p-8 text-center">
        <div className="mb-5 flex justify-center">
          <BrandLogo variant="light" size="md" priority />
        </div>
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
          <WifiOff className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-[#171717]">
          You are currently offline
        </h1>
        <p className="mt-2 text-sm text-[#737373]">
          Private financial responses are not stored in the offline cache to protect your
          privacy. Reconnect to load your balances and record transactions.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex min-h-[44px] items-center rounded-full bg-[#202123] px-6 text-sm font-medium text-white"
        >
          Retry connection
        </Link>
      </div>
    </div>
  );
}
