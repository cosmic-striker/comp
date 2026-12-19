"use client";

import { useEffect, useState } from "react";

export interface CountdownTimerProps {
  targetIso: string;
  label: string;
  status: "upcoming" | "active" | "ended";
}

function pad(n: number, len = 2): string {
  return String(n).padStart(len, "0");
}

function diffParts(targetMs: number) {
  const diff = targetMs - Date.now();
  if (diff <= 0) {
    return { done: true, totalMs: 0, d: 0, h: 0, m: 0, s: 0 };
  }
  const totalMs = diff;
  const s = Math.floor(diff / 1000) % 60;
  const m = Math.floor(diff / 60000) % 60;
  const h = Math.floor(diff / 3600000) % 24;
  const d = Math.floor(diff / 86400000);
  return { done: false, totalMs, d, h, m, s };
}

const statusColor: Record<CountdownTimerProps["status"], string> = {
  active: "text-green-400",
  upcoming: "text-yellow-400",
  ended: "text-gray-600",
};

const statusLabel: Record<CountdownTimerProps["status"], string> = {
  active: "Time Left",
  upcoming: "Starts in",
  ended: "Ended",
};

export function CountdownTimer({ targetIso, label, status }: CountdownTimerProps) {
  const targetMs = new Date(targetIso).getTime();
  const [parts, setParts] = useState({ done: false, totalMs: 0, d: 0, h: 0, m: 0, s: 0 });

  useEffect(() => {
     
    setParts(diffParts(targetMs));
    const id = setInterval(() => {
      setParts(diffParts(targetMs));
    }, 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  if (status === "ended") {
    return (
      <div className="inline-flex flex-col items-end gap-1">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-gray-600">
          {label || statusLabel.ended}
        </span>
        <span className="font-mono text-3xl font-black tabular-nums text-gray-600 md:text-4xl">
          Ended
        </span>
      </div>
    );
  }

  if (parts.done) {
    return (
      <div className="inline-flex flex-col items-end gap-1">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
          {label}
        </span>
        <span className={`font-mono text-3xl font-black tabular-nums md:text-4xl ${statusColor[status]}`}>
          {status === "upcoming" ? "Starting…" : "Ending…"}
        </span>
      </div>
    );
  }

  const showLongForm = parts.totalMs > 24 * 3600 * 1000;
  const hh = pad(parts.h + parts.d * 24);

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
        {label}
      </span>
      {showLongForm && (
        <span className="font-mono text-[10px] text-gray-400">
          ends in {parts.d}d {parts.h}h
        </span>
      )}
      <span
        className={`font-mono text-3xl font-black tabular-nums md:text-4xl ${statusColor[status]}`}
      >
        {hh}:{pad(parts.m)}:{pad(parts.s)}
      </span>
    </div>
  );
}
