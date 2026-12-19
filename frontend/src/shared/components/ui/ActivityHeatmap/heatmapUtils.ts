// ─── Heatmap Utilities ───────────────────────────────────────────────────────
// Pure functions — no React, no side-effects.

export const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ── Colour scale (ExoQuest violet palette) ───────────────────────────────────
export const CELL_LEVELS = [
  "rgba(255,255,255,0.05)",   // 0 – no activity
  "rgba(139,92,246,0.25)",    // 1 – 1 solve
  "rgba(139,92,246,0.50)",    // 2 – 2–3 solves
  "rgba(139,92,246,0.80)",    // 3 – 4–6 solves
  "rgb(167,139,250)",         // 4 – 7–9 solves
  "rgb(216,180,254)",         // 5 – 10+ solves (max)
] as const;

export type CellLevel = 0 | 1 | 2 | 3 | 4 | 5;

// ── Types ────────────────────────────────────────────────────────────────────
export interface CellData {
  date: Date;
  dateKey: string;   // "YYYY-MM-DD"
  count: number;
  col: number;
  row: number;       // 0 = Sun … 6 = Sat
  level: CellLevel;
}

export interface MonthLabel {
  label: string;
  col: number;
}

export interface QuarterLabel {
  label: string;
  col: number;
}

export interface GridResult {
  cells: CellData[];
  monthLabels: MonthLabel[];
  quarterLabels: QuarterLabel[];
  totalCols: number;
}

export interface StreakStats {
  totalSolves: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export function toKey(d: Date): string {
  return d.toISOString().split("T")[0];
}

export function getLevel(count: number): CellLevel {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3)  return 2;
  if (count <= 6)  return 3;
  if (count <= 9)  return 4;
  return 5;
}

// ── Grid builder ─────────────────────────────────────────────────────────────
/**
 * Builds a full week-column grid for the given number of months.
 * Starts on the Sunday of the first week of `months` ago,
 * ends on the Saturday of the week containing today.
 */
export function buildGrid(
  rawData: Record<string, number>,
  months: number,
): GridResult {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // First day of the window
  const windowStart = new Date(today);
  windowStart.setMonth(windowStart.getMonth() - (months - 1));
  windowStart.setDate(1);

  // Rewind to the Sunday of that week
  const startSun = new Date(windowStart);
  startSun.setDate(startSun.getDate() - startSun.getDay());

  // Forward to the Saturday of the current week
  const endSat = new Date(today);
  endSat.setDate(endSat.getDate() + (6 - endSat.getDay()));

  const cells: CellData[] = [];
  const monthLabels: MonthLabel[] = [];
  const quarterLabels: QuarterLabel[] = [];
  let lastMonth = -1;
  let lastQuarter = -1;
  let col = 0;

  const cur = new Date(startSun);

  while (cur <= endSat) {
    for (let row = 0; row < 7; row++) {
      const d = new Date(cur);
      d.setDate(d.getDate() + row);
      const key = toKey(d);
      const count = rawData[key] ?? 0;

      // Month label on first row (Sunday) when month changes and date >= window start
      if (row === 0 && d.getMonth() !== lastMonth && d >= windowStart) {
        monthLabels.push({ label: MONTH_LABELS[d.getMonth()], col });
        lastMonth = d.getMonth();
        
        // Also check if quarter changes
        const q = Math.floor(d.getMonth() / 3) + 1;
        if (q !== lastQuarter) {
          quarterLabels.push({ label: `Q${q}`, col });
          lastQuarter = q;
        }
      }

      cells.push({ date: d, dateKey: key, count, col, row, level: getLevel(count) });
    }
    cur.setDate(cur.getDate() + 7);
    col++;
  }

  return { cells, monthLabels, quarterLabels, totalCols: col };
}

// ── Streak computation ────────────────────────────────────────────────────────
/**
 * Computes streaks from a raw date→count map.
 * "Current streak" counts backwards from today (or yesterday if today has 0).
 */
export function computeStreaks(
  rawData: Record<string, number>,
  months: number,
): StreakStats {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const windowStart = new Date(today);
  windowStart.setMonth(windowStart.getMonth() - (months - 1));
  windowStart.setDate(1);

  let totalSolves = 0;
  let activeDays = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  // Walk forward day-by-day to compute longest streak and totals
  for (const d = new Date(windowStart); d <= today; d.setDate(d.getDate() + 1)) {
    const c = rawData[toKey(d)] ?? 0;
    totalSolves += c;
    if (c > 0) {
      activeDays++;
      runningStreak++;
      longestStreak = Math.max(longestStreak, runningStreak);
    } else {
      runningStreak = 0;
    }
  }

  // Current streak: walk backwards from today
  let currentStreak = 0;
  const probe = new Date(today);
  while (true) {
    const c = rawData[toKey(probe)] ?? 0;
    if (c > 0) {
      currentStreak++;
      probe.setDate(probe.getDate() - 1);
    } else {
      // Allow a one-day gap (today might not be solved yet)
      if (probe.getTime() === today.getTime()) {
        probe.setDate(probe.getDate() - 1);
        const yesterday = rawData[toKey(probe)] ?? 0;
        if (yesterday > 0) {
          currentStreak++;
          probe.setDate(probe.getDate() - 1);
          continue;
        }
      }
      break;
    }
  }

  return { totalSolves, activeDays, currentStreak, longestStreak };
}
