import { BrandLogo } from "@/components/brand/brand-logo";
import { Card } from "@/components/ui/primitives";

export default function LoginLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#EDEDED] px-4 py-10">
      <Card className="w-full max-w-md rounded-[28px] p-7">
        <div className="space-y-3">
          <BrandLogo variant="light" size="lg" showTagline priority />
          <div className="h-6 w-36 animate-pulse rounded-lg bg-[#EDEDED]" />
        </div>
        <div className="mt-6 space-y-3">
          <div className="h-12 w-full animate-pulse rounded-full bg-[#EDEDED]" />
        </div>
      </Card>
    </div>
  );
}
