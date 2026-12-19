"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { notFound, useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useFeatures } from "@/shared/lib/useFeatures";
import { Footer } from "@/shared/components/layout/Footer";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { CompetitionNav } from "@/shared/components/competitions/public/CompetitionNav";
import { useCompetitionSocket } from "@/shared/modules/competitions/useCompetitionSocket";
import type { CompetitionTeamBreakdownEvent } from "@/shared/modules/competitions/useCompetitionSocket";

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default function TeamBreakdownPage() {
  const params = useParams() as { id: string; teamId: string };
  const { id, teamId } = params;
  const features = useFeatures();
  const enabled = features.team_scoreboard === true;

  const [breakdown, setBreakdown] = useState<CompetitionTeamBreakdownEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const fetchData = useCallback(async () => {
    if (!enabled || !id || !teamId) return;
    try {
      const { data } = await apiClient.get<CompetitionTeamBreakdownEvent>(
        `/api/competitions/${id}/scoreboard/${teamId}`
      );
      setBreakdown(data);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id, teamId, enabled]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    fetchData();
  }, [enabled, fetchData]);

  useCompetitionSocket(id, {
    onTeamBreakdown: useCallback((data: CompetitionTeamBreakdownEvent) => {
      if (data.teamId === teamId) setBreakdown(data);
    }, [teamId]),
  });

  if (!enabled) notFound();

  // Every solve of every member, newest first. Uses only data the endpoint returns.
  const history = useMemo(() => {
    if (!breakdown) return [];
    return breakdown.members
      .flatMap((m) => m.solvedChallenges.map((c) => ({ ...c, username: m.username })))
      .sort((a, b) => new Date(b.solvedAt).getTime() - new Date(a.solvedAt).getTime());
  }, [breakdown]);

  if (loading) {
    return (
      <CyberBackground>
        <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading team">
          <Loader2 size={26} className="animate-spin text-blue-400" aria-hidden="true" />
        </div>
      </CyberBackground>
    );
  }

  if (!breakdown) {
    return (
      <CyberBackground>
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center" role="alert">
          <p className="text-base font-semibold text-white">{failed ? "Could not load this team" : "Team not found"}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setLoading(true); void fetchData(); }} className="h-10 cursor-pointer rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 hover:border-white/25">Try again</button>
            <Link href={`/competitions/${id}/scoreboard`} className="flex h-10 items-center rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500">Back to scoreboard</Link>
          </div>
        </div>
      </CyberBackground>
    );
  }

  const th = "px-4 py-2.5 text-xs font-medium text-slate-400 sm:px-5";
  const td = "border-t border-white/[0.05] px-4 py-3 text-sm sm:px-5";

  return (
    <CyberBackground>
      <CompetitionNav competitionId={id} competitionTitle={breakdown.teamName} />

      <div className="relative z-10 mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 pb-16 pt-8 sm:px-6">
        <header>
          <Link href={`/competitions/${id}/scoreboard`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 transition-colors hover:text-white">
            <ArrowLeft size={14} aria-hidden="true" /> Scoreboard
          </Link>
          <h1 className="text-2xl font-semibold text-white sm:text-3xl">{breakdown.teamName}</h1>
          <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
            <div>
              <dt className="text-xs text-slate-400">Rank</dt>
              <dd className="text-xl font-semibold tabular-nums text-white">{breakdown.rank ? `#${breakdown.rank}` : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Score</dt>
              <dd className="text-xl font-semibold tabular-nums text-white">{breakdown.totalScore.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Solves</dt>
              <dd className="text-xl font-semibold tabular-nums text-white">{breakdown.totalSolves}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Members</dt>
              <dd className="text-xl font-semibold tabular-nums text-white">{breakdown.members.length}</dd>
            </div>
          </dl>
        </header>

        <section aria-labelledby="members-heading">
          <h2 id="members-heading" className="mb-3 text-lg font-semibold text-white">Members</h2>
          <div className="rounded-lg border border-white/[0.08] bg-[#0d1017]">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className={th}>Member</th>
                  <th scope="col" className={`${th} text-right`}>Solves</th>
                  <th scope="col" className={`${th} text-right`}>Score</th>
                </tr>
              </thead>
              <tbody>
                {breakdown.members.length === 0 ? (
                  <tr><td colSpan={3} className={`${td} text-center text-slate-400`}>No members to show.</td></tr>
                ) : (
                  breakdown.members.map((m) => (
                    <tr key={m.userId}>
                      <td className={`${td} font-medium text-white`}>{m.username}</td>
                      <td className={`${td} text-right tabular-nums text-slate-300`}>{m.solves}</td>
                      <td className={`${td} text-right font-semibold tabular-nums text-white`}>{m.score.toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="history-heading">
          <h2 id="history-heading" className="mb-3 text-lg font-semibold text-white">Solve history</h2>
          {history.length === 0 ? (
            <p className="rounded-lg border border-white/[0.08] bg-[#0d1017] px-5 py-10 text-center text-sm text-slate-400">
              This team has not solved any challenges yet.
            </p>
          ) : (
            <div className="rounded-lg border border-white/[0.08] bg-[#0d1017]">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th scope="col" className={th}>Challenge</th>
                    <th scope="col" className={`${th} hidden sm:table-cell`}>Solved by</th>
                    <th scope="col" className={`${th} hidden text-right md:table-cell`}>When</th>
                    <th scope="col" className={`${th} text-right`}>Points</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={`${h.challengeId}-${h.username}-${h.solvedAt}`}>
                      <td className={`${td} min-w-0 font-medium text-white`}>
                        {h.title}
                        <span className="block text-xs font-normal text-slate-500 sm:hidden">{h.username} · {formatDateTime(h.solvedAt)}</span>
                      </td>
                      <td className={`${td} hidden text-slate-300 sm:table-cell`}>{h.username}</td>
                      <td className={`${td} hidden text-right tabular-nums text-slate-400 md:table-cell`}>{formatDateTime(h.solvedAt)}</td>
                      <td className={`${td} text-right font-semibold tabular-nums text-emerald-300`}>+{h.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <Footer />
    </CyberBackground>
  );
}
