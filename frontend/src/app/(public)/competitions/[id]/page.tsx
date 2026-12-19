"use client";

import { useCallback, useEffect, useState, memo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import NextImage from "next/image";
import {
  Loader2, Shield, ArrowRight, ChevronRight,
  AlertCircle, TerminalSquare,
  Check, BookOpen, LayoutGrid, Users, Trophy, Lock
} from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useAuthStore, getStoredToken } from "@/shared/modules/auth/authStore";
import { Footer } from "@/shared/components/layout/Footer";
import { CompetitionNav } from "@/shared/components/competitions/public/CompetitionNav";
import { RegisterCompetitionModal } from "@/shared/components/competitions/RegisterCompetitionModal";
import { CompetitionAuthModal } from "@/shared/components/competitions/CompetitionAuthModal";
import { CompetitionAnnouncements } from "@/shared/components/competitions/public/CompetitionAnnouncements";
import { ReportIssueModal } from "@/shared/components/competitions/ReportIssueModal";
import { useCompetitionSocket } from "@/shared/modules/competitions/useCompetitionSocket";
import type {
  CompetitionAnnouncementEvent,
  CompetitionParticipants,
  CompetitionUpdateEvent,
  CompetitionScoreboardEntry,
  CompetitionWavePublishedEvent,
} from "@/shared/modules/competitions/useCompetitionSocket";
import { CreateTeamModal } from "@/shared/components/teams/CreateTeamModal";
import { JoinTeamModal } from "@/shared/components/teams/JoinTeamModal";
import { MarkdownView } from "@/shared/components/ui/MarkdownView";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { useUserTeam } from "@/shared/modules/teams/useUserTeam";
import type { CompetitionDetail, ScoreboardEntry } from "@/shared/components/competitions/types";
import toast from "react-hot-toast";

function safeImageSrc(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!v) return null;
  if (v.startsWith("data:image/")) return v;
  try {
    if (v.startsWith("http://") || v.startsWith("https://")) {
      new URL(v);
      return v;
    }
  } catch {}
  return null;
}

function formatCountdown(targetIso: string): string {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) return "00:00:00";
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/** Isolated atomic countdown widget â€” ticks every 1s without re-rendering parent */
const CountdownWidget = memo(function CountdownWidget({ targetIso }: { targetIso?: string }) {
  const [countdown, setCountdown] = useState<string>("00:00:00");

  useEffect(() => {
    if (!targetIso) return;
    const tick = () => setCountdown(formatCountdown(targetIso));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [targetIso]);

  return <span className="text-xl font-semibold tabular-nums text-white">{countdown}</span>;
});

/** Memoized markdown section â€” avoids re-parsing when unrelated state updates */
const MarkdownSection = memo(function MarkdownSection({ title, source, action }: { title: string; source?: string; action?: React.ReactNode }) {
  if (!source || !source.trim()) return null;
  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        {action}
      </div>
      <div className="prose prose-invert max-w-3xl text-[15px] leading-relaxed text-slate-300 prose-headings:font-semibold prose-headings:text-white prose-a:text-blue-400">
        <MarkdownView source={source} />
      </div>
    </section>
  );
});

function formatDateTime(iso?: string): string {
  if (!iso) return "â€”";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "â€”";
  return d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function StatRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-slate-400">{label}</dt>
      <dd className="text-right text-sm font-medium text-white">{children}</dd>
    </div>
  );
}

const primaryBtn =
  "flex h-11 w-full cursor-pointer items-center justify-between rounded-md bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500 active:bg-blue-700";
const secondaryBtn =
  "flex h-11 w-full cursor-pointer items-center justify-between rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white";

export default function PublicCompetitionDetailPage() {
  const params = useParams() as { id: string };
  const id = params?.id;

  const { user, isAuthenticated } = useAuthStore();

  const [comp, setComp] = useState<CompetitionDetail | null>(null);
  const { team: userTeam, refresh: refreshUserTeam } = useUserTeam(comp?.id);
  const [loading, setLoading] = useState(true);

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showCreateTeamModal, setShowCreateTeamModal] = useState(false);
  const [showJoinTeamModal, setShowJoinTeamModal] = useState(false);
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [isSubdomain, setIsSubdomain] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const host = window.location.hostname.toLowerCase();
      setIsSubdomain(
        (host.endsWith(".localhost") || host.endsWith(".exoquest.dev")) &&
        !["www", "competitions", "admin", "accounts", "api"].includes(host.split(".")[0])
      );
    }
  }, []);

  const isOrganizer = Boolean(
    user?.role?.toLowerCase() === "organizer" ||
    user?.role?.toLowerCase() === "admin" ||
    user?.role?.toLowerCase() === "superadmin" ||
    (user?.username && comp?.organizerName && user.username.toLowerCase() === comp.organizerName.toLowerCase()) ||
    (user?.email && comp?.organizerEmail && user.email.toLowerCase() === comp.organizerEmail.toLowerCase()) ||
    (user?.email && comp?.wardenEmail && user.email.toLowerCase() === comp.wardenEmail.toLowerCase())
  );

  const isStaff = Boolean(
    isOrganizer ||
    user?.role?.toLowerCase() === "warden" ||
    user?.role?.toLowerCase() === "moderator"
  );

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

  useCompetitionSocket(id, {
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
    onUpdate: useCallback((payload: CompetitionUpdateEvent) => {
      setComp((prev) => (prev ? ({ ...prev, ...payload } as CompetitionDetail) : prev));
    }, []),
    onScoreboard: useCallback((entries: CompetitionScoreboardEntry[]) => {
      setComp((prev) => (prev ? { ...prev, scoreboard: entries as unknown as ScoreboardEntry[] } : prev));
    }, []),
    onWavePublished: useCallback((payload: CompetitionWavePublishedEvent) => {
      const count = payload.challengeIds.length;
      const tail = count === 0 ? "" : count === 1 ? " â€” 1 new challenge is live" : ` â€” ${count} new challenges are live`;
      toast.success(`Wave "${payload.name}" just published${tail}.`, { duration: 6000 });
    }, []),
  });

  function isUserRegistered(): boolean {
    if (!comp || !user) return false;
    if (isStaff) return true; // Tournament organizers and wardens hold authoritative operations clearance
    return (
      comp.registeredUsers?.some((u) => u.userId === user.id) ||
      comp.registeredTeams?.some((t) =>
        t.members.includes(user.username || "")
      ) ||
      false
    );
  }

  if (loading) {
    return (
      <CyberBackground>
        <div className="flex min-h-screen items-center justify-center" role="status" aria-live="polite">
          <div className="flex flex-col items-center gap-3 text-blue-400">
            <Loader2 size={28} className="animate-spin" aria-hidden="true" />
            <span className="text-sm text-slate-400">
              Loading competition...
            </span>
          </div>
        </div>
      </CyberBackground>
    );
  }

  if (!comp) {
    return (
      <CyberBackground>
        <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-4" role="alert">
          <div className="w-full rounded-lg border border-white/10 bg-[#0d1017] p-8 text-center">
            <p className="mb-2 text-base font-semibold text-white">Competition not found</p>
            <p className="mb-6 text-sm text-slate-400">It may have been removed, or the address is wrong. Check the link and try again.</p>
            <div className="flex justify-center gap-2">
              <button type="button" onClick={() => { setLoading(true); fetchData(); }} className="h-10 cursor-pointer rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 hover:border-white/25">Try again</button>
              <Link href="/competitions" className="flex h-10 items-center rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500">All competitions</Link>
            </div>
          </div>
        </div>
      </CyberBackground>
    );
  }

  const bannerSrc = safeImageSrc(comp.banner);
  const registered = isUserRegistered();
  // The API reports "live" for running competitions; normalise it, and treat a passed end time as ended.
  const rawStatus = String(comp.status || "").toLowerCase();
  const endPassed = comp.endTime ? new Date(comp.endTime).getTime() < Date.now() : false;
  const isEnded = rawStatus === "ended" || (rawStatus !== "upcoming" && endPassed);
  const isUpcoming = !isEnded && rawStatus === "upcoming";
  const isActive = !isEnded && !isUpcoming;

  return (
    <CyberBackground>
      <CompetitionNav
        competitionId={comp.id}
        competitionTitle={comp.title}
        teamBased={comp.teamBased}
        type={comp.competitionType || (comp.teamBased ? "team" : "individual")}
        isRegistered={isUserRegistered()}
        onOpenAuthModal={() => setShowAuthModal(true)}
      />

      <main className="mx-auto w-full max-w-7xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
        <header className="mb-8 flex flex-col gap-4 border-b border-white/[0.08] pb-8">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className={`rounded-md px-2.5 py-1 ${isActive ? "bg-emerald-500/10 text-emerald-300" : isUpcoming ? "bg-amber-500/10 text-amber-300" : "bg-slate-500/15 text-slate-300"}`}>
              {isActive ? "Live" : isUpcoming ? "Starts soon" : "Ended"}
            </span>
            <span className="rounded-md bg-white/[0.05] px-2.5 py-1 text-slate-300">{comp.teamBased ? "Teams" : "Individual"}</span>
            <span className="rounded-md bg-white/[0.05] px-2.5 py-1 text-slate-300">{comp.scoringMode === "dynamic" || comp.dynamicScoring ? "Dynamic scoring" : "Static scoring"}</span>
            {isAuthenticated && (registered || isStaff) && (
              <span className="flex items-center gap-1 rounded-md bg-blue-500/10 px-2.5 py-1 text-blue-300">
                <Check size={12} aria-hidden="true" />
                {isStaff ? `${user?.role || "Staff"} access` : "Registered"}
              </span>
            )}
          </div>
          <h1 className="text-3xl font-semibold text-white sm:text-4xl">{comp.title}</h1>
        </header>

        {comp.scoreboardFrozen && (
          <div role="status" className="mb-6 flex items-start gap-3 rounded-md border border-amber-500/30 bg-amber-500/[0.08] p-4 text-amber-200">
            <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium">Scoreboard is frozen</p>
              <p className="mt-0.5 text-sm text-amber-200/80">Rankings are not updating right now. Solves still count toward your final score.</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="space-y-10 lg:col-span-8">
            {bannerSrc && (
              <div className="relative h-56 overflow-hidden rounded-lg border border-white/[0.08] sm:h-72 lg:h-80">
                <NextImage src={bannerSrc} alt="" fill className="object-cover" unoptimized />
              </div>
            )}
            <MarkdownSection title="About this competition" source={comp.description} />
            <MarkdownSection
              title="Rules"
              source={comp.rules}
              action={
                <Link href={`/competitions/${comp.id}/rules`} className="flex items-center gap-1 text-sm text-blue-400 hover:text-blue-300">
                  Open rules page <ChevronRight size={14} aria-hidden="true" />
                </Link>
              }
            />
            <CompetitionAnnouncements announcements={comp.announcements || []} />
          </div>

          <aside className="space-y-6 lg:sticky lg:top-32 lg:col-span-4" aria-label="Competition summary">
            <div className="rounded-lg border border-white/[0.08] bg-[#0d1017]">
              <div className="p-5">
                {!isEnded && (
                  <div className="mb-4 border-b border-white/[0.06] pb-4">
                    <p className="text-sm text-slate-400">{isUpcoming ? "Starts in" : "Time remaining"}</p>
                    <CountdownWidget targetIso={isUpcoming ? comp.startTime : comp.endTime} />
                  </div>
                )}
                <dl className="divide-y divide-white/[0.06]">
                  <StatRow label="Starts">{formatDateTime(comp.startTime)}</StatRow>
                  <StatRow label="Ends">{formatDateTime(comp.endTime)}</StatRow>
                  <StatRow label="Challenges">{comp.challengeIds?.length || 0}</StatRow>
                  <StatRow label={comp.teamBased ? "Teams" : "Participants"}>
                    {comp.teamBased ? (comp.registeredTeams?.length || 0) : (comp.registeredUsers?.length || 0)}
                  </StatRow>
                  {comp.teamBased && <StatRow label="Team size">Up to {comp.maxTeamSize || 4}</StatRow>}
                  <StatRow label="Access">{comp.visibility === "public" ? "Open" : "Restricted"}</StatRow>
                </dl>
              </div>

              <div className="space-y-3 border-t border-white/[0.08] p-5">
                {comp.teamBased && userTeam && (
                  <div className="rounded-md bg-white/[0.04] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-medium text-white"><Users size={14} aria-hidden="true" /> {userTeam.name}</span>
                      <span className="text-xs text-slate-400">{userTeam.role === "owner" ? "Captain" : "Member"}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{userTeam.memberCount || 1} of {comp.maxTeamSize || 4} members</p>
                    <Link href={isSubdomain ? "/teams" : `/competitions/${comp.id}/teams`} className="mt-2 inline-flex items-center gap-1 text-sm text-blue-400 hover:text-blue-300">
                      Manage team and invites <ChevronRight size={12} aria-hidden="true" />
                    </Link>
                  </div>
                )}

                {isStaff && (() => {
                  const consolePath = isOrganizer ? "organizer" : "warden";
                  const currentToken = getStoredToken();
                  const configPortUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";
                  const consoleUrl = `${configPortUrl}/${consolePath}/${comp.id}${currentToken ? `?token=${encodeURIComponent(currentToken)}` : ""}`;
                  return (
                    <>
                      <a href={consoleUrl} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
                        <span className="flex items-center gap-2"><TerminalSquare size={15} aria-hidden="true" /> Open {isOrganizer ? "organizer" : "warden"} console</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </a>
                      <Link href={isSubdomain ? "/challenges" : `/competitions/${comp.id}/challenges`} className={secondaryBtn}>
                        <span>Preview challenges</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </>
                  );
                })()}

                {isAuthenticated && !isStaff && registered && isActive && (
                  <Link href={isSubdomain ? "/challenges" : `/competitions/${comp.id}/challenges`} className={primaryBtn}>
                    <span>Go to challenges</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                )}

                {isAuthenticated && !isStaff && registered && isUpcoming && (
                  <p className="rounded-md bg-amber-500/[0.08] p-3.5 text-sm text-amber-200">
                    You are registered. Challenges open when the competition starts.
                  </p>
                )}

                {isAuthenticated && !isStaff && !registered && (isActive || isUpcoming) && (
                  comp.teamBased ? (
                    <Link href={isSubdomain ? "/arena/entry" : `/competitions/${comp.id}/arena/entry`} className={primaryBtn}>
                      <span>Join or create a team</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  ) : (
                    <button type="button" onClick={() => setShowRegisterModal(true)} className={primaryBtn}>
                      <span>Register</span>
                      <Check size={15} aria-hidden="true" />
                    </button>
                  )
                )}

                {!isAuthenticated && (isActive || isUpcoming) && (
                  <button type="button" onClick={() => setShowAuthModal(true)} className={primaryBtn}>
                    <span>Sign in to register</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                )}

                {isEnded && (
                  <Link href={`/competitions/${comp.id}/scoreboard`} className={primaryBtn}>
                    <span>View final scoreboard</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>

            <nav aria-label="Competition pages" className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#0d1017]">
              <ul className="divide-y divide-white/[0.06]">
                {[
                  { href: `/competitions/${comp.id}/rules`, label: "Rules", Icon: BookOpen },
                  { href: `/competitions/${comp.id}/challenges`, label: "Challenges", Icon: LayoutGrid },
                  ...(comp.teamBased ? [{ href: `/competitions/${comp.id}/teams`, label: "Teams", Icon: Users }] : []),
                  { href: `/competitions/${comp.id}/scoreboard`, label: "Scoreboard", Icon: Trophy },
                ].map(({ href, label, Icon }) => (
                  <li key={label}>
                    <Link href={href} className="group flex items-center justify-between px-5 py-3 text-sm text-slate-300 transition-colors hover:bg-white/[0.03] hover:text-white">
                      <span className="flex items-center gap-2.5"><Icon size={15} className="text-slate-500 group-hover:text-blue-400" aria-hidden="true" /> {label}</span>
                      <ChevronRight size={14} className="text-slate-600" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
                <li>
                  <button type="button" onClick={() => setShowIssueModal(true)} className="group flex w-full cursor-pointer items-center justify-between px-5 py-3 text-left text-sm text-slate-300 transition-colors hover:bg-white/[0.03] hover:text-white">
                    <span className="flex items-center gap-2.5"><AlertCircle size={15} className="text-slate-500 group-hover:text-red-400" aria-hidden="true" /> Report a problem</span>
                    <ChevronRight size={14} className="text-slate-600" aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </nav>
          </aside>
        </div>
      </main>

      <Footer />

      {/* â”€â”€â”€ Lazy Mounted Modals â”€â”€â”€ */}
      {showIssueModal && (
        <ReportIssueModal
          open={showIssueModal}
          competitionId={comp.id}
          competitionTitle={comp.title}
          onClose={() => setShowIssueModal(false)}
        />
      )}
      {showRegisterModal && (
        <RegisterCompetitionModal
          open={showRegisterModal}
          competition={comp}
          userId={user?.id}
          userTeamId={userTeam?.id}
          onClose={() => setShowRegisterModal(false)}
          onSuccess={async () => {
            setShowRegisterModal(false);
            toast.success("Registration complete.");
            await fetchData();
            await refreshUserTeam();
          }}
        />
      )}
      {showCreateTeamModal && (
        <CreateTeamModal
          open={showCreateTeamModal}
          onClose={() => setShowCreateTeamModal(false)}
          competitionId={comp.id}
          onCreated={async () => {
            setShowCreateTeamModal(false);
            toast.success("Squad created.");
            await refreshUserTeam();
          }}
        />
      )}
      {showJoinTeamModal && (
        <JoinTeamModal
          open={showJoinTeamModal}
          onClose={() => setShowJoinTeamModal(false)}
          competitionId={comp.id}
          onJoined={async () => {
            setShowJoinTeamModal(false);
            toast.success("Squad joined.");
            await refreshUserTeam();
          }}
        />
      )}
      {showAuthModal && (
        <CompetitionAuthModal
          open={showAuthModal}
          competitionId={comp.id}
          competitionTitle={comp.title}
          onClose={() => setShowAuthModal(false)}
          onSuccess={async () => {
            setShowAuthModal(false);
            await fetchData();
            await refreshUserTeam();
          }}
        />
      )}
    </CyberBackground>
  );
}
