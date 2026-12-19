"use client";

import { FormEventHandler, ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { useOverlay } from "./Dialog";

interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  /** Shown beside the title, e.g. an ID badge. */
  meta?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** When set, the sheet body and footer are wrapped in a <form>. */
  onSubmit?: FormEventHandler<HTMLFormElement>;
  className?: string;
}

/** Right-side panel for long forms; full screen on phones. */
export function Sheet({ isOpen, onClose, title, description, meta, children, footer, onSubmit, className }: SheetProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  useOverlay(isOpen && mounted, onClose, panelRef);

  if (!mounted || !isOpen) return null;

  const content = (
    <>
      <div data-overlay-body className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
        {children}
      </div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-raised px-5 py-3 sm:px-6">{footer}</div>}
    </>
  );

  return createPortal(
    <div data-overlay-root className="fixed inset-0 z-[100] flex justify-end">
      <div className="absolute inset-0 animate-fade-in bg-black/65" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "relative flex h-dvh w-full max-w-2xl animate-sheet-in flex-col border-l border-line-strong bg-surface shadow-float outline-none",
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line bg-raised px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="text-base font-semibold text-fg">
                {title}
              </h2>
              {meta}
            </div>
            {description && (
              <p id={descId} className="mt-1 text-sm text-fg-2">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-highlight hover:text-fg"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {onSubmit ? (
          <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
            {content}
          </form>
        ) : (
          content
        )}
      </div>
    </div>,
    document.body
  );
}
