"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Clock, Lock } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useAuthStore, getStoredToken } from "@/shared/modules/auth/authStore";
import { Footer } from "@/shared/components/layout/Footer";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { CompetitionNav } from "@/shared/components/competitions/public/CompetitionNav";
import { ChallengeGrid } from "@/shared/components/competitions/public/ChallengeGrid";
import { ChallengeModal } from "@/shared/components/competitions/public/ChallengeModal";
import { CompetitionAnnouncements } from "@/shared/components/competitions/public/CompetitionAnnouncements";
import { useCompetitionSocket } from "@/shared/modules/competitions/useCompetitionSocket";
import type {
  CompetitionSolveEvent,
  CompetitionChallengeUpdate,
  CompetitionScoreboardEntry,
  CompetitionAnnouncementEvent,
  CompetitionParticipants,
  CompetitionWavePublishedEvent,
} from "@/shared/modules/competitions/useCompetitionSocket";
import type { CompetitionDetail, ChallengeInfo, ScoreboardEntry } from "@/shared/components/competitions/types";
import toast from "react-hot-toast";

export default function CompetitionChallengesPage() {
  const params = useParams() as { id: string };
  const id = params?.id;

  const { user, isAuthenticated } = useAuthStore();
  const [comp, setComp] = useState<CompetitionDetail | null>(null);

  const isOrganizer = Boolean(
    user?.role?.toLowerCase() === "organizer" ||
    user?.role?.toLowerCase() === "admin" ||
    user?.role?.toLowerCase() === "superadmin" ||
    (user?.username && comp?.organizerName && user.username.toLowerCase() === comp.organizerName.toLowerCase()) ||
    (user?.email && comp?.organizerEmail && user.email.toLowerCase() === comp.organizerEmail.toLowerCase())
  );

  const isStaff = Boolean(
    isOrganizer ||
    user?.role?.toLowerCase() === "warden" ||
    user?.role?.toLowerCase() === "moderator"
  );
  const isAdmin = isStaff;
  const [loading, setLoading] = useState(true);
  const [activeChallenge, setActiveChallenge] = useState<ChallengeInfo | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error" | "info"; msg: string } | undefined>();

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      const { data } = await apiClient.get<CompetitionDetail>(`/api/competitions/${id}`);
      setComp(data);
    } catch {
      console.error("Failed to fetch competition");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Real-time updates from socket
  useCompetitionSocket(id, {
    onSolve: useCallback((payload: CompetitionSolveEvent) => {
      setComp((prev) => {
        if (!prev) return prev;
        const challenges = (prev.challenges || []).map((ch) => {
          if (ch.id !== payload.challengeId) return ch;
          const isMine = user && payload.userId === user.id;
          const isMyTeam = user && prev.registeredUsers?.find((u) => u.userId === user.id)?.teamId === payload.teamId;
          return {
            ...ch,
            solveCount: (ch.solveCount || 0) + 1,
            solved: isMine || isMyTeam ? true : ch.solved,
            solvedBy: ch.solvedBy ? [...ch.solvedBy, payload.userId] : [payload.userId],
            solvedByTeams: payload.teamId
              ? (ch.solvedByTeams ? [...ch.solvedByTeams, payload.teamId] : [payload.teamId])
              : ch.solvedByTeams,
          };
        });
        return { ...prev, challenges };
      });
    }, [user]),
    onChallengeUpdate: useCallback((payload: CompetitionChallengeUpdate) => {
      setComp((prev) => {
        if (!prev) return prev;
        if (payload._deleted) {
          return { ...prev, challenges: (prev.challenges || []).filter((ch) => ch.id !== payload.challengeId) };
        }
        if (payload._created) {
          return { ...prev, challenges: [...(prev.challenges || []), { ...payload, id: payload.challengeId } as unknown as ChallengeInfo] };
        }
        const challenges = (prev.challenges || []).map((ch) => {
          if (ch.id !== payload.challengeId) return ch;
          return {
            ...ch,
            ...(payload.points !== undefined ? { points: payload.points } : {}),
            ...(payload.solveCount !== undefined ? { solveCount: payload.solveCount } : {}),
          };
        });
        return { ...prev, challenges };
      });
    }, []),
    onScoreboard: useCallback((entries: CompetitionScoreboardEntry[]) => {
      setComp((prev) => (prev ? { ...prev, scoreboard: entries as unknown as ScoreboardEntry[] } : prev));
    }, []),
    onAnnouncement: useCallback((payload: CompetitionAnnouncementEvent) => {
      setComp((prev) => {
        if (!prev) return prev;
        const existing = prev.announcements || [];
        if (payload._deleted) {
          return { ...prev, announcements: existing.filter((a) => a.id !== payload.id) };
        }
        if (existing.find((a) => a.id === payload.id)) return prev;
        return { ...prev, announcements: [payload as unknown as typeof existing[number], ...existing] };
      });
    }, []),
    onParticipants: useCallback((payload: CompetitionParticipants) => {
      setComp((prev) => (prev ? { ...prev, registeredUsers: payload.registeredUsers, registeredTeams: payload.registeredTeams } : prev));
    }, []),
    onWavePublished: useCallback((payload: CompetitionWavePublishedEvent) => {
      const count = payload.challengeIds.length;
      const tail = count === 0
        ? ""
        : count === 1
          ? " — 1 new challenge is live"
          : ` — ${count} new challenges are live`;
      toast.success(`Wave "${payload.name}" just published${tail}.`, { duration: 6000 });
      void fetchData();
    }, [fetchData]),
  });

  function isUserRegistered(): boolean {
    if (!comp || !user) return false;
    if (isStaff) return true;
    return (
      comp.registeredUsers?.some((u) => u.userId === user.id) ||
      comp.registeredTeams?.some((t) => t.members.includes(user.username || "")) ||
      false
    );
  }

  const solvedIds = useMemo(() => {
    if (!comp || !user) return new Set<string>();
    const solved = new Set<string>();
    for (const ch of comp.challenges || []) {
      const chAny = ch as { solved?: boolean; solvedBy?: string[]; solvedByTeams?: string[] };
      if (chAny.solved) {
        solved.add(ch.id);
        continue;
      }
      const userTeam = comp.registeredUsers?.find((u) => u.userId === user.id)?.teamId;
      if (userTeam && chAny.solvedByTeams?.includes(userTeam)) {
        solved.add(ch.id);
        continue;
      }
      if (chAny.solvedBy?.includes(user.id)) {
        solved.add(ch.id);
      }
    }
    return solved;
  }, [comp, user]);

  async function handleSubmitFlag(challengeId: string, flag: string) {
    if (!id) return;
    setSubmitting(true);
    setFeedback(undefined);
    try {
      const { data } = await apiClient.post<{ correct?: boolean }>(`/api/competitions/${id}/submit`, { challengeId, flag });
      if (data.correct === false) {
        setFeedback({ kind: "error", msg: "Incorrect flag. Check the format and try again." });
        return;
      }
      setFeedback({ kind: "success", msg: "Correct. Points have been added to your score." });
      toast.success("Flag accepted. Points added.");
    } catch (err: unknown) {
      let msg = "Incorrect flag. Check the format and try again.";
      if (err instanceof Error) {
        msg = err.message;
      } else if (typeof err === "object" && err !== null) {
        const e = err as { response?: { data?: { message?: string } } };
        if (e.response?.data?.message) {
          msg = e.response.data.message;
        }
      }
      setFeedback({ kind: "error", msg });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
        <div className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-4 pb-24 pt-10 sm:px-6" role="status" aria-label="Loading challenges">
          <div className="h-8 w-56 animate-pulse rounded-md bg-white/5" />
          <div className="h-16 animate-pulse rounded-lg bg-white/[0.04]" />
          <div className="space-y-px overflow-hidden rounded-lg">
            {[1, 2, 3, 4, 5, 6].map((n) => (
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
          <p className="text-base font-semibold text-white">Competition not found</p>
          <p className="max-w-sm text-sm text-slate-400">It may have been removed, or the address is wrong.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setLoading(true); void fetchData(); }} className="h-10 cursor-pointer rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 hover:border-white/25">Try again</button>
            <Link href="/competitions" className="flex h-10 items-center rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500">All competitions</Link>
          </div>
        </div>
      </CyberBackground>
    );
  }

  const registered = isUserRegistered();
  const nowStr = new Date().toISOString();
  const isUpcoming = comp.status === "upcoming" || (comp.startTime ? nowStr < comp.startTime : false);
  // The API reports running competitions as "live"; accept both spellings.
  const rawStatus = String(comp.status || "").toLowerCase();
  const isActive = (rawStatus === "active" || rawStatus === "live") && !isUpcoming;

  return (
    <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
      <CompetitionNav
        competitionId={comp.id}
        competitionTitle={comp.title}
        teamBased={comp.teamBased}
        type={comp.competitionType || (comp.teamBased ? "team" : "individual")}
      />

      <div className="relative z-10 mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 pb-24 pt-8 sm:px-6 lg:px-8">
        <CompetitionAnnouncements announcements={comp.announcements || []} />

        <header className="border-b border-white/[0.08] pb-6">
          <h1 className="text-2xl font-semibold text-white sm:text-3xl">Challenges</h1>
          <p className="mt-1 text-sm text-slate-400">
            {comp.teamBased ? "Solves count for your whole team." : "Solves count toward your individual score."}
          </p>
        </header>

        {isStaff || (registered && isActive) ? (
          <>
            {isStaff && (() => {
              const consolePath = isOrganizer ? "organizer" : "warden";
              const currentToken = getStoredToken();
              const configUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";
              const consoleUrl = `${configUrl}/${consolePath}/${comp.id}${currentToken ? `?token=${encodeURIComponent(currentToken)}` : ""}`;
              return (
                <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3 text-sm">
                  <span className="text-amber-200">
                    Previewing challenges with {isOrganizer ? "organizer" : (user?.role || "staff")} access.
                  </span>
                  <a href={consoleUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-amber-300 underline underline-offset-2 hover:text-amber-200">
                    Open {isOrganizer ? "organizer" : "warden"} console
                  </a>
                </div>
              );
            })()}

            <ChallengeGrid
              challenges={comp.challenges || []}
              solvedIds={solvedIds}
              onChallengeClick={setActiveChallenge}
              isAuthenticated={isAuthenticated}
            />
          </>
        ) : (
          <div className="rounded-lg border border-white/[0.08] bg-[#0d1017] px-6 py-14 text-center">
            <Lock size={24} className="mx-auto mb-4 text-slate-500" aria-hidden="true" />
            {!isAuthenticated ? (
              <div className="mx-auto max-w-md space-y-3">
                <h2 className="text-lg font-semibold text-white">Sign in to see the challenges</h2>
                <p className="text-sm leading-relaxed text-slate-400">
                  Challenges are visible to registered participants. Sign in with your ExoQuest account, then register for this competition.
                </p>
                <div className="pt-2">
                  <Link href="/login" className="inline-flex h-10 items-center rounded-md bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-500">
                    Sign in
                  </Link>
                </div>
              </div>
            ) : isUpcoming ? (
              <div className="mx-auto max-w-md space-y-3">
                <span className="inline-flex items-center gap-2 rounded-md bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
                  <Clock size={13} aria-hidden="true" /> Not started
                </span>
                <h2 className="text-lg font-semibold text-white">Challenges unlock at the start time</h2>
                <p className="text-sm text-slate-400">
                  {comp.startTime ? new Date(comp.startTime).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "The start time has not been announced."}
                </p>
              </div>
            ) : !registered ? (
              <div className="mx-auto max-w-md space-y-3">
                <h2 className="text-lg font-semibold text-white">Register to access the challenges</h2>
                <p className="text-sm text-slate-400">You are signed in but not registered for this competition.</p>
                <Link href="/" className="inline-flex h-10 items-center rounded-md bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-500">
                  Go to registration
                </Link>
              </div>
            ) : (
              <div className="mx-auto max-w-md space-y-1">
                <h2 className="text-lg font-semibold text-white">This competition is not running</h2>
                <p className="text-sm text-slate-400">Challenges are only open while the competition is live. Check the scoreboard for final results.</p>
              </div>
            )}
          </div>
        )}
      </div>

      <Footer />

      {activeChallenge && (() => {
        const liveChallenge = comp.challenges?.find((c) => c.id === activeChallenge.id) ?? activeChallenge;
        return (
          <ChallengeModal
            challenge={liveChallenge}
            isAuthenticated={isAuthenticated}
            isRegistered={registered}
            isTeamBased={comp.teamBased}
            competitionId={comp.id}
            onClose={() => {
              setActiveChallenge(null);
              setFeedback(undefined);
            }}
            onSubmit={handleSubmitFlag}
            feedback={feedback}
            submitting={submitting}
          />
        );
      })()}
    </CyberBackground>
  );
}
