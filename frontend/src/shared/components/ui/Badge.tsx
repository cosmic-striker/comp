import { HTMLAttributes, forwardRef } from "react";
import { cn } from "@/shared/lib/cn";

type BadgeVariant = "default" | "outline" | "success" | "danger" | "warning" | "glow";

interface BadgeProps extends HTMLAttributes<HTMLDivElement> {
  variant?: BadgeVariant;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: "bg-white/10 text-white border-transparent",
  outline: "border-[var(--color-card-border)] bg-[var(--color-glass)] backdrop-blur-sm text-[var(--color-foreground)]",
  success: "border-transparent bg-[var(--color-success)]/15 text-[var(--color-success)]",
  danger: "border-transparent bg-[var(--color-danger)]/15 text-[#fca5a5]",
  warning: "border-transparent bg-[var(--color-warning)]/15 text-[var(--color-warning)]",
  glow: "border-transparent bg-[var(--color-primary)] text-white shadow-[var(--shadow-elevation-glow)]",
};

export const Badge = forwardRef<HTMLDivElement, BadgeProps>(
  ({ className, variant = "default", ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] uppercase tracking-wider font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:ring-offset-2",
          variantStyles[variant],
          className
        )}
        {...props}
      />
    );
  }
);
Badge.displayName = "Badge";
