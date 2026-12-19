import React from "react";
import { cn } from "@/shared/lib/cn";

interface TerminalBackgroundProps {
  children?: React.ReactNode;
  className?: string;
  withGrid?: boolean;
}

export function TerminalBackground({
  children,
  className,
  withGrid = true,
}: TerminalBackgroundProps) {
  return (
    <div
      className={cn(
        "relative min-h-screen bg-[#09090b] text-slate-300 font-sans selection:bg-emerald-500/30 selection:text-emerald-100",
        className
      )}
    >
      <div className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden">
        {/* Base dark canvas */}
        <div className="absolute inset-0 bg-[#09090b]" />

        {/* Minimal dot matrix background */}
        {withGrid && (
          <div
            className="absolute inset-0 opacity-[0.15]"
            style={{
              backgroundImage: "radial-gradient(circle at center, #10b981 1px, transparent 1px)",
              backgroundSize: "24px 24px",
            }}
          />
        )}

        {/* Very subtle glow in center-top to highlight hero area */}
        <div className="absolute left-1/2 top-[-200px] h-[500px] w-[800px] -translate-x-1/2 rounded-full" style={{ background: "radial-gradient(closest-side, rgba(16,185,129,0.05), transparent)" }} />
      </div>

      <div className="relative z-10 flex flex-col min-h-screen">{children}</div>
    </div>
  );
}
