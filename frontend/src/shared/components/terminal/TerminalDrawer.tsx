"use client";

import { motion, AnimatePresence } from "framer-motion";
import { X, Minus, ChevronUp, Columns, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useFeatures } from "@/shared/lib/useFeatures";

const TerminalShell = dynamic(() => import("./TerminalShell").then(mod => mod.TerminalShell), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-[#050505]">
      <Loader2 className="h-6 w-6 animate-spin text-purple-500" />
    </div>
  )
});

interface TerminalDrawerProps {
  open: boolean;
  onClose: () => void;
  challengeId?: string;
}

export function TerminalDrawer({ open, onClose, challengeId }: TerminalDrawerProps) {
  const features = useFeatures();
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  const [minimized, setMinimized] = useState(false);
  const [split, setSplit] = useState(false);

  if (features.challenge_instances !== true) return null;

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="terminal-panel"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: minimized ? 160 : 480, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ type: "tween", duration: 0.2, ease: "easeInOut" }}
          className="flex-shrink-0 border-l border-white/10 bg-[#0a0e14] overflow-hidden"
          style={{ minWidth: 0 }}
        >
          <div className={`relative flex flex-col h-full ${minimized ? "w-[160px]" : "w-[480px]"}`}>
            <div className="flex items-center justify-between border-b border-white/10 bg-[#0d1117] px-4 py-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-green-400 shadow-[0_0_6px_rgba(74,222,128,0.6)]" />
                <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-gray-400">
                  Web Shell
                </span>
                {challengeId && (
                  <span className="rounded bg-purple-500/20 px-1.5 py-0.5 font-mono text-[10px] text-purple-300">
                    {challengeId}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setSplit(s => !s)}
                  title={split ? "Unsplit" : "Split"}
                  className={`rounded p-1 text-gray-600 transition-colors hover:bg-white/10 hover:text-yellow-400 ${split ? "text-yellow-400" : ""}`}
                >
                  <Columns size={13} />
                </button>
                <button
                  onClick={() => setMinimized(m => !m)}
                  title={minimized ? "Restore" : "Minimize"}
                  className="rounded p-1 text-gray-600 transition-colors hover:bg-white/10 hover:text-yellow-400"
                >
                  {minimized ? <ChevronUp size={13} /> : <Minus size={13} />}
                </button>
                <button
                  onClick={onClose}
                  title="Close (Esc)"
                  className="rounded p-1 text-gray-600 transition-colors hover:bg-white/10 hover:text-red-400"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            <div className={`flex-1 min-h-0 ${minimized ? "p-3" : ""}`}>
              {minimized ? (
                <div className="flex h-full flex-col items-start gap-2 overflow-hidden">
                  <div className="font-mono text-[12px] text-gray-300">Terminal minimized</div>
                  <div className="text-xs text-gray-500">Click restore to expand</div>
                </div>
              ) : (
                (split ? (
                  <div className="flex h-full">
                    <div className="w-1/2 border-r border-white/5">
                      <TerminalShell
                        challengeId={challengeId}
                        onExit={onClose}
                        className="h-full"
                      />
                    </div>
                    <div className="w-1/2">
                      <TerminalShell
                        challengeId={challengeId}
                        onExit={onClose}
                        className="h-full"
                      />
                    </div>
                  </div>
                ) : (
                  <TerminalShell
                    challengeId={challengeId}
                    onExit={onClose}
                    className="h-full"
                  />
                ))
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}