import { cn } from "@/shared/lib/cn";
import { HTMLAttributes } from "react";

export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse-slow rounded-[var(--radius-md)] bg-[var(--color-muted)]/20", className)}
      {...props}
    />
  );
}
