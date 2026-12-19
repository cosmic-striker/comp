"use client";

import { useEffect, useState, ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/lib/cn";
import { X } from "lucide-react";

interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  hideCloseButton?: boolean;
}

export function Dialog({ isOpen, onClose, title, description, children, className, hideCloseButton = false }: DialogProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "dialog-title" : undefined}
      aria-describedby={description ? "dialog-description" : undefined}
    >
      <div 
        className="absolute inset-0 bg-[#000000]/60 backdrop-blur-md animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      
      <div className={cn(
        "relative z-50 w-full max-w-lg mx-4 rounded-[var(--radius-xl)] border border-[var(--color-card-border)] bg-gradient-to-b from-[#11141d] to-[var(--color-card)] p-6 shadow-[var(--shadow-elevation-2)] animate-zoom-in",
        className
      )}>
        {!hideCloseButton && (
          <button 
            onClick={onClose}
            className="absolute right-4 top-4 rounded-md p-1.5 text-[var(--color-muted)] hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        )}
        
        {(title || description) && (
          <div className="mb-6">
            {title && <h2 id="dialog-title" className="text-xl font-semibold tracking-tight text-white">{title}</h2>}
            {description && <p id="dialog-description" className="mt-1.5 text-sm text-[var(--color-muted)]">{description}</p>}
          </div>
        )}
        
        {children}
      </div>
    </div>,
    document.body
  );
}
