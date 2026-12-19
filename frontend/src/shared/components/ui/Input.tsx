import { InputHTMLAttributes, forwardRef } from "react";
import { cn } from "@/shared/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, error, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-[var(--radius-md)] border border-[var(--color-card-border)] bg-[var(--color-glass)] backdrop-blur-sm px-3 py-2 text-sm text-[var(--color-foreground)] transition-all duration-200 shadow-sm",
          "file:border-0 file:bg-transparent file:text-sm file:font-medium",
          "placeholder:text-[var(--color-muted)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#08090d] focus-visible:border-transparent",
          error 
            ? "border-[var(--color-danger)] focus-visible:ring-[var(--color-danger)] bg-red-950/10 animate-shake"
            : "focus-visible:ring-[var(--color-primary)] hover:border-white/20",
          "disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-[var(--color-card)]",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
