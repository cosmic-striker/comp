// src/components/layout/PageWrapper.tsx
import { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

interface PageWrapperProps {
  children: ReactNode;
  className?: string;
}

export function PageWrapper({ children, className }: PageWrapperProps) {
  return (
    <div className={cn("relative min-h-screen bg-black", className)}>
      {children}
    </div>
  );
}