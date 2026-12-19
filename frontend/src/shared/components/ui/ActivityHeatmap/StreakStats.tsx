"use client";

import { motion } from "framer-motion";
import type { StreakStats } from "./heatmapUtils";

interface Props {
  stats: StreakStats;
  months: number;
  loading: boolean;
}

function Stat({ label, value, accent }: { label: string; value: string | number; accent: string }) {
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className={`text-sm font-bold leading-none ${accent}`}>{value}</span>
      <span className="text-[10px] text-slate-600 uppercase tracking-wider">{label}</span>
    </div>
  );
}

export function StreakStatsRow({ stats, months, loading }: Props) {
  if (loading) {
    return (
      <div className="mb-4 flex items-center gap-4">
        <div className="h-7 w-32 rounded bg-white/5 animate-pulse" />
        <div className="ml-auto flex gap-5">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-7 w-16 rounded bg-white/5 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="mb-4 flex flex-wrap items-center justify-between gap-3"
    >
      {/* Left: big solve count */}
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold tracking-tight text-white">
          {stats.totalSolves}
        </span>
        <span className="text-sm text-slate-400">
          solves in the past {months} months
        </span>
      </div>

      {/* Right: stat pills */}
      <div className="flex items-center gap-5">
        <Stat label="Active days"    value={stats.activeDays}    accent="text-white" />
        <Stat label="Cur. streak"    value={`${stats.currentStreak}d`}  accent="text-violet-400" />
        <Stat label="Max streak"     value={`${stats.longestStreak}d`}  accent="text-purple-300" />
      </div>
    </motion.div>
  );
}
