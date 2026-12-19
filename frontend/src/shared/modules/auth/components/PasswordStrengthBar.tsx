"use client";

import { AnimatePresence, motion } from "framer-motion";
import { computePasswordScore, getStrengthLevel } from "../utils/passwordScore";

interface PasswordStrengthBarProps {
  password: string;
}

export function PasswordStrengthBar({ password }: PasswordStrengthBarProps) {
  const score = computePasswordScore(password);
  const { label, colour } = getStrengthLevel(score);

  if (!password) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.2 }}
        className="mt-2"
      >
        <div className="flex w-full gap-1">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-1.5 flex-1 rounded-full transition-colors duration-300"
              style={{ backgroundColor: i < score ? colour : 'rgba(255,255,255,0.1)' }}
            />
          ))}
        </div>
        {label && (
          <p className="mt-1 text-xs font-medium" style={{ color: colour }}>{label}</p>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
