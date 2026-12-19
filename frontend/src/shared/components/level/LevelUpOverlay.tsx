"use client";

import { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface LevelUpEvent {
  previousLevel: number;
  newLevel: number;
  previousTitle: string;
  newTitle: string;
}

const TITLE_COLORS: Record<string, string> = {
  Novice: "from-gray-400 to-gray-200",
  Apprentice: "from-blue-400 to-cyan-300",
  Hacker: "from-green-400 to-emerald-300",
  Elite: "from-amber-400 to-yellow-300",
  Legend: "from-purple-400 to-fuchsia-300",
};

export function LevelUpOverlay() {
  const [queue, setQueue] = useState<LevelUpEvent[]>([]);
  const [current, setCurrent] = useState<LevelUpEvent | null>(null);

  // Listen for level-up custom events dispatched from the notification socket
  useEffect(() => {
    function handleLevelUp(e: Event) {
      const detail = (e as CustomEvent<LevelUpEvent>).detail;
      setQueue((prev) => [...prev, detail]);
    }

    window.addEventListener("level-up", handleLevelUp);
    return () => window.removeEventListener("level-up", handleLevelUp);
  }, []);

  // Process queue
  useEffect(() => {
    if (!current && queue.length > 0) {
      setTimeout(() => {
        setCurrent(queue[0]);
        setQueue((prev) => prev.slice(1));
      }, 0);
    }
  }, [current, queue]);

  // Auto-dismiss after 4 seconds
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setCurrent(null), 4000);
    return () => clearTimeout(timer);
  }, [current]);

  const dismiss = useCallback(() => setCurrent(null), []);

  // Dismiss on keypress
  useEffect(() => {
    if (!current) return;
    const handleKey = (e: KeyboardEvent) => {
      if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) dismiss();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [current, dismiss]);

  if (!current) return null;

  const gradient = TITLE_COLORS[current.newTitle] || TITLE_COLORS.Novice;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={dismiss}
        className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm cursor-pointer"
        role="alert"
        aria-live="assertive"
      >
        <motion.div
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          transition={{ type: "spring", damping: 15, stiffness: 200 }}
          className="text-center"
          onClick={(e) => e.stopPropagation()}
        >
          <>
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="font-mono text-sm uppercase tracking-[0.5em] text-gray-400 mb-3"
            >
              Level Up
            </motion.div>
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", damping: 10 }}
              className={`text-8xl font-black bg-gradient-to-b ${gradient} bg-clip-text text-transparent mb-4`}
            >
              {current.newLevel}
            </motion.div>
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.4 }}
              className={`text-2xl font-bold bg-gradient-to-r ${gradient} bg-clip-text text-transparent`}
            >
              {current.newTitle}
            </motion.div>
            {current.previousTitle !== current.newTitle && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 }}
                className="mt-3 text-sm text-gray-500"
              >
                {current.previousTitle} → {current.newTitle}
              </motion.p>
            )}
          </>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8 }}
            className="mt-6 text-xs text-gray-600"
          >
            Click or press any key to dismiss
          </motion.p>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
