import { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

/** Full-height page frame: header, content and footer stacked on the canvas. */
export function PageFrame({ children, className }: { children?: ReactNode; className?: string }) {
  return <div className={cn("flex min-h-dvh flex-col bg-canvas text-fg", className)}>{children}</div>;
}
