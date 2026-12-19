"use client";

import { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

interface CyberBackgroundProps {
  children?: ReactNode;
  className?: string;
  withGrid?: boolean;
  withScanlines?: boolean;
  withVolumetric?: boolean;
}

/**
 * CyberBackground - High-Performance Cyberdeck Viewport Background
 * Engineered for 60 FPS scrolling with zero GPU-burning compositor loops.
 * Complies with Taste-Skill 2.5 perf.md and anti-slop guidelines.
 */
export function CyberBackground({
  children,
  className,
  withGrid = true,
  withScanlines = false,
  withVolumetric = true,
}: CyberBackgroundProps) {
  return (
    <div className={cn("relative min-h-screen bg-[#07080b] text-slate-100", className)}>
      {/* ─── Static Hardware-Accelerated Ambient Backdrop ─── */}
      <div 
        className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden" 
        aria-hidden="true"
      >
        {/* Soft volumetric lighting: Electric Cyan top-center spotlight */}
        {withVolumetric && (
          <>
            <div 
              className="absolute -top-32 left-1/2 -translate-x-1/2 w-[900px] h-[550px]" 
              style={{
                background: "radial-gradient(ellipse 80% 50% at 50% 0%, rgba(6, 182, 212, 0.08) 0%, rgba(6, 182, 212, 0) 75%)",
              }}
            />
            <div 
              className="absolute -bottom-40 right-1/4 w-[600px] h-[500px]" 
              style={{
                background: "radial-gradient(circle, rgba(99, 102, 241, 0.05) 0%, rgba(99, 102, 241, 0) 70%)",
              }}
            />
          </>
        )}

        {/* Static Tactical Hairline Grid (Hardware-Accelerated CSS, Zero Framer Motion Loop) */}
        {withGrid && (
          <div 
            className="absolute inset-0 opacity-[0.04]"
            style={{
              backgroundImage: `
                linear-gradient(to right, rgba(255, 255, 255, 0.8) 1px, transparent 1px),
                linear-gradient(to bottom, rgba(255, 255, 255, 0.8) 1px, transparent 1px)
              `,
              backgroundSize: "36px 36px",
              maskImage: "radial-gradient(ellipse 85% 65% at 50% 30%, black 25%, transparent 85%)",
              WebkitMaskImage: "radial-gradient(ellipse 85% 65% at 50% 30%, black 25%, transparent 85%)",
            }}
          />
        )}

        {/* Optional Ultra-Subtle Scanline Texture */}
        {withScanlines && (
          <div
            className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage: "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0, 0, 0, 1) 2px, rgba(0, 0, 0, 1) 4px)",
            }}
          />
        )}

        {/* Deep Bottom Vignette */}
        <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-[#07080b] to-transparent opacity-95" />
      </div>

      {/* ─── Content Layer ─── */}
      <div className="relative z-10 flex flex-col min-h-screen">
        {children}
      </div>
    </div>
  );
}
