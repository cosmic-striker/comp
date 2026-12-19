"use client";

import { ReactNode, useId } from "react";
import { cn } from "@/shared/lib/cn";

/** Settings row: heading and explanation on the left, fields on the right (stacked below xl). */
export function SettingsSection({ title, description, children }: { title: ReactNode; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-line py-6 first:border-t-0 first:pt-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-10">
      <div>
        <h3 className="text-base font-semibold text-fg">{title}</h3>
        {description && <p className="mt-1 max-w-[40ch] text-sm leading-relaxed text-fg-2">{description}</p>}
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

interface ChoiceGroupProps<T extends string> {
  label: ReactNode;
  options: Array<{ value: T; label: ReactNode; description?: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  columns?: 2 | 3 | 4;
}

/** Single choice shown as bordered options (radiogroup). */
export function ChoiceGroup<T extends string>({ label, options, value, onChange, columns = 2 }: ChoiceGroupProps<T>) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id}>
      <p id={id} className="mb-1.5 text-label font-medium text-fg">
        {label}
      </p>
      <div className={cn("grid gap-2", columns === 2 && "sm:grid-cols-2", columns === 3 && "sm:grid-cols-3", columns === 4 && "grid-cols-2 sm:grid-cols-4")}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(o.value)}
              className={cn(
                "flex min-h-10 flex-col items-start justify-center rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                selected ? "border-signal bg-signal/[0.06]" : "border-line-strong bg-canvas hover:border-fg-3/60"
              )}
            >
              <span className={cn("text-sm", selected ? "font-medium text-fg" : "text-fg-2")}>{o.label}</span>
              {o.description && <span className="mt-0.5 text-xs leading-snug text-fg-3">{o.description}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
