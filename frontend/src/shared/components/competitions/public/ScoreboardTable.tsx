"use client";

import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";

export interface ScoreboardEntry {
  userId: string;
  username: string;
  score: number;
  solves: number;
  lastSolve?: string;
  rank?: number;
  teamName?: string;
  teamId?: string;
}

/** Change observed since this page was opened. Not historical data. */
export interface SessionChange {
  rankDelta: number; // positive = moved up
  scoreDelta: number;
}

export interface ScoreboardTableProps {
  entries: ScoreboardEntry[];
  isTeamBased: boolean;
  currentUserId?: string;
  currentTeamId?: string;
  /** Competition ID used to build "View full scoreboard" link */
  competitionId?: string;
  /** When provided, team rows become clickable and navigate to the breakdown page */
  onTeamClick?: (teamId: string) => void;
  /** Optional custom row ID prefix for scrolling/anchoring */
  rowIdPrefix?: string;
  /** Optional highlighted row ID (e.g. for flashing effect after jump) */
  highlightedRowId?: string | null;
  /** Limit rows to display (defaults to all entries if undefined) */
  maxRows?: number;
  /** Changes since the page was opened, keyed by team id or user id. */
  sessionChanges?: Record<string, SessionChange>;
  /** Distance from the viewport top at which the header sticks (CSS length). */
  stickyTop?: string;
}

function formatLastSolve(iso?: string): { relative: string; exact: string } {
  if (!iso) return { relative: "—", exact: "" };
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { relative: "—", exact: "" };
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  let relative: string;
  if (mins < 1) relative = "just now";
  else if (mins < 60) relative = `${mins}m ago`;
  else if (mins < 60 * 24) relative = `${Math.floor(mins / 60)}h ago`;
  else relative = d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return { relative, exact: d.toLocaleString() };
}

/** Rank number; the top three read slightly heavier, nothing more. */
export function RankBadge({ rank }: { rank: number }) {
  const tone =
    rank === 1 ? "text-white" : rank === 2 ? "text-slate-200" : rank === 3 ? "text-slate-300" : "text-slate-400";
  return (
    <span className={`inline-block w-8 text-base tabular-nums ${rank <= 3 ? "font-semibold" : "font-medium"} ${tone}`}>
      {rank}
    </span>
  );
}

function ChangeCell({ change }: { change?: SessionChange }) {
  if (!change || (change.rankDelta === 0 && change.scoreDelta === 0)) {
    return <span className="text-slate-600">—</span>;
  }
  return (
    <span className="inline-flex items-center justify-end gap-2 text-xs tabular-nums">
      {change.rankDelta !== 0 && (
        <span className={`inline-flex items-center gap-0.5 font-medium ${change.rankDelta > 0 ? "text-emerald-300" : "text-red-300"}`}>
          {change.rankDelta > 0 ? <ArrowUp size={11} aria-hidden="true" /> : <ArrowDown size={11} aria-hidden="true" />}
          {Math.abs(change.rankDelta)}
          <span className="sr-only">{change.rankDelta > 0 ? " places up" : " places down"}</span>
        </span>
      )}
      {change.scoreDelta !== 0 && (
        <span className="text-slate-300">
          {change.scoreDelta > 0 ? "+" : ""}
          {change.scoreDelta.toLocaleString()}
        </span>
      )}
    </span>
  );
}

export function ScoreboardTable({
  entries,
  isTeamBased,
  currentUserId,
  currentTeamId,
  competitionId,
  onTeamClick,
  rowIdPrefix,
  highlightedRowId,
  maxRows,
  sessionChanges,
  stickyTop = "0px",
}: ScoreboardTableProps) {
  if (!entries || entries.length === 0) {
    return (
      <div className="rounded-lg border border-white/[0.08] bg-[#0d1017] px-6 py-14 text-center">
        <p className="text-base font-semibold text-white">No scores yet</p>
        <p className="mt-1 text-sm text-slate-400">The ranking appears as soon as the first flag is accepted.</p>
      </div>
    );
  }

  const displayedEntries = maxRows ? entries.slice(0, maxRows) : entries;
  const showChange = !!sessionChanges && Object.values(sessionChanges).some((c) => c.rankDelta !== 0 || c.scoreDelta !== 0);
  const clickable = isTeamBased && !!onTeamClick;
  const thBase = "px-4 py-3 text-xs font-medium text-slate-400 sm:px-5";

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#0d1017]">
      <table className="w-full table-fixed border-separate border-spacing-0 text-left sm:table-auto">
        <caption className="sr-only">
          Scoreboard, {displayedEntries.length} of {entries.length} {isTeamBased ? "teams" : "players"}
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ top: stickyTop }} className={`${thBase} sticky z-10 w-14 rounded-tl-lg border-b border-white/[0.08] bg-[#0d1017] sm:w-20`}>Rank</th>
            <th scope="col" style={{ top: stickyTop }} className={`${thBase} sticky z-10 border-b border-white/[0.08] bg-[#0d1017]`}>{isTeamBased ? "Team" : "Player"}</th>
            <th scope="col" style={{ top: stickyTop }} className={`${thBase} sticky z-10 hidden w-24 border-b border-white/[0.08] bg-[#0d1017] text-right sm:table-cell`}>Solves</th>
            <th scope="col" style={{ top: stickyTop }} className={`${thBase} sticky z-10 hidden w-36 border-b border-white/[0.08] bg-[#0d1017] text-right md:table-cell`}>Last solve</th>
            {showChange && (
              <th scope="col" style={{ top: stickyTop }} title="Changes observed since you opened this page" className={`${thBase} sticky z-10 hidden w-44 whitespace-nowrap border-b border-white/[0.08] bg-[#0d1017] text-right lg:table-cell`}>
                Change this session
              </th>
            )}
            <th scope="col" style={{ top: stickyTop }} className={`${thBase} sticky z-10 w-24 border-b border-white/[0.08] bg-[#0d1017] text-right sm:w-28 ${clickable ? "" : "rounded-tr-lg"}`}>Score</th>
            {clickable && <th scope="col" style={{ top: stickyTop }} className="sticky z-10 w-10 rounded-tr-lg border-b border-white/[0.08] bg-[#0d1017]"><span className="sr-only">Details</span></th>}
          </tr>
        </thead>
        <tbody>
          {displayedEntries.map((entry, idx) => {
            const rank = entry.rank ?? idx + 1;
            const key = entry.teamId || entry.userId || String(idx);
            const isMine =
              (currentUserId && entry.userId === currentUserId) ||
              (currentTeamId && entry.teamId === currentTeamId);
            const isHighlighted = highlightedRowId === key;
            const rowDomId = rowIdPrefix ? `${rowIdPrefix}-${key}` : undefined;
            const last = formatLastSolve(entry.lastSolve);
            const name = entry.teamName || entry.username;
            const cell = "border-b border-white/[0.05] px-4 py-3.5 sm:px-5";

            return (
              <tr
                key={key}
                id={rowDomId}
                onClick={() => {
                  if (clickable && entry.teamId) onTeamClick!(entry.teamId);
                }}
                aria-current={isMine ? "true" : undefined}
                tabIndex={clickable && entry.teamId ? 0 : undefined}
                onKeyDown={(e) => {
                  if (clickable && entry.teamId && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onTeamClick!(entry.teamId);
                  }
                }}
                className={`group transition-colors ${
                  isHighlighted
                    ? "bg-blue-500/20"
                    : isMine
                    ? "bg-blue-500/[0.08] hover:bg-blue-500/[0.12]"
                    : rank <= 3
                    ? "bg-white/[0.02] hover:bg-white/[0.04]"
                    : "hover:bg-white/[0.03]"
                } ${clickable && entry.teamId ? "cursor-pointer" : ""}`}
              >
                <td className={cell}><RankBadge rank={rank} /></td>
                <td className={`${cell} min-w-0`}>
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-medium text-white">{name}</span>
                    {isMine && (
                      <span className="shrink-0 rounded bg-blue-500/20 px-1.5 py-0.5 text-xs font-medium text-blue-200">
                        {isTeamBased ? "Your team" : "You"}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {isTeamBased && entry.teamName && entry.username && entry.username !== entry.teamName ? entry.username : ""}
                    {isTeamBased && entry.teamName && entry.username && entry.username !== entry.teamName ? <span className="sm:hidden"> · </span> : null}
                    <span className="sm:hidden">{entry.solves} {entry.solves === 1 ? "solve" : "solves"}</span>
                  </p>
                </td>
                <td className={`${cell} hidden text-right text-sm tabular-nums text-slate-300 sm:table-cell`}>{entry.solves}</td>
                <td className={`${cell} hidden whitespace-nowrap text-right text-sm tabular-nums text-slate-400 md:table-cell`}>
                  <time dateTime={entry.lastSolve} title={last.exact}>{last.relative}</time>
                </td>
                {showChange && (
                  <td className={`${cell} hidden text-right lg:table-cell`}>
                    <ChangeCell change={sessionChanges?.[key]} />
                  </td>
                )}
                <td className={`${cell} text-right text-base font-semibold tabular-nums text-white`}>
                  {entry.score.toLocaleString()}
                </td>
                {clickable && (
                  <td className={`${cell} px-2 text-slate-600 group-hover:text-slate-300`}>
                    <ChevronRight size={16} aria-hidden="true" />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {maxRows && entries.length > maxRows && (
        <div className="border-t border-white/[0.08] px-5 py-3 text-center">
          <a
            href={competitionId ? `/competitions/${competitionId}/scoreboard` : "#"}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-400 transition-colors hover:text-blue-300"
          >
            View full scoreboard ({entries.length}) <ChevronRight size={14} aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );
}
