"use client";

import { useCallback, useEffect, useState, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { RefreshCw, Search, Lock, X, ArrowDown, ShieldAlert } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useFeatures } from "@/shared/lib/useFeatures";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { Footer } from "@/shared/components/layout/Footer";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { CompetitionNav } from "@/shared/components/competitions/public/CompetitionNav";
import {
  ScoreboardTable,
  type SessionChange,
} from "@/shared/components/competitions/public/ScoreboardTable";
import { useCompetitionSocket } from "@/shared/modules/competitions/useCompetitionSocket";
import type { CompetitionScoreboardEntry } from "@/shared/modules/competitions/useCompetitionSocket";
import type { CompetitionDetail, ScoreboardEntry } from "@/shared/components/competitions/types";

type FilterMode = "all" | "top10" | "podium" | "me";

export default function CompetitionScoreboardPage() {
  const params = useParams() as { id: string };
  const id = params?.id;
  const router = useRouter();

  const { user } = useAuthStore();
  const features = useFeatures();
  const teamScoreboardEnabled = features.team_scoreboard === true;

  const [comp, setComp] = useState<CompetitionDetail | null>(null);
  const [scoreboard, setScoreboard] = useState<ScoreboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [highlightedRowId, setHighlightedRowId] = useState<string | null>(null);
  const [isMyRowInView, setIsMyRowInView] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  // First ranking seen on this page; later differences are "session observed", not historical.
  const [baseline, setBaseline] = useState<Record<string, { rank: number; score: number }> | null>(null);

  const fetchData = useCallback(
    async (isManualRefresh = false) => {
      if (!id) return;
      if (isManualRefresh) setRefreshing(true);
      try {
        const [compRes, boardRes] = await Promise.all([
          apiClient.get<CompetitionDetail>(`/api/competitions/${id}`).catch(() => null),
          apiClient.get<ScoreboardEntry[]>(`/api/competitions/${id}/scoreboard`).catch(() => null),
        ]);

        if (compRes?.data) setComp(compRes.data);
        if (boardRes?.data) {
          setScoreboard(boardRes.data);
          setUpdatedAt(new Date());
          setFetchFailed(false);
        } else if (compRes?.data?.scoreboard) {
          setScoreboard(compRes.data.scoreboard);
          setUpdatedAt(new Date());
          setFetchFailed(false);
        } else {
          setFetchFailed(true);
        }
      } catch {
        setFetchFailed(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Real-time socket updates
  useCompetitionSocket(id, {
    onScoreboard: useCallback((entries: CompetitionScoreboardEntry[]) => {
      setScoreboard(entries as unknown as ScoreboardEntry[]);
      setUpdatedAt(new Date());
    }, []),
  });

  useEffect(() => {
    if (baseline || scoreboard.length === 0) return;
    const map: Record<string, { rank: number; score: number }> = {};
    scoreboard.forEach((e, idx) => {
      map[e.teamId || e.userId || String(idx)] = { rank: e.rank ?? idx + 1, score: e.score };
    });
    setBaseline(map);
  }, [scoreboard, baseline]);

  const sessionChanges = useMemo(() => {
    if (!baseline) return undefined;
    const out: Record<string, SessionChange> = {};
    scoreboard.forEach((e, idx) => {
      const key = e.teamId || e.userId || String(idx);
      const before = baseline[key];
      if (!before) return;
      out[key] = { rankDelta: before.rank - (e.rank ?? idx + 1), scoreDelta: e.score - before.score };
    });
    return out;
  }, [scoreboard, baseline]);

  const isTeamBased = comp?.teamBased ?? true;
  const isIndividual =
    comp?.competitionType === "individual" || comp?.teamBased === false;

  // Identify current user's entry
  const myEntry = useMemo(() => {
    if (!user) return null;
    return (
      scoreboard.find(
        (entry) =>
          entry.userId === user.id ||
          entry.username?.toLowerCase() === user.username?.toLowerCase() ||
          entry.teamName?.toLowerCase() === user.username?.toLowerCase(),
      ) || null
    );
  }, [scoreboard, user]);

  const myEntryRank = useMemo(() => {
    if (!myEntry) return null;
    if (myEntry.rank) return myEntry.rank;
    const idx = scoreboard.findIndex((e) => e === myEntry);
    return idx >= 0 ? idx + 1 : null;
  }, [scoreboard, myEntry]);

  // Filtered scoreboard
  const filteredScoreboard = useMemo(() => {
    let result = scoreboard;

    // Apply quick tab filter
    if (filterMode === "top10") {
      result = result.slice(0, 10);
    } else if (filterMode === "podium") {
      result = result.slice(0, 3);
    } else if (filterMode === "me" && myEntry) {
      result = result.filter(
        (e) =>
          e.userId === myEntry.userId ||
          (e.teamId && myEntry.teamId && e.teamId === myEntry.teamId),
      );
    }

    // Apply text search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (entry) =>
          entry.username?.toLowerCase().includes(q) ||
          entry.teamName?.toLowerCase().includes(q),
      );
    }

    return result;
  }, [scoreboard, filterMode, searchQuery, myEntry]);

  const totalSolves = useMemo(() => {
    return scoreboard.reduce((acc, curr) => acc + (curr.solves || 0), 0);
  }, [scoreboard]);

  const avgSolves = useMemo(() => {
    if (scoreboard.length === 0) return 0;
    return Math.round((totalSolves / scoreboard.length) * 10) / 10;
  }, [totalSolves, scoreboard.length]);

  // Intersection observer to track if current user's row is in view
  useEffect(() => {
    if (!myEntry) {
      setIsMyRowInView(true);
      return;
    }

    const targetDomId = `scoreboard-row-${myEntry.teamId || myEntry.userId}`;
    const el = document.getElementById(targetDomId);
    if (!el) {
      setIsMyRowInView(false);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsMyRowInView(entry.isIntersecting);
      },
      { threshold: 0.1 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [myEntry, filteredScoreboard]);

  const handleJumpToMyRank = () => {
    if (!myEntry) return;
    setFilterMode("all");
    setSearchQuery("");

    setTimeout(() => {
      const targetDomId = `scoreboard-row-${myEntry.teamId || myEntry.userId}`;
      const el = document.getElementById(targetDomId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        const highlightId = myEntry.teamId || myEntry.userId;
        setHighlightedRowId(highlightId);
        setTimeout(() => setHighlightedRowId(null), 2500);
      }
    }, 100);
  };

  const handleTeamClick = (teamId: string) => {
    if (teamScoreboardEnabled && isTeamBased && teamId) {
      router.push(`/competitions/${comp?.id ?? id}/scoreboard/${teamId}`);
    }
  };

  if (loading) {
    return (
      <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
        <div className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-4 pb-24 pt-10 sm:px-6 lg:px-8" role="status" aria-label="Loading scoreboard">
          <div className="h-8 w-48 animate-pulse rounded-md bg-white/5" />
          <div className="h-20 animate-pulse rounded-lg bg-white/[0.04]" />
          <div className="space-y-px overflow-hidden rounded-lg">
            {Array.from({ length: 8 }).map((_, n) => (
              <div key={n} className="h-14 animate-pulse bg-white/[0.04]" />
            ))}
          </div>
        </div>
      </CyberBackground>
    );
  }

  if (!comp) {
    return (
      <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center" role="alert">
          <ShieldAlert size={32} className="text-amber-300" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-white">Scoreboard unavailable</h2>
          <p className="max-w-md text-sm text-slate-400">The competition could not be loaded. It may not exist, or the server may be unreachable.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setLoading(true); void fetchData(); }} className="h-10 cursor-pointer rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 hover:border-white/25">Try again</button>
            <Link href="/competitions" className="flex h-10 items-center rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500">All competitions</Link>
          </div>
        </div>
      </CyberBackground>
    );
  }

  const start = comp.startTime ? new Date(comp.startTime).getTime() : NaN;
  const end = comp.endTime ? new Date(comp.endTime).getTime() : NaN;
  const nowMs = Date.now();
  const hasWindow = !isNaN(start) && !isNaN(end) && end > start;
  const progressPct = hasWindow ? Math.min(100, Math.max(0, Math.round(((nowMs - start) / (end - start)) * 100))) : null;
  const topScore = scoreboard[0]?.score ?? 0;
  const filters: { key: FilterMode; label: string }[] = [
    { key: "all", label: `All (${scoreboard.length})` },
    { key: "top10", label: "Top 10" },
    { key: "podium", label: "Top 3" },
    ...(myEntry ? [{ key: "me" as FilterMode, label: `${isTeamBased ? "My team" : "Me"} (#${myEntryRank})` }] : []),
  ];

  return (
    <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
      <CompetitionNav
        competitionId={comp.id}
        competitionTitle={comp.title}
        teamBased={comp.teamBased}
        type={comp.competitionType || (comp.teamBased ? "team" : "individual")}
      />

      <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col space-y-6 px-4 pb-28 pt-8 sm:px-6 lg:px-8">
        {comp.scoreboardFrozen && (
          <div role="status" className="flex items-start gap-3 rounded-md border border-amber-500/30 bg-amber-500/[0.08] p-4 text-amber-200">
            <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium">Scoreboard is frozen</p>
              <p className="mt-0.5 text-sm text-amber-200/80">Rankings are not updating during the final stretch. Submissions still count, and final standings appear when the competition ends.</p>
            </div>
          </div>
        )}

        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-white sm:text-3xl">Scoreboard</h1>
            <p className="mt-1 text-sm text-slate-400">
              {isIndividual ? "Individual ranking" : "Team ranking"} · ranked by score
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <label htmlFor="scoreboard-search" className="sr-only">{isIndividual ? "Search players" : "Search teams"}</label>
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                id="scoreboard-search"
                type="search"
                placeholder={isIndividual ? "Search players" : "Search teams"}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 w-full rounded-md border border-white/10 bg-[#0d1017] pl-9 pr-9 text-sm text-white placeholder:text-slate-500 transition-colors hover:border-white/20 focus:border-blue-500"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear search" className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center text-slate-400 hover:text-white">
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="flex h-10 cursor-pointer items-center gap-2 rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </header>

        {fetchFailed && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-500/30 bg-red-500/[0.08] px-4 py-3 text-sm text-red-200">
            <span>Could not load the latest scores. Showing the last data received.</span>
            <button type="button" onClick={() => fetchData(true)} className="cursor-pointer font-medium underline underline-offset-2">Try again</button>
          </div>
        )}

        {/* Summary: one bordered strip, computed only from the rows loaded */}
        <dl className="grid grid-cols-2 divide-white/[0.08] rounded-lg border border-white/[0.08] bg-[#0d1017] sm:grid-cols-4 sm:divide-x [&>div:nth-child(n+3)]:border-t [&>div:nth-child(n+3)]:border-white/[0.08] sm:[&>div:nth-child(n+3)]:border-t-0 [&>div:nth-child(even)]:border-l [&>div:nth-child(even)]:border-white/[0.08] sm:[&>div:nth-child(even)]:border-l-0">
          <div className="px-5 py-4">
            <dt className="text-xs text-slate-400">{isIndividual ? "Players" : "Teams"}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-white">{scoreboard.length}</dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs text-slate-400">Total solves</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-white">
              {totalSolves} <span className="text-sm font-normal text-slate-500">avg {avgSolves}</span>
            </dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs text-slate-400">Top score</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-white">{topScore.toLocaleString()}</dd>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs text-slate-400">Time elapsed</dt>
            <dd className="mt-1">
              {progressPct === null ? (
                <span className="text-xl font-semibold text-white">—</span>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="text-xl font-semibold tabular-nums text-white">{progressPct}%</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]" role="progressbar" aria-label="Competition time elapsed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
                    <div className="h-full rounded-full bg-blue-500" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
              )}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Scoreboard view" className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={filterMode === f.key}
                onClick={() => setFilterMode(f.key)}
                className={`h-9 shrink-0 cursor-pointer rounded-md px-3 text-sm font-medium transition-colors ${
                  filterMode === f.key ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500" aria-live="polite">
            Showing {filteredScoreboard.length} of {scoreboard.length}
            {updatedAt && <> · Updated {updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</>}
          </p>
        </div>

        <ScoreboardTable
          entries={filteredScoreboard}
          isTeamBased={isTeamBased}
          currentUserId={user?.id}
          currentTeamId={myEntry?.teamId}
          competitionId={comp.id}
          onTeamClick={teamScoreboardEnabled ? handleTeamClick : undefined}
          rowIdPrefix="scoreboard-row"
          highlightedRowId={highlightedRowId}
          sessionChanges={sessionChanges}
          stickyTop="6.9rem"
        />
      </main>

      {myEntry && !isMyRowInView && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0d13]">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <p className="min-w-0 truncate text-sm">
              <span className="text-slate-400">{isTeamBased ? "Your team" : "You"}: </span>
              <span className="font-semibold text-white">#{myEntryRank} {myEntry.teamName || myEntry.username}</span>
              <span className="ml-3 tabular-nums text-slate-300">{myEntry.score.toLocaleString()} pts</span>
              <span className="ml-3 hidden tabular-nums text-slate-400 sm:inline">{myEntry.solves} solves</span>
            </p>
            <button
              type="button"
              onClick={handleJumpToMyRank}
              className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-blue-600 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-500"
            >
              Jump to my rank <ArrowDown size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <Footer />
    </CyberBackground>
  );
}
