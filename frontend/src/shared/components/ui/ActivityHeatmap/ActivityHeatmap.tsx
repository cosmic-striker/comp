"use client";

import { useHeatmapData } from "./useHeatmapData";
import { HeatmapGrid }    from "./HeatmapGrid";
import { StreakStatsRow } from "./StreakStats";
import { useFeatures } from "@/shared/lib/useFeatures";

interface Props {
  className?: string;
}

export function ActivityHeatmap({ className = "" }: Props) {
  const features = useFeatures();
  const { grid, stats, months, loading } = useHeatmapData();

  if (features.profile_heatmap !== true) return null;

  return (
    <div
      className={`${className} w-full overflow-hidden rounded-xl border border-white/[0.06] bg-[#0a0d12] px-5 pt-5 pb-4`}
    >
      {/* ── Section label ─────────────────────────────────────────────────── */}
      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
        Activity Calendar
      </p>

      {/* ── Header stats ──────────────────────────────────────────────────── */}
      <StreakStatsRow stats={stats} months={months} loading={loading} />

      {/* ── Grid (fills full card width) ──────────────────────────────────── */}
      <HeatmapGrid grid={grid} loading={loading} />
    </div>
  );
}
