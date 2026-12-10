import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#202123] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 min-h-[44px] px-5 text-sm cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-[#202123] text-white hover:bg-[#101010]",
        secondary:
          "bg-white text-[#171717] border border-[#DDDDDD] hover:bg-[#F7F7F7]",
        ghost: "bg-transparent text-[#171717] hover:bg-black/5",
        danger: "bg-[#B84545] text-white hover:bg-[#962f2f]",
      },
      size: {
        default: "min-h-[44px] px-5 py-2.5 text-sm",
        sm: "min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs",
        lg: "min-h-[48px] px-6 py-3 text-base",
        icon: "h-11 w-11 min-h-[44px] min-w-[44px] p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-[22px] border border-[#DDDDDD] bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function BalanceCard({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-[26px] sm:rounded-[28px] bg-[#202123] p-5 sm:p-6 text-white shadow-[0_8px_24px_rgba(16,16,16,0.12)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      // 16px on mobile prevents automatic iOS Safari focus zoom
      "min-h-[44px] w-full rounded-[14px] border border-[#DDDDDD] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#171717] placeholder:text-[#737373] transition-colors focus:border-[#202123] focus:outline-none disabled:bg-[#F5F5F5]",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      // 16px on mobile prevents automatic iOS Safari focus zoom
      "min-h-[44px] w-full rounded-[14px] border border-[#DDDDDD] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#171717] transition-colors focus:border-[#202123] focus:outline-none disabled:bg-[#F5F5F5]",
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export function FieldLabel({
  children,
  htmlFor,
}: {
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 block text-xs font-medium text-[#737373]"
    >
      {children}
    </label>
  );
}

export function StatusPill({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "income" | "warning" | "error" | "accent";
  children: React.ReactNode;
  className?: string;
}) {
  const styles = {
    neutral: "bg-[#F3F3F3] text-[#171717]",
    income: "bg-[#67B54B]/12 text-[#3E7E26]",
    warning: "bg-[#DF9B52]/15 text-[#9C5B16]",
    error: "bg-[#B84545]/12 text-[#962F2F]",
    accent: "bg-[#8197CF]/15 text-[#445C9B]",
  }[tone];

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        styles,
        className
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-[#DDDDDD] bg-white px-5 py-8 sm:px-6 sm:py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
        {icon}
      </div>
      <h3 className="text-[15px] font-semibold text-[#171717]">{title}</h3>
      <p className="mt-1 max-w-sm text-[13px] text-[#737373]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[22px] border border-[#DDDDDD] bg-white p-4 sm:p-5",
        className
      )}
    >
      <div className="h-4 w-28 rounded bg-[#EDEDED]" />
      <div className="mt-4 h-8 w-44 rounded bg-[#EDEDED]" />
      <div className="mt-3 h-3 w-36 rounded bg-[#EDEDED]" />
    </div>
  );
}
