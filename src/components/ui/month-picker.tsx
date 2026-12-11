"use client";

import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import { formatIstMonthLabel, shiftMonthKey } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";

/**
 * Accessible month selector that renders full month + year labels cleanly on narrow mobile
 * viewports (avoiding native <input type="month"> width clipping such as "December 202")
 * while keeping the native month picker overlay and prev/next buttons interactive.
 */
export function MonthPicker({
  value,
  onChange,
  className,
  ariaLabel = "Select month",
}: {
  value: string;
  onChange: (nextMonthKey: string) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const formattedLabel = formatIstMonthLabel(value);

  return (
    <div
      className={cn(
        "inline-flex min-h-[44px] max-w-full items-center rounded-full border border-[#DDDDDD] bg-white px-1.5 text-[#171717]",
        className
      )}
    >
      <button
        type="button"
        onClick={() => onChange(shiftMonthKey(value, -1))}
        aria-label="Previous month"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#737373] transition-colors hover:bg-[#F3F3F3] hover:text-[#171717]"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <div className="relative flex min-h-[40px] items-center gap-1.5 px-2.5">
        <Calendar className="h-3.5 w-3.5 shrink-0 text-[#737373]" aria-hidden="true" />
        <span className="whitespace-nowrap text-xs font-medium text-[#171717] sm:text-sm">
          {formattedLabel}
        </span>
        <input
          type="month"
          value={value}
          onChange={(e) => {
            if (/^\d{4}-\d{2}$/.test(e.target.value)) {
              onChange(e.target.value);
            }
          }}
          aria-label={ariaLabel}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      <button
        type="button"
        onClick={() => onChange(shiftMonthKey(value, 1))}
        aria-label="Next month"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#737373] transition-colors hover:bg-[#F3F3F3] hover:text-[#171717]"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
