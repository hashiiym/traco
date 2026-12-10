import Image from "next/image";
import { cn } from "@/lib/utils/cn";

export type BrandLogoVariant = "light" | "dark" | "icon" | "app";
export type BrandLogoSize = "sm" | "md" | "lg";

export interface BrandLogoProps {
  variant?: BrandLogoVariant;
  size?: BrandLogoSize;
  showTagline?: boolean;
  priority?: boolean;
  alt?: string;
  className?: string;
}

const LOCKUP_DIMENSIONS: Record<BrandLogoSize, { width: number; height: number; className: string }> = {
  sm: { width: 108, height: 32, className: "h-7 w-auto sm:h-8" },
  md: { width: 132, height: 39, className: "h-8 w-auto sm:h-9" },
  lg: { width: 168, height: 50, className: "h-10 w-auto sm:h-11" },
};

const ICON_DIMENSIONS: Record<BrandLogoSize, { px: number; className: string }> = {
  sm: { px: 32, className: "h-8 w-8" },
  md: { px: 40, className: "h-10 w-10" },
  lg: { px: 56, className: "h-14 w-14" },
};

export function BrandLogo({
  variant = "light",
  size = "md",
  showTagline = false,
  priority = false,
  alt = "Traco — Money, made clear.",
  className,
}: BrandLogoProps) {
  if (variant === "icon" || variant === "app") {
    const src =
      variant === "app" ? "/brand/app-icon.png" : "/brand/symbol-small.png";
    const dims = ICON_DIMENSIONS[size];

    return (
      <div className={cn("inline-flex items-center gap-3 shrink-0", className)}>
        <Image
          src={src}
          alt={alt}
          width={dims.px}
          height={dims.px}
          priority={priority}
          unoptimized
          className={cn(dims.className, "rounded-xl object-contain")}
        />
        {showTagline && (
          <span className="text-xs font-medium text-[#737373]">
            Money, made clear.
          </span>
        )}
      </div>
    );
  }

  const src =
    variant === "dark" ? "/brand/logo-dark.png" : "/brand/logo-light.png";
  const dims = LOCKUP_DIMENSIONS[size];

  return (
    <div className={cn("inline-flex flex-col items-start shrink-0", className)}>
      <Image
        src={src}
        alt={alt}
        width={1835}
        height={545}
        priority={priority}
        unoptimized
        style={{ width: "auto" }}
        className={cn(dims.className, "object-contain")}
      />
      {showTagline && (
        <span
          className={cn(
            "mt-1 text-[11px] font-medium tracking-tight",
            variant === "dark" ? "text-white/70" : "text-[#737373]"
          )}
        >
          Money, made clear.
        </span>
      )}
    </div>
  );
}
