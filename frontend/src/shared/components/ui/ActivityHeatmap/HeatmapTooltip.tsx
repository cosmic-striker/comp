"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { CellData } from "./heatmapUtils";

interface Props {
  cell: CellData | null;
  x: number;
  y: number;
  containerWidth: number;
}

const MONTH_NAMES = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];
const DAY_NAMES = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

export function HeatmapTooltip({ cell, x, y, containerWidth }: Props) {
  if (!cell) return null;

  const flipX = x > containerWidth * 0.72;
  const fmt = `${DAY_NAMES[cell.date.getDay()]}, ${MONTH_NAMES[cell.date.getMonth()]} ${cell.date.getDate()}, ${cell.date.getFullYear()}`;

  return (
    <AnimatePresence>
      {cell && (
        <motion.div
          key={cell.dateKey}
          initial={{ opacity: 0, y: 4, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.96 }}
          transition={{ duration: 0.12, ease: "easeOut" }}
          className="pointer-events-none absolute z-50"
          style={{
            left: flipX ? undefined : x + 10,
            right: flipX ? containerWidth - x + 10 : undefined,
            top: y - 52,
          }}
        >
          <div className="rounded-lg border border-white/10 bg-[#11141f]/95 px-3 py-2 text-xs shadow-2xl backdrop-blur-sm">
            {/* Date */}
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-violet-400">
              {fmt}
            </p>
            {/* Count */}
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-base font-bold text-white leading-none">
                {cell.count}
              </span>
              <span className="text-slate-400">
                {cell.count === 1 ? "challenge" : "challenges"}
              </span>
            </div>
            {cell.count === 0 && (
              <p className="mt-0.5 text-slate-600">No activity</p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
