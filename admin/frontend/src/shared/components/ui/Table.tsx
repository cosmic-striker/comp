import { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "@/shared/lib/cn";

/*
 * Plain semantic table. Below md, rows stack into label/value pairs:
 * every <Td> passes `label` so the stacked view can name each value.
 */

export function Table({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-line bg-surface">
      <table className={cn("w-full border-collapse text-sm max-md:block", className)} {...props} />
    </div>
  );
}

export function THead({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("bg-raised max-md:sr-only", className)} {...props} />;
}

export function TBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("max-md:block", className)} {...props} />;
}

export function Tr({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn(
        "border-t border-line transition-colors first:border-t-0 hover:bg-raised/60",
        "max-md:block max-md:px-4 max-md:py-3",
        className
      )}
      {...props}
    />
  );
}

export function Th({ className, align, ...props }: ThHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" }) {
  return (
    <th
      scope="col"
      className={cn(
        "h-9 whitespace-nowrap px-4 text-xs font-medium text-fg-3 md:max-xl:px-3",
        align === "right" ? "text-right" : "text-left",
        className
      )}
      {...props}
    />
  );
}

export function Td({
  className,
  align,
  label,
  primary,
  ...props
}: TdHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right"; label?: string; primary?: boolean }) {
  return (
    <td
      data-label={label}
      className={cn(
        "px-4 py-3 align-middle text-fg-2 md:max-xl:px-3",
        align === "right" ? "text-right" : "text-left",
        "max-md:flex max-md:items-center max-md:justify-between max-md:gap-4 max-md:px-0 max-md:py-1 max-md:text-right",
        primary
          ? "max-md:block max-md:pb-2 max-md:text-left"
          : "max-md:before:shrink-0 max-md:before:font-sans max-md:before:text-xs max-md:before:font-medium max-md:before:text-fg-3 max-md:before:content-[attr(data-label)]",
        className
      )}
      {...props}
    />
  );
}
