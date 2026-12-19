"use client";

import { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { motion, HTMLMotionProps } from "framer-motion";

interface PremiumCardProps extends HTMLMotionProps<"div"> {
  children?: ReactNode;
  className?: string;
  interactive?: boolean;
  variant?: string;
  glowing?: boolean;
}

export function PremiumCard({ 
  children, 
  className,
  interactive = false,
  ...props 
}: PremiumCardProps) {
  const baseClasses = cn(
    "relative overflow-hidden rounded-2xl bg-[#0d0f17]",
    "border border-white/[0.07]",
    "shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)]",
    interactive && "hover:border-white/[0.14] hover:bg-[#111420] transition-all duration-150",
    className
  );

  if (interactive) {
    return (
      <motion.div
        whileHover={{ y: -2 }}
        whileTap={{ y: 0, scale: 0.985 }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
        className={baseClasses}
        {...props}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <div className={baseClasses} {...props as any}>
      {children}
    </div>
  );
}
