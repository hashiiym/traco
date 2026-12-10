import Link from "next/link";
import { BrandLogo } from "@/components/brand/brand-logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#EDEDED] px-4">
      <div className="w-full max-w-md rounded-[28px] border border-[#DDDDDD] bg-white p-8 text-center">
        <div className="mb-5 flex justify-center">
          <BrandLogo variant="light" size="md" priority />
        </div>
        <h1 className="text-xl font-semibold text-[#171717]">Page not found</h1>
        <p className="mt-2 text-sm text-[#737373]">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex min-h-[44px] items-center rounded-full bg-[#202123] px-6 text-sm font-medium text-white"
        >
          Return to dashboard
        </Link>
      </div>
    </div>
  );
}
