import { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, forwardRef } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/shared/lib/cn";

/** Shared look for every text-like control. */
export const controlClass =
  "w-full rounded-md border border-line-strong bg-canvas px-3 text-sm text-fg " +
  "placeholder:text-fg-3 transition-[border-color,box-shadow] duration-150 " +
  "hover:border-fg-3/60 focus:border-signal focus:outline-none focus:ring-2 focus:ring-signal/25 " +
  "disabled:cursor-not-allowed disabled:opacity-50 " +
  "aria-[invalid=true]:border-bad aria-[invalid=true]:focus:ring-bad/25";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ className, error, ...props }, ref) => (
  <input
    ref={ref}
    aria-invalid={error || props["aria-invalid"] || undefined}
    className={cn(controlClass, "h-10 md:h-9", className)}
    {...props}
  />
));
Input.displayName = "Input";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, error, ...props }, ref) => (
  <textarea
    ref={ref}
    aria-invalid={error || props["aria-invalid"] || undefined}
    className={cn(controlClass, "min-h-24 py-2 leading-relaxed", className)}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(({ className, error, children, ...props }, ref) => (
  <div className="relative">
    <select
      ref={ref}
      aria-invalid={error || props["aria-invalid"] || undefined}
      className={cn(controlClass, "h-10 cursor-pointer appearance-none pr-9 md:h-9", className)}
      {...props}
    >
      {children}
    </select>
    <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-3" />
  </div>
));
Select.displayName = "Select";
