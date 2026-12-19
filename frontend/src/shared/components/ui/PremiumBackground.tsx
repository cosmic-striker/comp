"use client";

import { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

interface PremiumBackgroundProps {
  children?: ReactNode;
  className?: string;
  withGrid?: boolean;
  withNoise?: boolean;
}

export function PremiumBackground({ 
  children, 
  className,
  withGrid = true,
  withNoise = true
}: PremiumBackgroundProps) {
  return (
    <div className={cn("relative min-h-screen bg-[#000000] text-white selection:bg-white/30 selection:text-white overflow-x-hidden", className)}>
      
      <div className="fixed inset-0 z-0 pointer-events-none select-none">
        {/* Soft top spotlight */}
        <div className="absolute top-[-20%] left-1/2 w-[800px] h-[600px] -translate-x-1/2 rounded-[100%] bg-white/5 opacity-50 blur-[120px]" />
        
        {/* Subtle procedural grid */}
        {withGrid && (
          <div 
            className="absolute inset-0 opacity-[0.15]"
            style={{
              backgroundImage: `
                linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px),
                linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)
              `,
              backgroundSize: '48px 48px',
              maskImage: 'radial-gradient(ellipse at center top, black 20%, transparent 70%)',
              WebkitMaskImage: 'radial-gradient(ellipse at center top, black 20%, transparent 70%)',
            }}
          />
        )}
        
        {/* SVG Noise overlay for premium texture and avoiding banding */}
        {withNoise && (
          <div className="absolute inset-0 opacity-[0.03] mix-blend-screen">
            <svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg" className="w-full h-full opacity-50">
              <filter id="noiseFilter">
                <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="3" stitchTiles="stitch" />
              </filter>
              <rect width="100%" height="100%" filter="url(#noiseFilter)" />
            </svg>
          </div>
        )}
      </div>

      <div className="relative z-10 flex flex-col min-h-screen">
        {children}
      </div>
    </div>
  );
}
