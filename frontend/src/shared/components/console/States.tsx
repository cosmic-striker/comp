import { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { cn } from "@/shared/lib/cn";

/* Page header: the page's own title, no eyebrow. */
export function PageHeader({ title, description, actions, meta, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-fg text-balance">{title}</h1>
        {description && <p className="mt-1.5 max-w-[68ch] text-sm leading-relaxed text-fg-2">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-2">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* Section header inside a page or tab. */
export function SectionHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h2 className="text-lg font-semibold text-fg">{title}</h2>
        {description && <p className="mt-1 max-w-[68ch] text-sm text-fg-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, body, action, icon, className }: { title: ReactNode; body?: ReactNode; action?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center rounded-lg border border-dashed border-line-strong px-6 py-12 text-center", className)}>
      {icon && <div className="mb-3 text-fg-3">{icon}</div>}
      <p className="text-sm font-medium text-fg">{title}</p>
      {body && <p className="mt-1 max-w-[52ch] text-sm leading-relaxed text-fg-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse-slow rounded bg-highlight", className)} />;
}

const alertTones = {
  info: { box: "border-signal/30 bg-signal/[0.06]", icon: Info, iconClass: "text-signal" },
  ok: { box: "border-ok/30 bg-ok/[0.06]", icon: CheckCircle2, iconClass: "text-ok" },
  warn: { box: "border-warn/30 bg-warn/[0.06]", icon: AlertTriangle, iconClass: "text-warn" },
  bad: { box: "border-bad/35 bg-bad/[0.06]", icon: XCircle, iconClass: "text-bad" },
} as const;

export function InlineAlert({
  tone = "info",
  title,
  children,
  action,
  className,
  live,
}: {
  tone?: keyof typeof alertTones;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Announce to screen readers when it appears. */
  live?: boolean;
}) {
  const t = alertTones[tone];
  const Icon = t.icon;
  return (
    <div
      role={live ? (tone === "bad" ? "alert" : "status") : undefined}
      className={cn("flex gap-3 rounded-md border px-3.5 py-3 text-sm", t.box, className)}
    >
      <Icon size={16} aria-hidden="true" className={cn("mt-0.5 shrink-0", t.iconClass)} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium text-fg">{title}</p>}
        {children && <div className={cn("leading-relaxed text-fg-2", title && "mt-0.5")}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

/* Label/value list for details (schedule, summary). */
export function KeyValue({ items, className }: { items: Array<{ label: ReactNode; value: ReactNode; mono?: boolean }>; className?: string }) {
  return (
    <dl className={cn("divide-y divide-line", className)}>
      {items.map((it, i) => (
        <div key={i} className="flex items-baseline justify-between gap-6 py-2.5 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-sm text-fg-2">{it.label}</dt>
          <dd className={cn("min-w-0 text-right text-sm text-fg", it.mono && "font-mono text-label tabular-nums break-words")}>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* One bordered row of figures; no icons, no colour coding. */
export function StatStrip({ items, className }: { items: Array<{ label: ReactNode; value: ReactNode; tone?: "bad" | "warn" }>; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-3 xl:grid-cols-6", className)}>
      {items.map((it, i) => (
        <div key={i} className="border-line px-4 py-3.5 max-sm:[&:nth-child(n+3)]:border-t max-sm:[&:nth-child(even)]:border-l sm:max-xl:[&:nth-child(n+4)]:border-t sm:max-xl:[&:not(:nth-child(3n+1))]:border-l xl:[&:not(:first-child)]:border-l">
          <dt className="text-xs text-fg-3">{it.label}</dt>
          <dd className={cn("mt-1 font-mono text-xl font-medium tabular-nums text-fg", it.tone === "bad" && "text-bad", it.tone === "warn" && "text-warn")}>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
