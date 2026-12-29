import { ButtonHTMLAttributes, forwardRef, ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
export type ButtonSize = "sm" | "md" | "icon" | "icon-sm";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium select-none " +
  "transition-[background-color,border-color,color,opacity] duration-150 ease-out " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal " +
  "disabled:pointer-events-none disabled:opacity-45 active:translate-y-px";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-signal text-on-signal hover:bg-signal-hover",
  secondary: "border border-line-strong bg-raised text-fg hover:bg-highlight hover:border-fg-3/50",
  outline: "border border-line-strong bg-transparent text-fg hover:bg-raised",
  ghost: "text-fg-2 hover:bg-raised hover:text-fg",
  danger: "bg-bad-fill text-white hover:bg-bad-fill-hover",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-10 px-3 text-label md:h-8",
  md: "h-10 px-4 text-sm md:h-9",
  icon: "h-10 w-10 md:h-9 md:w-9",
  "icon-sm": "h-10 w-10 md:h-8 md:w-8",
};

/** Class string for links and anchors that should look like a Button. */
export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ children, variant = "primary", size = "md", isLoading = false, leftIcon, rightIcon, className, disabled, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={isLoading || disabled}
      aria-busy={isLoading || undefined}
      className={buttonClasses(variant, size, className)}
      {...props}
    >
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : leftIcon}
      {children}
      {!isLoading && rightIcon}
    </button>
  )
);
Button.displayName = "Button";
