"use client";

import { CELL_LEVELS } from "./heatmapUtils";

interface Props {
  cellSize: number;
}

export function HeatmapLegend({ cellSize }: Props) {
  const sz = Math.max(8, Math.min(cellSize, 12));

  return (
    <div className="flex items-center justify-end gap-1.5 text-[11px] text-slate-500">
      <span>Less</span>
      {CELL_LEVELS.map((color, i) => (
        <span
          key={i}
          style={{
            display: "inline-block",
            width: sz,
            height: sz,
            borderRadius: 3,
            background: color,
            border: i === 0 ? "1px solid rgba(255,255,255,0.08)" : undefined,
          }}
        />
      ))}
      <span>More</span>
    </div>
  );
}
