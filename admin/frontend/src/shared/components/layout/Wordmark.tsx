import { cn } from "@/shared/lib/cn";

/** ExoQuest mark: a target bracket plus the name, with an optional product label. */
export function Wordmark({ product, className, compact }: { product?: string; className?: string; /** hide the product label below sm */ compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0 text-signal">
        <path d="M2 7V2h5M13 2h5v5M18 13v5h-5M7 18H2v-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square" />
        <rect x="7.5" y="7.5" width="5" height="5" fill="currentColor" />
      </svg>
      <span className="text-[15px] font-semibold tracking-[-0.01em] text-fg">ExoQuest</span>
      {product && (
        <span className={cn("items-center gap-2.5", compact ? "hidden sm:inline-flex" : "inline-flex")}>
          <span aria-hidden="true" className="h-4 w-px bg-line-strong" />
          <span className="text-sm text-fg-2">{product}</span>
        </span>
      )}
    </span>
  );
}
