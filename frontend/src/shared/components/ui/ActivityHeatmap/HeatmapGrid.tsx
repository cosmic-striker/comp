"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CELL_LEVELS, DAY_LABELS, type CellData, type GridResult } from "./heatmapUtils";
import { HeatmapTooltip } from "./HeatmapTooltip";
import { HeatmapLegend } from "./HeatmapLegend";

// Layout constants (SVG coordinate space)
const GAP         = 3;   // px gap between cells
const LEFT_MARGIN = 26;  // reserved for day labels (Mon/Wed/Fri)
const TOP_MARGIN  = 35;  // reserved for quarter & month labels
const MIN_CELL    = 8;   // floor so cells are always legible

interface Props {
  grid: GridResult;
  loading?: boolean;
}

// ── Glow filter for hovered cell ─────────────────────────────────────────────
const SVG_DEFS = (
  <defs>
    <filter id="eq-cell-glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="2.5" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  </defs>
);

export function HeatmapGrid({ grid, loading = false }: Props) {
  const wrapperRef   = useRef<HTMLDivElement>(null);
  const [width, setWidth]       = useState(0);
  const [hoveredCell, setHovered] = useState<CellData | null>(null);
  const [tipPos, setTipPos]     = useState({ x: 0, y: 0 });

  // ── ResizeObserver ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!wrapperRef.current) return;
    const ro = new ResizeObserver(entries => {
      const w = entries[0].contentRect.width;
      if (w > 0) setWidth(w);
    });
    ro.observe(wrapperRef.current);
    return () => ro.disconnect();
  }, []);

  // ── Derived layout ──────────────────────────────────────────────────────────
  const { totalCols } = grid;
  // Cell size that fills the available width exactly
  const rawCell = width > 0
    ? Math.floor((width - LEFT_MARGIN - GAP * (totalCols - 1)) / totalCols)
    : 13;
  const cellSize = Math.max(MIN_CELL, rawCell);
  const step     = cellSize + GAP;

  const svgW = LEFT_MARGIN + totalCols * step;
  const svgH = TOP_MARGIN + 7 * step;

  // ── Mouse handling ──────────────────────────────────────────────────────────
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;

      // Map screen px → SVG coords (accounting for viewBox scale)
      const scaleX = svgW / rect.width;
      const scaleY = svgH / rect.height;
      const svgX   = (e.clientX - rect.left) * scaleX;
      const svgY   = (e.clientY - rect.top)  * scaleY;

      const col = Math.floor((svgX - LEFT_MARGIN) / step);
      const row = Math.floor((svgY - TOP_MARGIN)  / step);

      const hit = grid.cells.find(c => c.col === col && c.row === row) ?? null;
      setHovered(hit);
      setTipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    },
    [grid.cells, svgW, svgH, step],
  );

  const handleMouseLeave = useCallback(() => setHovered(null), []);

  // ── Loading skeleton ────────────────────────────────────────────────────────
  if (loading && width === 0) {
    return (
      <div ref={wrapperRef} className="w-full" style={{ minHeight: svgH || 140 }}>
        <div className="h-full w-full rounded bg-white/[0.03] animate-pulse" />
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="relative w-full select-none" style={{ minHeight: svgH }}>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        width="100%"
        height={svgH}
        style={{ display: "block", overflow: "visible" }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {SVG_DEFS}

        {/* ── Quarter labels and lines ─────────────────────────────────────── */}
        {grid.quarterLabels.map(({ label, col }) => (
          <g key={`q-${col}`}>
            <text
              x={LEFT_MARGIN + col * step}
              y={TOP_MARGIN - 20}
              fontSize={11}
              fontWeight="bold"
              fill="rgba(255,255,255,0.70)"
              fontFamily="inherit"
            >
              {label}
            </text>
            {/* Draw a subtle vertical line separator before the quarter (unless it's the first column) */}
            {col > 0 && (
              <line 
                x1={LEFT_MARGIN + col * step - GAP / 2} 
                y1={TOP_MARGIN - 25} 
                x2={LEFT_MARGIN + col * step - GAP / 2} 
                y2={svgH - 25} 
                stroke="rgba(255,255,255,0.06)" 
                strokeWidth={1} 
              />
            )}
          </g>
        ))}

        {/* ── Month labels ─────────────────────────────────────────────────── */}
        {grid.monthLabels.map(({ label, col }) => (
          <text
            key={`m-${col}`}
            x={LEFT_MARGIN + col * step}
            y={TOP_MARGIN - 5}
            fontSize={10}
            fill="rgba(255,255,255,0.40)"
            fontFamily="inherit"
          >
            {label}
          </text>
        ))}

        {/* ── Day labels (Mon / Wed / Fri) ──────────────────────────────────── */}
        {[1, 3, 5].map(row => (
          <text
            key={`d-${row}`}
            x={LEFT_MARGIN - 5}
            y={TOP_MARGIN + row * step + cellSize - 1}
            fontSize={9}
            textAnchor="end"
            fill="rgba(255,255,255,0.28)"
            fontFamily="inherit"
          >
            {DAY_LABELS[row].slice(0, 1)}
          </text>
        ))}

        {/* ── Cells ────────────────────────────────────────────────────────── */}
        {grid.cells.map((cell) => {
          const x = LEFT_MARGIN + cell.col * step;
          const y = TOP_MARGIN  + cell.row * step;
          const isHovered = hoveredCell?.dateKey === cell.dateKey && hoveredCell?.row === cell.row;
          const color = CELL_LEVELS[cell.level];

          return (
            <motion.rect
              key={`${cell.col}-${cell.row}`}
              x={x}
              y={y}
              width={cellSize}
              height={cellSize}
              rx={Math.max(2, Math.floor(cellSize * 0.22))}
              fill={color}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{
                opacity: 1,
                scale: isHovered ? 1.25 : 1,
                fill: isHovered && cell.level > 0
                  ? color.replace("rgba", "rgba").replace(/[\d.]+\)$/, v => {
                      const n = parseFloat(v);
                      return `${Math.min(1, n + 0.15)})`;
                    })
                  : color,
              }}
              transition={{
                opacity: { duration: 0.25, delay: (cell.col * 0.003) },
                scale:   { duration: 0.12, ease: "easeOut" },
              }}
              style={{ cursor: "pointer" }}
              filter={isHovered && cell.level > 0 ? "url(#eq-cell-glow)" : undefined}
            />
          );
        })}
      </svg>

      {/* ── Tooltip ──────────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {hoveredCell && (
          <HeatmapTooltip
            key={hoveredCell.dateKey + hoveredCell.row}
            cell={hoveredCell}
            x={tipPos.x}
            y={tipPos.y}
            containerWidth={width}
          />
        )}
      </AnimatePresence>

      {/* ── Legend ───────────────────────────────────────────────────────────── */}
      <div className="mt-3">
        <HeatmapLegend cellSize={cellSize} />
      </div>
    </div>
  );
}
