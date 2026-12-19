"use client";

import { KeyboardEvent, ReactNode, useRef } from "react";
import { cn } from "@/shared/lib/cn";

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  /** Prefix for tab/panel ids so panels can reference their tab. */
  idPrefix: string;
  /** Panel id prefix when it differs from idPrefix (two tablists controlling one panel). */
  panelPrefix?: string;
  orientation?: "horizontal" | "vertical";
  /** "line" = underline tabs, "rail" = vertical nav list, "pill" = compact toggle. */
  appearance?: "line" | "rail" | "pill";
  className?: string;
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

/** ARIA tablist with roving focus (arrow keys, Home, End). Panels are rendered by the caller. */
export function Tabs<T extends string>({ items, value, onChange, ariaLabel, idPrefix, panelPrefix, orientation = "horizontal", appearance = "line", className }: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const vertical = orientation === "vertical";

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = vertical ? "ArrowDown" : "ArrowRight";
    const prev = vertical ? "ArrowUp" : "ArrowLeft";
    let target = -1;
    if (e.key === next) target = (index + 1) % items.length;
    else if (e.key === prev) target = (index - 1 + items.length) % items.length;
    else if (e.key === "Home") target = 0;
    else if (e.key === "End") target = items.length - 1;
    if (target < 0) return;
    e.preventDefault();
    refs.current[target]?.focus();
    reveal(refs.current[target]);
    onChange(items[target].id);
  };

  // Keep the active tab visible inside a horizontally scrolling strip.
  const reveal = (el: HTMLElement | null | undefined) => {
    if (appearance === "line") el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation={orientation}
      className={cn(
        appearance === "line" && "flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]",
        appearance === "rail" && "flex flex-col gap-0.5",
        appearance === "pill" && "inline-flex rounded-md border border-line bg-canvas p-0.5",
        className
      )}
    >
      {items.map((item, i) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={tabId(idPrefix, item.id)}
            aria-selected={selected}
            aria-controls={panelId(panelPrefix ?? idPrefix, item.id)}
            tabIndex={selected ? 0 : -1}
            onClick={(e) => {
              reveal(e.currentTarget);
              onChange(item.id);
            }}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "group inline-flex shrink-0 items-center gap-2 whitespace-nowrap font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal",
              appearance === "line" &&
                cn(
                  "relative h-11 px-3 text-sm",
                  "after:absolute after:inset-x-2 after:bottom-[-1px] after:h-0.5 after:rounded-full",
                  selected ? "text-fg after:bg-signal" : "text-fg-2 hover:text-fg after:bg-transparent"
                ),
              appearance === "rail" &&
                cn(
                  "relative h-9 w-full rounded-md px-3 text-sm",
                  selected ? "bg-highlight text-fg before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-signal" : "text-fg-2 hover:bg-raised hover:text-fg"
                ),
              appearance === "pill" && cn("h-10 rounded px-3 text-label md:h-8", selected ? "bg-highlight text-fg" : "text-fg-2 hover:text-fg")
            )}
          >
            {item.icon && <span className={cn("shrink-0", selected ? "text-signal" : "text-fg-3 group-hover:text-fg-2")}>{item.icon}</span>}
            <span className={cn(appearance === "rail" && "flex-1 text-left")}>{item.label}</span>
            {typeof item.count === "number" && (
              <span className={cn("font-mono text-xs tabular-nums", selected ? "text-fg-2" : "text-fg-3")}>{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

/** Single-choice toggle (radiogroup) for filters and modes. */
export function SegmentedControl<T extends string>({ options, value, onChange, ariaLabel, className }: SegmentedControlProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let target = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") target = (index + 1) % options.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") target = (index - 1 + options.length) % options.length;
    if (target < 0) return;
    e.preventDefault();
    refs.current[target]?.focus();
    onChange(options[target].value);
  };
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("inline-flex max-w-full overflow-x-auto rounded-md border border-line bg-canvas p-0.5 [scrollbar-width:none]", className)}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-3 text-label font-medium transition-colors duration-150 md:h-8",
              "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal",
              selected ? "bg-highlight text-fg" : "text-fg-2 hover:text-fg"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
