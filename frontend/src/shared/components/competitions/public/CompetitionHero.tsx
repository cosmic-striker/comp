"use client";

import { useEffect, useState } from "react";
import NextImage from "next/image";
import toast from "react-hot-toast";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import {
  isUserRegistered,
  type CompetitionDetail,
} from "@/shared/components/competitions/types";

export interface CompetitionHeroProps {
  comp: CompetitionDetail;
  isAuthenticated: boolean;
  userId: string | undefined;
  userTeamId: string | undefined;
  isRegistered: boolean;
  onRegister: () => void;
  onUnregister: () => void;
  onCreateTeam: () => void;
  targetIso: string;
}

function safeImageSrc(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!v) return null;
  if (!(v.startsWith("http://") || v.startsWith("https://") || v.startsWith("data:"))) {
    return null;
  }
  try {
    if (v.startsWith("data:")) return v;
    new URL(v);
    return v;
  } catch {
    return null;
  }
}

const statusBadge: Record<
  CompetitionDetail["status"],
  { label: string; cls: string; dot: string }
> = {
  active: {
    label: "Live Now",
    cls: "border-red-500/40 bg-red-500/15 text-red-300",
    dot: "bg-red-400",
  },
  upcoming: {
    label: "Upcoming",
    cls: "border-yellow-500/40 bg-yellow-500/15 text-yellow-300",
    dot: "bg-yellow-400",
  },
  ended: {
    label: "Ended",
    cls: "border-white/15 bg-white/5 text-gray-400",
    dot: "bg-gray-500",
  },
};

const statusCountdownColor: Record<CompetitionDetail["status"], string> = {
  active: "text-green-400",
  upcoming: "text-yellow-400",
  ended: "text-gray-600",
};

export function CompetitionHero({
  comp,
  isAuthenticated,
  userId,
  userTeamId,
  isRegistered,
  onRegister,
  onUnregister,
  onCreateTeam,
  targetIso,
}: CompetitionHeroProps) {
  const bannerSrc = safeImageSrc(comp.banner);
  const status = comp.status;
  const badge = statusBadge[status];
  const registeredComputed = isRegistered || isUserRegistered(comp, userId, userTeamId);
  const canRegister = status !== "ended";

  const [countdown, setCountdown] = useState({ d: 0, h: 0, m: 0, s: 0, done: false });

  useEffect(() => {
    const targetMs = new Date(targetIso).getTime();
    function tick() {
      const diff = targetMs - Date.now();
      if (diff <= 0) {
        setCountdown({ d: 0, h: 0, m: 0, s: 0, done: true });
        return;
      }
      const s = Math.floor(diff / 1000) % 60;
      const m = Math.floor(diff / 60000) % 60;
      const h = Math.floor(diff / 3600000) % 24;
      const d = Math.floor(diff / 86400000);
      setCountdown({ d, h, m, s, done: false });
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  const pad = (n: number) => String(n).padStart(2, "0");
  const countdownDisplay = status === "ended"
    ? "Ended"
    : countdown.done
      ? (status === "upcoming" ? "Starting…" : "Ending…")
      : `${countdown.d > 0 ? countdown.d + "d " : ""}${pad(countdown.h + (countdown.d > 0 ? countdown.d * 24 : 0))}:${pad(countdown.m)}:${pad(countdown.s)}`;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d1117]">
      {bannerSrc && (
        <div className="relative h-64 w-full overflow-hidden md:h-80">
          <NextImage
            src={bannerSrc}
            alt={`${comp.title} banner`}
            fill
            sizes="(min-width: 768px) 960px, 100vw"
            className="object-cover"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d1117] via-[#0d1117]/60 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-br from-purple-900/30 via-transparent to-cyan-900/20 mix-blend-overlay" />
        </div>
      )}

      {bannerSrc && (
        <div className="absolute left-4 top-4 z-10 flex flex-wrap items-center gap-2 md:left-6 md:top-6">
          <span
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-widest ${badge.cls}`}
          >
            {status === "active" && (
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${badge.dot}`} />
              </span>
            )}
            {badge.label}
          </span>
          {comp.teamBased && (
            <span className="flex items-center gap-1.5 rounded-md border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-widest text-purple-300">
              <Users size={10} /> Team-based
            </span>
          )}
          {comp.dynamicScoring && (
            <span className="flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-widest text-cyan-300">
              <Zap size={10} /> Dynamic
            </span>
          )}
        </div>
      )}

      <div className={`relative px-4 pb-6 md:px-8 md:pb-8 ${bannerSrc ? "-mt-16 md:-mt-20" : "pt-5"}`}>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="rounded-2xl border border-white/10 bg-[#0d1117]/80 p-6 backdrop-blur-xl md:p-8"
        >
          {!bannerSrc && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-widest ${badge.cls}`}
              >
                {status === "active" && (
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                    <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                  </span>
                )}
                {badge.label}
              </span>
              {comp.teamBased && (
                <span className="flex items-center gap-1.5 rounded-md border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-widest text-purple-300">
                  <Users size={10} /> Team-based
                </span>
              )}
              {comp.dynamicScoring && (
                <span className="flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-widest text-cyan-300">
                  <Zap size={10} /> Dynamic
                </span>
              )}
            </div>
          )}
          <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
            <div className="min-w-0">
              <h1 className="text-3xl font-black leading-tight text-white md:text-4xl lg:text-5xl">
                {comp.title}
              </h1>
              {comp.description && (
                <p className="mt-3 text-sm leading-relaxed text-gray-400">
                  {comp.description}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-400">
                <span className="flex items-center gap-1.5">
                  <Users size={12} className="text-purple-400" />
                  <span className="font-mono font-bold text-white">
                    {comp.registeredUsers?.length || 0}
                  </span>{" "}
                  players
                </span>
                <span className="flex items-center gap-1.5">
                  <Trophy size={12} className="text-yellow-400" />
                  <span className="font-mono font-bold text-white">
                    {comp.challenges?.length || 0}
                  </span>{" "}
                  challenges
                </span>
                {comp.dynamicScoring && (
                  <span className="flex items-center gap-1.5">
                    <Zap size={12} className="text-cyan-400" /> Dynamic
                  </span>
                )}
                {comp.teamBased && (
                  <span className="flex items-center gap-1.5">
                    <Users size={12} className="text-purple-400" /> Team-based
                  </span>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-2">
                {registeredComputed ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300">
                      <CheckCircle2 size={14} /> Registered
                    </span>
                    <Link
                      href={`/competitions/${comp.id}/arena/dashboard`}
                      className="inline-flex items-center gap-2 rounded-md bg-purple-600 px-4 py-2 text-xs font-black uppercase tracking-wider text-white shadow-[0_0_20px_rgba(147,51,234,0.4)] transition-all hover:bg-purple-500 hover:scale-105"
                    >
                      <Zap size={14} className="text-yellow-300 animate-pulse" />
                      Enter Arena Dashboard
                    </Link>
                    {status === "upcoming" && (
                      <button
                        onClick={onUnregister}
                        className="rounded-md border border-white/10 bg-transparent px-3 py-2 text-xs font-bold uppercase tracking-wider text-gray-400 transition-all hover:border-red-500/40 hover:bg-red-500/5 hover:text-red-400"
                      >
                        Withdraw
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        if (!isAuthenticated) toast.error("Please login to register");
                        else onRegister();
                      }}
                      disabled={!canRegister}
                      className={`rounded-md px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition-all ${
                        canRegister
                          ? status === "active"
                            ? "bg-emerald-600 hover:bg-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                            : "bg-purple-600 hover:bg-purple-500 shadow-[0_0_20px_rgba(147,51,234,0.35)]"
                          : "cursor-not-allowed bg-white/5 text-gray-500"
                      }`}
                    >
                      {status === "ended"
                        ? "Closed"
                        : comp.teamBased
                          ? "Register Team"
                          : "Register"}
                    </button>
                    {comp.teamBased && canRegister && (
                      <button
                        onClick={() => {
                          if (!isAuthenticated) toast.error("Please login to create a team");
                          else onCreateTeam();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-purple-500/30 bg-purple-500/10 px-4 py-2 text-xs font-bold text-purple-200 transition-all hover:border-purple-500/50 hover:bg-purple-500/20"
                      >
                        <Sparkles size={12} />
                        {isAuthenticated ? "Create a team" : "Sign in to create a team"}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/30 px-5 py-4 text-center md:min-w-[200px]">
              <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-gray-500">
                {status === "upcoming"
                  ? "Starts in"
                  : status === "active"
                    ? "Time Left"
                    : "Ended"}
              </p>
              <p
                className={`mt-1 font-mono text-3xl font-black tabular-nums md:text-4xl ${statusCountdownColor[status]}`}
              >
                {countdownDisplay}
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
