import test from "node:test";
import assert from "node:assert/strict";
import {
  toKey,
  getLevel,
  buildGrid,
  computeStreaks,
} from "../src/shared/components/ui/ActivityHeatmap/heatmapUtils.ts";

function dayKey(offsetDays: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return toKey(d);
}

test("toKey formats a date as YYYY-MM-DD", () => {
  assert.equal(toKey(new Date("2026-03-04T12:00:00Z")), "2026-03-04");
});

test("getLevel buckets solve counts into six levels", () => {
  assert.equal(getLevel(0), 0);
  assert.equal(getLevel(1), 1);
  assert.equal(getLevel(3), 2);
  assert.equal(getLevel(6), 3);
  assert.equal(getLevel(9), 4);
  assert.equal(getLevel(10), 5);
});

test("buildGrid produces complete weeks of seven cells", () => {
  const grid = buildGrid({}, 1);
  assert.equal(grid.cells.length, grid.totalCols * 7);
  assert.equal(grid.cells.length % 7, 0);
});

test("buildGrid applies raw counts and levels for today", () => {
  const grid = buildGrid({ [dayKey(0)]: 7 }, 1);
  const today = grid.cells.find((c) => c.dateKey === dayKey(0));
  assert.ok(today);
  assert.equal(today!.count, 7);
  assert.equal(today!.level, 4);
});

test("computeStreaks totals solves and active days", () => {
  const stats = computeStreaks({ [dayKey(-2)]: 2, [dayKey(-1)]: 3 }, 3);
  assert.equal(stats.totalSolves, 5);
  assert.equal(stats.activeDays, 2);
});

test("computeStreaks counts current streak including yesterday when today is empty", () => {
  const stats = computeStreaks({ [dayKey(-2)]: 1, [dayKey(-1)]: 1 }, 3);
  assert.equal(stats.currentStreak, 2);
});

test("computeStreaks counts current streak when today is solved", () => {
  const stats = computeStreaks({ [dayKey(-1)]: 1, [dayKey(0)]: 1 }, 3);
  assert.equal(stats.currentStreak, 2);
});

test("computeStreaks computes longest streak across a gap", () => {
  const stats = computeStreaks(
    { [dayKey(-5)]: 1, [dayKey(-4)]: 1, [dayKey(-3)]: 1, [dayKey(-1)]: 1 },
    3
  );
  assert.equal(stats.longestStreak, 3);
});
