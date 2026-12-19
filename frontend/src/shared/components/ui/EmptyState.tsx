"use client";

import { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { Ghost } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ 
  title, 
  description, 
  icon = <Ghost className="w-8 h-8 text-[var(--color-muted)]" />, 
  action, 
  className 
}: EmptyStateProps) {
  return (
    <div className={cn(
      "relative flex flex-col items-center justify-center p-12 text-center overflow-hidden rounded-[var(--radius-xl)] border border-[var(--color-card-border)] bg-[var(--color-card)]",
      className
    )}>
      {/* Background radial gradient for subtle depth */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[var(--color-primary)]/10 via-transparent to-transparent opacity-50 pointer-events-none" />
      
      {/* Icon container with glassmorphism */}
      <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-glass-border)] bg-[var(--color-glass)] backdrop-blur-md shadow-[0_0_20px_rgba(255,255,255,0.02)]">
        {icon}
      </div>
      
      <h3 className="relative text-lg font-semibold text-white tracking-tight">{title}</h3>
      {description && (
        <p className="relative mt-2 text-sm text-[var(--color-muted)] max-w-sm">
          {description}
        </p>
      )}
      
      {action && <div className="relative mt-6">{action}</div>}
    </div>
  );
}
