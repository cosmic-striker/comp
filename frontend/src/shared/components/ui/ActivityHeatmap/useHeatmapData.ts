"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import apiClient from "@/shared/lib/apiClient";
import { useFeatures } from "@/shared/lib/useFeatures";
import { buildGrid, computeStreaks, type GridResult, type StreakStats } from "./heatmapUtils";

const POLL_INTERVAL_MS = 60_000; // 60 s

export interface HeatmapData {
  rawData: Record<string, number>;
  grid: GridResult;
  stats: StreakStats;
  months: number;
  loading: boolean;
  refresh: () => void;
}

export function useHeatmapData(): HeatmapData {
  const features = useFeatures();
  const enabled = features.profile_heatmap === true;
  const [rawData, setRawData] = useState<Record<string, number>>({});
  const [loading, setLoading]  = useState(true);
  const [months, setMonths]    = useState(6);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await apiClient.get<Record<string, number>>("/api/profile/heatmap");
      setRawData(res.data ?? {});
    } catch {
      // Silently fail — keep previous data
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  // ── Initial fetch + polling ────────────────────────────────────────────────
  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    fetchData();
    pollRef.current = setInterval(fetchData, POLL_INTERVAL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [fetchData, enabled]);

  // ── Responsive month count ─────────────────────────────────────────────────
  useEffect(() => {
    const update = () => {
      if (window.innerWidth < 480)       setMonths(3);
      else if (window.innerWidth < 768)  setMonths(5);
      else if (window.innerWidth < 1280) setMonths(7);
      else                               setMonths(10);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // ── Derived: grid + stats (memoised) ──────────────────────────────────────
  const grid  = useMemo(() => buildGrid(rawData, months), [rawData, months]);
  const stats = useMemo(() => computeStreaks(rawData, months), [rawData, months]);

  return { rawData, grid, stats, months, loading, refresh: fetchData };
}
