import { BrandLogo } from "@/components/brand/brand-logo";

export default function RootLoading() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#EDEDED] px-4">
      <BrandLogo variant="app" size="lg" priority />
      <p className="mt-4 text-xs font-medium text-[#737373]">Loading Traco...</p>
    </div>
  );
}
