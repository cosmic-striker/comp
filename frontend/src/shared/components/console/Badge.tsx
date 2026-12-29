import { HTMLAttributes, forwardRef } from "react";
import { cn } from "@/shared/lib/cn";

export type BadgeTone = "neutral" | "signal" | "ok" | "warn" | "bad";

const tones: Record<BadgeTone, string> = {
  neutral: "border-line-strong bg-raised text-fg-2",
  signal: "border-signal/30 bg-signal/10 text-signal",
  ok: "border-ok/30 bg-ok/10 text-ok",
  warn: "border-warn/30 bg-warn/10 text-warn",
  bad: "border-bad/35 bg-bad/10 text-bad",
};

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Shows a small state dot before the label. */
  dot?: boolean;
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(({ className, tone = "neutral", dot, children, ...props }, ref) => (
  <span
    ref={ref}
    className={cn(
      "inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-sm border px-1.5 text-xs font-medium leading-none",
      tones[tone],
      className
    )}
    {...props}
  >
    {dot && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
    {children}
  </span>
));
Badge.displayName = "Badge";

/** Maps lifecycle / review / severity words used by the API to a tone. */
export function toneFor(value?: string | null): BadgeTone {
  const v = String(value || "").toLowerCase();
  if (["active", "live", "published", "resolved", "approved", "released", "verified"].includes(v)) return "ok";
  if (["upcoming", "pending", "scheduled", "draft", "medium", "in_progress", "investigating", "frozen"].includes(v)) return "warn";
  if (["high", "critical", "rejected", "failed", "open", "banned"].includes(v)) return "bad";
  return "neutral";
}

/** "in_progress" -> "In progress" */
export function humanize(value?: string | null) {
  const s = String(value || "").replace(/[_-]+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}
