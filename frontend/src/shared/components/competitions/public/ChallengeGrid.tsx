"use client";

import { useMemo, useState } from "react";
import {
  Binary,
  Boxes,
  CheckCircle2,
  Circle,
  Cog,
  Cpu,
  Globe,
  Key,
  Layers,
  Search,
  Terminal,
  TrendingDown,
  UserSearch,
} from "lucide-react";
import type { ChallengeInfo } from "@/shared/components/competitions/types";

export interface ChallengeGridProps {
  challenges: ChallengeInfo[];
  solvedIds: Set<string>;
  onChallengeClick: (challenge: ChallengeInfo) => void;
  isAuthenticated: boolean;
  onUpvote?: (e: React.MouseEvent, challengeId: string) => void;
}

/** One neutral treatment for every category; the icon is the only differentiator. */
const CATEGORY_ICONS: Record<string, typeof Binary> = {
  Web: Globe,
  Crypto: Key,
  Pwn: Terminal,
  Reverse: Cog,
  Forensics: Search,
  OSINT: UserSearch,
  Misc: Boxes,
};

/** Difficulty reads as text weight and one restrained tint, never a rainbow. */
const DIFFICULTY_STYLE: Record<string, string> = {
  Easy: "text-emerald-300",
  Medium: "text-amber-300",
  Hard: "text-orange-300",
  Insane: "text-red-300",
};

const DIFFICULTY_ORDER = ["Easy", "Medium", "Hard", "Insane"];

type StatusFilter = "all" | "unsolved" | "solved";

const fieldClass =
  "h-10 rounded-md border border-white/10 bg-[#0d1017] px-3 text-sm text-white placeholder:text-slate-500 transition-colors hover:border-white/20 focus:border-blue-500";

export function ChallengeGrid({ challenges, solvedIds, onChallengeClick }: ChallengeGridProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [difficulty, setDifficulty] = useState<string>("ALL");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const isSolved = (ch: ChallengeInfo) => solvedIds.has(ch.id) || !!ch.solved;

  const { byCategory, categoryCounts, allCategories, difficulties, totalPoints, earnedPoints } = useMemo(() => {
    const map: Record<string, ChallengeInfo[]> = {};
    const counts: Record<string, { total: number; solved: number }> = {};
    const diffs = new Set<string>();
    let total = 0;
    let earned = 0;

    challenges.forEach((ch) => {
      const cat = ch.category || "Misc";
      (map[cat] ||= []).push(ch);
      counts[cat] ||= { total: 0, solved: 0 };
      counts[cat].total += 1;
      total += ch.points ?? 0;
      if (ch.difficulty) diffs.add(ch.difficulty);
      if (solvedIds.has(ch.id) || ch.solved) {
        counts[cat].solved += 1;
        earned += ch.points ?? 0;
      }
    });

    for (const cat of Object.keys(map)) {
      map[cat].sort((a, b) => (a.points ?? 0) - (b.points ?? 0));
    }
    const orderedDiffs = [...diffs].sort((a, b) => {
      const ia = DIFFICULTY_ORDER.indexOf(a);
      const ib = DIFFICULTY_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return {
      byCategory: map,
      categoryCounts: counts,
      allCategories: Object.keys(map).sort(),
      difficulties: orderedDiffs,
      totalPoints: total,
      earnedPoints: earned,
    };
  }, [challenges, solvedIds]);

  const query = searchQuery.trim().toLowerCase();

  const sections = useMemo(() => {
    const cats = selectedCategory === "ALL" ? allCategories : allCategories.filter((c) => c === selectedCategory);
    return cats
      .map((category) => {
        const items = (byCategory[category] || []).filter((ch) => {
          if (difficulty !== "ALL" && ch.difficulty !== difficulty) return false;
          const solved = solvedIds.has(ch.id) || !!ch.solved;
          if (status === "solved" && !solved) return false;
          if (status === "unsolved" && solved) return false;
          if (query) {
            const hay = `${ch.title || ""} ${ch.description || ch.briefing || ""}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        });
        return { category, items };
      })
      .filter((s) => s.items.length > 0);
  }, [selectedCategory, allCategories, byCategory, difficulty, status, query, solvedIds]);

  if (challenges.length === 0) {
    return (
      <div className="rounded-lg border border-white/[0.08] bg-[#0d1017] px-6 py-14 text-center">
        <Layers size={24} className="mx-auto mb-3 text-slate-500" aria-hidden="true" />
        <h3 className="text-base font-semibold text-white">No challenges released yet</h3>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-400">
          The organizers have not published any challenges. New ones appear here as soon as they are released.
        </p>
      </div>
    );
  }

  const totalSolved = solvedIds.size;
  const pct = challenges.length ? Math.round((totalSolved / challenges.length) * 100) : 0;
  const filtersActive = selectedCategory !== "ALL" || difficulty !== "ALL" || status !== "all" || query !== "";

  return (
    <div className="space-y-6">
      {/* Progress */}
      <div className="flex flex-col gap-3 rounded-lg border border-white/[0.08] bg-[#0d1017] p-4 sm:flex-row sm:items-center sm:gap-8">
        <div className="flex items-baseline gap-6">
          <div>
            <p className="text-xs text-slate-400">Solved</p>
            <p className="text-xl font-semibold tabular-nums text-white">
              {totalSolved}
              <span className="text-slate-500"> / {challenges.length}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Points earned</p>
            <p className="text-xl font-semibold tabular-nums text-white">
              {earnedPoints.toLocaleString()}
              <span className="text-slate-500"> / {totalPoints.toLocaleString()}</span>
            </p>
          </div>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08] sm:flex-1"
          role="progressbar"
          aria-label="Challenges solved"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div className="h-full rounded-full bg-blue-500" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="challenge-search" className="sr-only">Search challenges</label>
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              id="challenge-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title or description"
              className={`${fieldClass} w-full pl-9`}
            />
          </div>
          <div className="flex gap-3">
            <label className="sr-only" htmlFor="challenge-difficulty">Difficulty</label>
            <select id="challenge-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={`${fieldClass} flex-1 sm:w-40 sm:flex-none`}>
              <option value="ALL">All difficulties</option>
              {difficulties.map((d) => (<option key={d} value={d}>{d}</option>))}
            </select>
            <label className="sr-only" htmlFor="challenge-status">Status</label>
            <select id="challenge-status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className={`${fieldClass} flex-1 sm:w-36 sm:flex-none`}>
              <option value="all">All status</option>
              <option value="unsolved">Unsolved</option>
              <option value="solved">Solved</option>
            </select>
          </div>
        </div>

        <div role="tablist" aria-label="Category" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {["ALL", ...allCategories].map((cat) => {
            const selected = selectedCategory === cat;
            const Icon = cat === "ALL" ? Layers : CATEGORY_ICONS[cat] || Boxes;
            const counts = cat === "ALL" ? { solved: totalSolved, total: challenges.length } : categoryCounts[cat];
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setSelectedCategory(cat)}
                className={`flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors ${
                  selected ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                {cat === "ALL" ? "All" : cat}
                <span className={`text-xs tabular-nums ${selected ? "text-blue-100" : "text-slate-500"}`}>
                  {counts.solved}/{counts.total}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Challenge list */}
      {sections.length === 0 ? (
        <div className="rounded-lg border border-white/[0.08] bg-[#0d1017] px-6 py-12 text-center">
          <p className="text-sm font-medium text-white">No challenges match these filters</p>
          {filtersActive && (
            <button
              type="button"
              onClick={() => { setSelectedCategory("ALL"); setDifficulty("ALL"); setStatus("all"); setSearchQuery(""); }}
              className="mt-3 h-9 cursor-pointer rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 hover:border-white/25"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {sections.map(({ category, items }) => {
            const Icon = CATEGORY_ICONS[category] || Boxes;
            const counts = categoryCounts[category] || { total: 0, solved: 0 };
            return (
              <section key={category} aria-label={category}>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Icon size={15} className="text-slate-400" aria-hidden="true" />
                    {category}
                  </h3>
                  <span className="text-xs tabular-nums text-slate-400">{counts.solved} of {counts.total} solved</span>
                </div>
                <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-lg border border-white/[0.08] bg-[#0d1017]">
                  {items.map((ch) => {
                    const solved = isSolved(ch);
                    const preview = (ch as any).isAdminPreview || (ch as any).status === "draft";
                    const hasInstance = ch.hasInstance || ch.type?.toLowerCase() === "dynamic" || (!!ch.dockerImage && ch.dockerImage.trim() !== "");
                    const decay = Boolean((ch as any).dynamicDecay !== false && ((ch as any).dynamicDecay || (ch as any).minPoints !== undefined));
                    return (
                      <li key={ch.id}>
                        <button
                          type="button"
                          onClick={() => onChallengeClick(ch)}
                          className="group grid w-full cursor-pointer grid-cols-[1.5rem_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.03] sm:grid-cols-[1.5rem_1fr_6rem_6rem_5rem]"
                        >
                          {solved ? (
                            <CheckCircle2 size={18} className="text-emerald-400" aria-label="Solved" />
                          ) : (
                            <Circle size={18} className="text-slate-600" aria-label="Unsolved" />
                          )}
                          <div className="min-w-0">
                            <p className={`truncate text-sm font-medium ${solved ? "text-slate-300" : "text-white"}`}>
                              {ch.title}
                            </p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                              <span className={`font-medium sm:hidden ${DIFFICULTY_STYLE[ch.difficulty] || "text-slate-400"}`}>{ch.difficulty}</span>
                              <span className="sm:hidden tabular-nums">{ch.solveCount ?? 0} {ch.solveCount === 1 ? "solve" : "solves"}</span>
                              {ch.author && <span className="truncate">by {ch.author}</span>}
                              {hasInstance && <span className="flex items-center gap-1" title="Starts a private instance"><Cpu size={11} aria-hidden="true" /> Instance</span>}
                              {decay && <span className="flex items-center gap-1" title="Points decrease as more teams solve it"><TrendingDown size={11} aria-hidden="true" /> Decaying</span>}
                              {preview && <span className="text-amber-300">Preview</span>}
                            </p>
                          </div>
                          <span className={`hidden text-sm font-medium sm:block ${DIFFICULTY_STYLE[ch.difficulty] || "text-slate-400"}`}>{ch.difficulty}</span>
                          <span className="hidden text-sm tabular-nums text-slate-400 sm:block">
                            {ch.solveCount ?? 0} {ch.solveCount === 1 ? "solve" : "solves"}
                          </span>
                          <span className={`text-right text-sm font-semibold tabular-nums ${solved ? "text-emerald-300" : "text-white"}`}>
                            {ch.points ?? 0} <span className="text-xs font-normal text-slate-500">pts</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
