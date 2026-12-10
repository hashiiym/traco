import { BrandLogo } from "@/components/brand/brand-logo";
import { SkeletonCard } from "@/components/ui/primitives";

export default function DashboardLoading() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <BrandLogo variant="icon" size="sm" />
        <span className="text-xs font-medium text-[#737373]">Loading view...</span>
      </div>
      <SkeletonCard className="h-44" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  );
}
