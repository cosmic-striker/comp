"use client";

import { useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, X } from "lucide-react";

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "default";
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) {
        onCancel();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onCancel]);

  const variantStyles = {
    danger: {
      icon: "text-red-400 bg-red-500/10 border-red-500/30",
      button: "bg-red-600 hover:bg-red-500 text-white",
    },
    warning: {
      icon: "text-yellow-400 bg-yellow-500/10 border-yellow-500/30",
      button: "bg-yellow-600 hover:bg-yellow-500 text-white",
    },
    default: {
      icon: "text-purple-400 bg-purple-500/10 border-purple-500/30",
      button: "bg-purple-600 hover:bg-purple-500 text-white",
    },
  };

  const styles = variantStyles[variant];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onCancel}
          />

          {/* Modal */}
          <motion.div
            ref={modalRef}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d1117] p-6 shadow-2xl shadow-purple-500/5"
          >
            {/* Close button */}
            <button
              onClick={onCancel}
              className="absolute right-4 top-4 text-gray-500 hover:text-white transition-colors"
            >
              <X size={16} />
            </button>

            {/* Icon */}
            <div className={`mb-4 flex h-12 w-12 items-center justify-center rounded-xl border ${styles.icon}`}>
              <AlertTriangle size={22} />
            </div>

            {/* Content */}
            <h3 className="text-lg font-bold text-white">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-400">{message}</p>

            {/* Actions */}
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                onClick={onCancel}
                className="rounded-xl border border-white/10 px-4 py-2 text-sm font-medium text-gray-400 transition-all hover:border-white/20 hover:text-white"
              >
                {cancelLabel}
              </button>
              <button
                onClick={onConfirm}
                className={`rounded-xl px-4 py-2 text-sm font-bold transition-all ${styles.button}`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
