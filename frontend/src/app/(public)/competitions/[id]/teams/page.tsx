"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import apiClient from "@/shared/lib/apiClient";
import axios from "axios";
import toast from "react-hot-toast";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { useFeatures } from "@/shared/lib/useFeatures";
import { useUserTeam } from "@/shared/modules/teams/useUserTeam";
import { normalizeTeamList } from "@/shared/lib/teamList";

import { CreateTeamModal } from "@/shared/components/teams/CreateTeamModal";
import { JoinTeamModal } from "@/shared/components/teams/JoinTeamModal";

import { CompetitionNav } from "@/shared/components/competitions/public/CompetitionNav";
import { Footer } from "@/shared/components/layout/Footer";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { ConfirmModal } from "@/shared/components/ui/ConfirmModal";

import {
  Loader2,
  Users,
  Shield,
  Trash2,
  ArrowUpCircle,
  Copy,
  Check,
  Link as LinkIcon,
  Search,
  Key,
  UserCheck,
  Award,
  Zap,
  RefreshCw,
  LogOut,
  Settings,
  Radio,
  Crown,
  ChevronRight,
  AlertCircle,
  X,
  User,
} from "lucide-react";

type TeamMember = {
  userId: string;
  username: string;
  role: "owner" | "member";
  joinedAt: string;
  avatarUrl?: string | null;
};

type TeamOwnerTeamPayload = {
  id: string;
  name: string;
  logo?: string;
  motto?: string;
  members: TeamMember[];
  leaderId?: string;
  ownerId?: string;
  ownerUsername?: string;
  competitionId?: string;
};

function CapacityGauge({ current, max }: { current: number; max: number }) {
  const isFull = current >= max;
  return (
    <div className="space-y-2 font-mono">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white/40 uppercase tracking-wider text-[10px] font-bold">
          Squad Capacity Gauge
        </span>
        <span className={`font-black ${isFull ? "text-amber-400" : "text-cyan-400"}`}>
          {current}/{max} Operators Assigned
        </span>
      </div>
      {/* Segmented Capacity Bar */}
      <div className="flex items-center gap-1.5">
        {Array.from({ length: max }).map((_, i) => {
          const filled = i < current;
          return (
            <div
              key={i}
              className={`h-2.5 flex-1 rounded-sm transition-all duration-300 ${
                filled
                  ? isFull
                    ? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]"
                    : "bg-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.6)]"
                  : "bg-white/[0.08] border border-white/[0.05]"
              }`}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-white/40">
        <span>{isFull ? "Max Roster Limit Reached" : `${max - current} slots open for recruitment`}</span>
        <span className={isFull ? "text-amber-400 font-bold" : "text-emerald-400 font-bold"}>
          ● {isFull ? "ROSTER SEALED" : "RECRUITING OPERATORS"}
        </span>
      </div>
    </div>
  );
}

export default function CompetitionTeamsPage() {
  const params = useParams() as { id: string };
  const competitionId = params?.id;
  const searchParams = useSearchParams();
  const router = useRouter();

  const { user, isAuthenticated } = useAuthStore();
  const features = useFeatures();
  const teamInvitesEnabled = features.team_invites === true;
  const teamManagementEnabled = features.team_management === true;
  const {
    team: userTeam,
    loading: loadingUserTeam,
    refresh: refreshUserTeam,
  } = useUserTeam(competitionId);

  const { isOwner } = useMemo(() => {
    return { isOwner: !!userTeam && userTeam.role === "owner" };
  }, [userTeam]);

  const [compDetail, setCompDetail] = useState<any>(null);
  const [participants, setParticipants] = useState<any[]>([]);
  const [registeredTeams, setRegisteredTeams] = useState<any[]>([]);
  const [loadingParticipants, setLoadingParticipants] = useState(true);
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [squadSearchQuery, setSquadSearchQuery] = useState("");

  const [teamDetails, setTeamDetails] = useState<TeamOwnerTeamPayload | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  const [showCreateTeamModal, setShowCreateTeamModal] = useState(false);
  const [showJoinTeamModal, setShowJoinTeamModal] = useState(false);

  // Modals for Member Actions
  const [kickTarget, setKickTarget] = useState<{ userId: string; username: string } | null>(null);
  const [kicking, setKicking] = useState(false);

  const [promoteTarget, setPromoteTarget] = useState<{ userId: string; username: string } | null>(null);
  const [promoting, setPromoting] = useState(false);

  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // Recruitment Link State
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Settings State
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    name: "",
    motto: "",
    password: "",
  });

  const maxTeamSize = compDetail?.maxTeamSize || compDetail?.teamSize || 4;

  useEffect(() => {
    if (!competitionId) return;

    const loadData = async () => {
      try {
        const compRes = await apiClient.get(`/api/competitions/${competitionId}`);
        let comp = compRes.data;
        setCompDetail(comp);

        const isInd =
          comp?.competitionType === "individual" || comp?.teamBased === false;

        if (isInd && isAuthenticated && user) {
          const isReg = comp.registeredUsers?.some(
            (u: any) =>
              u.userId === user.id ||
              u.username?.toLowerCase() === user.username?.toLowerCase(),
          );
          if (!isReg) {
            await apiClient
              .post(`/api/competitions/${competitionId}/register`)
              .catch(() => null);
            const updatedComp = await apiClient.get(
              `/api/competitions/${competitionId}`,
            );
            comp = updatedComp.data;
            setCompDetail(comp);
          }
        }

        const [partRes, teamsRes, scoreRes] = await Promise.all([
          apiClient
            .get(`/api/competitions/${competitionId}/participants`)
            .catch(() => ({ data: { users: [], registeredTeams: [] } })),
          isAuthenticated
            ? apiClient
                .get(`/api/competitions/${competitionId}/teams`)
                .catch(() => ({ data: { teams: [] } }))
            : Promise.resolve({ data: { teams: [] } }),
          apiClient
            .get(`/api/competitions/${competitionId}/scoreboard`)
            .catch(() => ({ data: [] })),
        ]);

        const rawUsers: any[] =
          partRes.data?.registeredUsers || partRes.data?.users || comp.registeredUsers || [];
        const rawTeams: any[] = normalizeTeamList(teamsRes.data?.teams);
        const scoreboardEntries: any[] = scoreRes.data || comp.scoreboard || [];

        const scoreMap: Record<string, { score: number; solves: number }> = {};
        scoreboardEntries.forEach((s: any) => {
          if (s.userId)
            scoreMap[s.userId.toString().toLowerCase()] = {
              score: s.score || 0,
              solves: s.solves || 0,
            };
          if (s.username)
            scoreMap[s.username.toString().toLowerCase()] = {
              score: s.score || 0,
              solves: s.solves || 0,
            };
          if (s.teamId)
            scoreMap[s.teamId.toString().toLowerCase()] = {
              score: s.score || 0,
              solves: s.solves || 0,
            };
          if (s.teamName)
            scoreMap[s.teamName.toString().toLowerCase()] = {
              score: s.score || 0,
              solves: s.solves || 0,
            };
        });

        // Map individual participants
        const fullUsers: any[] = rawUsers.map((u: any) => {
          const byId = u.userId ? scoreMap[u.userId.toString().toLowerCase()] : null;
          const byName = u.username
            ? scoreMap[u.username.toString().toLowerCase()]
            : null;
          const sc = byId || byName || { score: 0, solves: 0 };
          return {
            userId: u.userId,
            username: u.username,
            registeredAt: u.registeredAt,
            score: sc.score,
            solves: sc.solves,
          };
        });

        const cleanUsers = fullUsers
          .filter((u: any) => {
            const name = (u.username || "").toLowerCase();
            return name !== "superadmin" && name !== "admin";
          })
          .sort((a: any, b: any) => (b.score || 0) - (a.score || 0));
        setParticipants(cleanUsers);

        // Map registered teams with score & solves
        const fullTeams: any[] = rawTeams.map((t: any) => {
          const byId = t.teamId ? scoreMap[t.teamId.toString().toLowerCase()] : null;
          const byName = t.teamName
            ? scoreMap[t.teamName.toString().toLowerCase()]
            : null;
          const sc = byId || byName || { score: 0, solves: 0 };
          return {
            teamId: t.teamId,
            teamName: t.teamName,
            status: t.status,
            memberCount: t.memberCount,
            members: t.members || [],
            registeredAt: t.registeredAt,
            score: sc.score,
            solves: sc.solves,
          };
        });
        setRegisteredTeams(fullTeams);
      } catch (err) {
        console.error("Failed to load participants", err);
      } finally {
        setLoadingParticipants(false);
      }
    };

    loadData();
  }, [competitionId, isAuthenticated, user]);

  const fetchTeamDetails = useCallback(async () => {
    if (!competitionId) return;
    if (!userTeam) {
      setTeamDetails(null);
      setDetailsError(null);
      return;
    }

    setLoadingDetails(true);
    setDetailsError(null);
    try {
      const res = await apiClient.get<TeamOwnerTeamPayload>(
        `/api/competitions/${competitionId}/teams/my`,
      );
      if (!res.data) {
        setTeamDetails(null);
        return;
      }
      setTeamDetails(res.data);
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response?.status === 404) {
        setTeamDetails(null);
      } else {
        setDetailsError(
          err instanceof Error ? err.message : "Failed to load team details",
        );
      }
    } finally {
      setLoadingDetails(false);
    }
  }, [competitionId, userTeam]);

  const fetchRef = useRef(fetchTeamDetails);
  useEffect(() => {
    fetchRef.current = fetchTeamDetails;
  }, [fetchTeamDetails]);

  useEffect(() => {
    if (!isAuthenticated || !userTeam) return;
    fetchRef.current();
  }, [isAuthenticated, userTeam]);

  useEffect(() => {
    if (teamDetails) {
      setSettingsForm((prev) => ({
        ...prev,
        name: teamDetails.name || "",
        motto: (teamDetails as any).motto || "",
      }));
    }
  }, [teamDetails]);

  // Handle invitation link parameter
  useEffect(() => {
    const invite = searchParams.get("invite");
    if (teamInvitesEnabled && invite && !userTeam && isAuthenticated) {
      const timer = window.setTimeout(() => setShowJoinTeamModal(true), 0);
      return () => window.clearTimeout(timer);
    }
  }, [searchParams, userTeam, isAuthenticated, teamInvitesEnabled]);

  async function handleUpdateTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!teamManagementEnabled || !competitionId) return;
    setSavingSettings(true);
    try {
      const payload: any = {
        name: settingsForm.name,
        motto: settingsForm.motto,
      };
      if (settingsForm.password) payload.password = settingsForm.password;

      await apiClient.put(
        `/api/competitions/${competitionId}/teams/my`,
        payload,
      );
      toast.success("Squad directives updated successfully");
      setSettingsForm((prev) => ({ ...prev, password: "" }));
      await refreshUserTeam();
      await fetchTeamDetails();
    } catch (err: unknown) {
      toast.error(
        (err as any)?.response?.data?.message || "Failed to update squad directives",
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function generateInvite() {
    if (!teamInvitesEnabled || !competitionId) return;
    setInviteBusy(true);
    try {
      const res = await apiClient.post<{
        inviteCode: string;
        inviteUrl: string;
      }>(`/api/competitions/${competitionId}/teams/my/invites`);
      setInviteCode(res.data.inviteCode);
      setInviteUrl(res.data.inviteUrl);
      toast.success("New squad recruitment key dispatched");
    } catch (err: unknown) {
      toast.error(
        (err as any)?.response?.data?.message || "Failed to generate recruitment key",
      );
    } finally {
      setInviteBusy(false);
    }
  }

  async function copyInvite() {
    const text = inviteUrl || (inviteCode ? `Invite code: ${inviteCode}` : "");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      toast.success("Recruitment key copied to clipboard");
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      toast.error("Failed to copy key");
    }
  }

  async function handleKick() {
    if (!teamManagementEnabled || !teamDetails || !kickTarget) return;
    setKicking(true);
    try {
      await apiClient.post(
        `/api/competitions/${competitionId}/teams/my/kick/${kickTarget.userId}`,
      );
      toast.success(`Discharged ${kickTarget.username} from squad roster`);
      setKickTarget(null);
      await refreshUserTeam();
      await fetchTeamDetails();
    } catch (err: unknown) {
      toast.error(
        (err as any)?.response?.data?.message || "Failed to discharge operator",
      );
    } finally {
      setKicking(false);
    }
  }

  async function handlePromote() {
    if (!teamManagementEnabled || !teamDetails || !promoteTarget) return;
    setPromoting(true);
    try {
      await apiClient.post(
        `/api/competitions/${competitionId}/teams/my/transfer/${promoteTarget.userId}`,
      );
      toast.success(`Transferred Captain leadership to @${promoteTarget.username}`);
      setPromoteTarget(null);
      await refreshUserTeam();
      await fetchTeamDetails();
    } catch (err: unknown) {
      toast.error(
        (err as any)?.response?.data?.message || "Failed to transfer leadership",
      );
    } finally {
      setPromoting(false);
    }
  }

  async function handleLeaveTeam() {
    if (!userTeam?.id) return;
    setLeaving(true);
    try {
      await apiClient.post(`/api/competitions/${competitionId}/teams/${userTeam.id}/leave`);
      toast.success("Successfully discharged from squad");
      setShowLeaveModal(false);
      await refreshUserTeam();
      await fetchTeamDetails();
    } catch (err: unknown) {
      toast.error(
        (err as any)?.response?.data?.message || "Failed to leave squad",
      );
    } finally {
      setLeaving(false);
    }
  }

  const members = teamDetails?.members ?? [];
  const isIndividual =
    compDetail?.competitionType === "individual" ||
    compDetail?.teamBased === false;
  const title = compDetail?.title || "Competition";

  const filteredUsers = useMemo(() => {
    if (!userSearchQuery.trim()) return participants;
    const q = userSearchQuery.toLowerCase().trim();
    return participants.filter((p) => p.username?.toLowerCase().includes(q));
  }, [participants, userSearchQuery]);

  const filteredSquads = useMemo(() => {
    if (!squadSearchQuery.trim()) return registeredTeams;
    const q = squadSearchQuery.toLowerCase().trim();
    return registeredTeams.filter(
      (t) =>
        t.teamName?.toLowerCase().includes(q) ||
        (t.members && t.members.some((m: string) => m.toLowerCase().includes(q))),
    );
  }, [registeredTeams, squadSearchQuery]);

  if (!competitionId) {
    return (
      <CyberBackground className="flex min-h-screen flex-col bg-[#07090e] text-white">
        <div className="flex min-h-screen items-center justify-center">
          <p className="font-mono text-sm text-white/50">Competition ID missing.</p>
        </div>
      </CyberBackground>
    );
  }

  return (
    <CyberBackground className="flex min-h-screen flex-col bg-[#07090e] text-white">
      <CompetitionNav
        competitionId={competitionId}
        competitionTitle={title}
        teamBased={compDetail?.teamBased}
        type={
          compDetail?.competitionType ||
          (compDetail?.teamBased ? "team" : "individual")
        }
      />

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-8 sm:px-6 lg:px-8 z-10 space-y-8">
        {/* ── Header HUD Directive ── */}
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-widest text-cyan-400">
                <Radio size={12} className="text-cyan-400 animate-pulse" />
                // {isIndividual ? "SOLO COMBATANT REGISTRY" : "SQUAD OPERATIONS HQ"}
              </span>
              <span className="h-1 w-1 rounded-full bg-cyan-400" />
              <span className="font-mono text-[10px] text-white/40 uppercase">
                {isIndividual ? "Individual Mode" : "Squad Protocol"}
              </span>
            </div>
            <h1 className="font-mono text-2xl font-black uppercase tracking-tight text-white sm:text-3xl lg:text-4xl">
              {isIndividual ? "Enlisted Combatants" : "Squad Operations HQ"}
            </h1>
            <p className="font-mono text-xs text-white/50 max-w-2xl">
              {isIndividual
                ? "Tactical registry of authorized combatants competing in this individual cybersecurity tournament."
                : userTeam
                ? "Manage operational squad manifest, monitor team capacity, rotate recruitment keys, and update team credentials."
                : "Enlist under an existing squad commander with a recruitment key or establish command over a new combat unit."}
            </p>
          </div>
        </div>

        {/* ── Mode 1: Individual Roster View ── */}
        {isIndividual ? (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40"
                />
                <input
                  type="text"
                  placeholder="Filter combatants by username..."
                  value={userSearchQuery}
                  onChange={(e) => setUserSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0c101c] py-2.5 pl-9 pr-9 font-mono text-xs text-white placeholder-white/30 transition-all focus:border-cyan-500/50 focus:bg-[#0f1424] focus:outline-none"
                />
                {userSearchQuery && (
                  <button
                    onClick={() => setUserSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <div className="font-mono text-xs text-white/40">
                Authorized Operators:{" "}
                <span className="font-bold text-white">{participants.length}</span>
              </div>
            </div>

            {loadingParticipants ? (
              <div className="flex items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0c101c] py-16">
                <Loader2 size={24} className="animate-spin text-cyan-400" />
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0c101c] p-12 text-center shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
                <Users size={32} className="mx-auto mb-3 text-white/30" />
                <p className="font-mono text-sm font-bold text-white">
                  No matching combatants found.
                </p>
                <p className="mt-1 font-mono text-xs text-white/40">
                  Try searching for a different operator codename.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c101c] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
                <table className="w-full text-left font-mono text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-white/[0.02] text-[10px] uppercase tracking-wider text-white/40">
                      <th className="px-6 py-4 w-16">Rank</th>
                      <th className="px-6 py-4">Operator Codename</th>
                      <th className="px-6 py-4 text-right">Points</th>
                      <th className="px-6 py-4 text-center">Solves</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {filteredUsers.map((p: any, idx: number) => {
                      const isMe =
                        user &&
                        (p.userId === user.id ||
                          p.username?.toLowerCase() === user.username?.toLowerCase());
                      return (
                        <tr
                          key={p.userId || idx}
                          className={`transition-colors ${
                            isMe
                              ? "bg-cyan-500/10 hover:bg-cyan-500/15 border-l-2 border-l-cyan-400"
                              : "hover:bg-white/[0.02]"
                          }`}
                        >
                          <td className="px-6 py-4 font-bold text-white/40">
                            #{idx + 1}
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-purple-500/30 bg-purple-500/10 font-bold text-purple-300">
                                {(p.username || "?").charAt(0).toUpperCase()}
                              </div>
                              <span className="font-sans font-bold text-white">
                                {p.username}
                              </span>
                              {isMe && (
                                <span className="rounded border border-cyan-500/40 bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
                                  YOU
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right font-black text-cyan-400 tabular-nums">
                            {(p.score ?? 0).toLocaleString()} PTS
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-emerald-400 font-bold">
                              <Zap size={10} />
                              {p.solves ?? 0}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : loadingUserTeam ? (
          <div className="flex items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0c101c] py-24">
            <Loader2 size={26} className="animate-spin text-cyan-400" />
          </div>
        ) : !userTeam ? (
          /* ── Mode 2: Non-Squad Recruitment View (Dual Action Bento) ── */
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Card A: Form New Squad */}
              <div className="relative group overflow-hidden rounded-2xl border border-cyan-500/40 bg-gradient-to-b from-cyan-500/10 via-[#0c101c] to-[#07090e] p-8 shadow-xl hover:border-cyan-400 transition-all duration-300">
                <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-cyan-400 to-cyan-600 shadow-[0_0_15px_rgba(6,182,212,0.8)]" />
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/20 text-cyan-300 mb-6 shadow-[0_0_20px_rgba(6,182,212,0.3)]">
                  <Crown size={28} />
                </div>
                <h3 className="font-mono text-xl font-black uppercase text-white tracking-wide">
                  Assume Command // Form Squad
                </h3>
                <p className="mt-2 font-mono text-xs text-white/60 leading-relaxed">
                  Establish a new tactical squad as Captain. Name your unit, define your operational motto, configure security passkeys, and enlist top operators.
                </p>
                <div className="mt-8 pt-6 border-t border-white/[0.08]">
                  <button
                    onClick={() => setShowCreateTeamModal(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-6 py-3.5 font-mono text-xs font-black uppercase tracking-wider text-black transition-all hover:bg-cyan-400 hover:scale-[1.02] active:scale-[0.98] shadow-[0_0_20px_rgba(6,182,212,0.4)]"
                  >
                    <span>Form New Combat Squad</span>
                    <ChevronRight size={14} className="stroke-[3]" />
                  </button>
                </div>
              </div>

              {/* Card B: Join via Secret Key */}
              <div className="relative group overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.04] via-[#0c101c] to-[#07090e] p-8 shadow-xl hover:border-white/20 transition-all duration-300">
                <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-purple-400 to-indigo-600 shadow-[0_0_15px_rgba(168,85,247,0.5)]" />
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-purple-400/40 bg-purple-500/20 text-purple-300 mb-6 shadow-[0_0_20px_rgba(168,85,247,0.3)]">
                  <Key size={28} />
                </div>
                <h3 className="font-mono text-xl font-black uppercase text-white tracking-wide">
                  Enlist Under Captain // Join Squad
                </h3>
                <p className="mt-2 font-mono text-xs text-white/60 leading-relaxed">
                  Deploy as a tactical operator under an established unit. Enter the squad name and authorized security password dispatched by your commander.
                </p>
                <div className="mt-8 pt-6 border-t border-white/[0.08]">
                  <button
                    onClick={() => setShowJoinTeamModal(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.05] px-6 py-3.5 font-mono text-xs font-bold uppercase tracking-wider text-white transition-all hover:bg-white/[0.1] hover:border-white/30"
                  >
                    <span>Enter via Squad Key</span>
                    <ChevronRight size={14} className="stroke-[2.5]" />
                  </button>
                </div>
              </div>
            </div>

            {/* Registered Squads Directory */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#0c101c] p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
                <div>
                  <h3 className="font-mono text-sm font-black uppercase tracking-wider text-white">
                    // ACTIVE TOURNAMENT SQUADS DIRECTORY
                  </h3>
                  <p className="font-mono text-xs text-white/40 mt-0.5">
                    Roster of combat units currently deployed in this competition.
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search
                    size={13}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40"
                  />
                  <input
                    type="text"
                    placeholder="Search squad or captain..."
                    value={squadSearchQuery}
                    onChange={(e) => setSquadSearchQuery(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#07090e] py-2 pl-8 pr-4 font-mono text-xs text-white placeholder-white/30 transition-colors focus:border-cyan-500/50 focus:outline-none"
                  />
                </div>
              </div>

              {filteredSquads.length === 0 ? (
                <div className="py-12 text-center">
                  <Users size={32} className="mx-auto mb-2 text-white/20" />
                  <p className="font-mono text-xs text-white/40">
                    No active squads registered yet. Form the first unit above!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredSquads.map((t: any) => {
                    const memberCount = t.memberCount ?? (t.members || []).length;
                    const isFull = memberCount >= maxTeamSize;

                    return (
                      <div
                        key={t.teamId || t.teamName}
                        className="rounded-xl border border-white/[0.08] bg-[#07090e] p-4.5 space-y-3 hover:border-cyan-500/30 transition-colors"
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 font-mono text-xs font-black">
                              <Users size={14} />
                            </div>
                            <h4 className="font-sans text-sm font-bold text-white truncate max-w-[150px]">
                              {t.teamName}
                            </h4>
                          </div>
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[9px] font-bold ${
                              isFull
                                ? "bg-amber-500/10 border border-amber-500/30 text-amber-300"
                                : "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                            }`}
                          >
                            {isFull ? "SEALED" : `${memberCount}/${maxTeamSize} RECRUITING`}
                          </span>
                        </div>

                        <div className="flex items-center justify-between font-mono text-xs border-t border-white/[0.05] pt-2 text-white/40">
                          <span>
                            Points: <strong className="text-cyan-400 font-bold">{t.score || 0}</strong>
                          </span>
                          <span>
                            Solves: <strong className="text-white/70 font-bold">{t.solves || 0}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ── Mode 3: Enlisted In A Squad (Hero Dossier + Roster Grid + Settings) ── */
          <div className="space-y-8">
            {/* ── Hero Squad Dossier Card ── */}
            <div className="relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-b from-cyan-950/20 via-[#0c101c] to-[#07090e] p-6 sm:p-8 shadow-2xl">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-cyan-400 via-cyan-300 to-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.7)]" />

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Left: Squad Identity */}
                <div className="lg:col-span-2 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400/50 bg-cyan-500/20 text-cyan-300 font-mono text-2xl font-black shadow-[0_0_20px_rgba(6,182,212,0.3)]">
                      <Users size={32} />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider ${
                            isOwner
                              ? "border-amber-400/60 bg-amber-500/20 text-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.3)]"
                              : "border-cyan-400/50 bg-cyan-500/20 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.3)]"
                          }`}
                        >
                          {isOwner ? "SQUAD COMMANDER" : "TACTICAL OPERATOR"}
                        </span>
                        <span className="font-mono text-[10px] text-white/40">
                          ID: {userTeam.id.substring(0, 8)}
                        </span>
                      </div>

                      <h2 className="font-mono text-2xl sm:text-3xl font-black text-white uppercase tracking-tight">
                        {teamDetails?.name || userTeam.name}
                      </h2>
                    </div>
                  </div>

                  {(teamDetails as any)?.motto && (
                    <p className="font-mono text-xs text-white/60 italic border-l-2 border-cyan-500/40 pl-3">
                      &ldquo;{(teamDetails as any).motto}&rdquo;
                    </p>
                  )}

                  {/* 1-Click Secret Recruitment Key Capsule */}
                  {teamInvitesEnabled && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#07090e] p-4 space-y-2.5 font-mono">
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-white/40">
                      <span className="font-bold flex items-center gap-1.5 text-cyan-400">
                        <Key size={12} /> Recruitment Invitation Key
                      </span>
                      {inviteUrl && (
                        <span className="text-emerald-400 font-bold flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          ACTIVE
                        </span>
                      )}
                    </div>

                    {inviteUrl ? (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <div className="flex-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-300 truncate select-all">
                          {inviteUrl}
                        </div>
                        <button
                          onClick={copyInvite}
                          className="flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-black text-black hover:bg-cyan-400 transition-all shadow-[0_0_12px_rgba(6,182,212,0.3)] shrink-0"
                        >
                          {copiedInvite ? (
                            <>
                              <Check size={13} className="stroke-[3]" />
                              <span>COPIED</span>
                            </>
                          ) : (
                            <>
                              <Copy size={13} />
                              <span>COPY LINK</span>
                            </>
                          )}
                        </button>
                        {isOwner && (
                          <button
                            onClick={generateInvite}
                            disabled={inviteBusy}
                            title="Regenerate recruitment key"
                            className="flex items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white/60 hover:text-white hover:bg-white/10 shrink-0"
                          >
                            {inviteBusy ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <RefreshCw size={13} />
                            )}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                        <span className="text-xs text-white/50">
                          No active recruitment key generated yet.
                        </span>
                        {isOwner ? (
                          <button
                            onClick={generateInvite}
                            disabled={inviteBusy}
                            className="flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 transition-all"
                          >
                            {inviteBusy ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <LinkIcon size={13} />
                            )}
                            <span>Generate Recruitment Key</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-white/40 italic">
                            Contact squad captain for recruitment link.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  )}
                </div>

                {/* Right: Capacity Gauge & Quick Actions */}
                <div className="rounded-xl border border-white/[0.08] bg-[#07090e] p-5 space-y-4">
                  <CapacityGauge current={members.length} max={maxTeamSize} />

                  <div className="border-t border-white/[0.06] pt-4 space-y-2">
                    {/* Leave squad button */}
                    <button
                      onClick={() => setShowLeaveModal(true)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 py-2 font-mono text-xs font-bold text-rose-300 hover:bg-rose-500/20 transition-all"
                    >
                      <LogOut size={13} />
                      <span>Discharge Self / Leave Squad</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Active Roster Grid ── */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-mono text-xs font-black uppercase tracking-wider text-white/60">
                  // SQUAD OPERATOR MANIFEST ({members.length} ASSIGNED)
                </h3>
                <span className="font-mono text-[10px] text-white/40">
                  {maxTeamSize - members.length} Slots Available
                </span>
              </div>

              {loadingDetails ? (
                <div className="flex items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0c101c] py-16">
                  <Loader2 size={24} className="animate-spin text-cyan-400" />
                </div>
              ) : members.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0c101c] p-8 text-center text-white/40 font-mono text-xs">
                  No active operators assigned to roster.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {members.map((m) => {
                    const isCaptain = ["owner", "leader", "captain"].includes(m.role);
                    const isMe = user && m.userId === (user.id || (user as any).userId);

                    return (
                      <div
                        key={m.userId}
                        className={`group relative overflow-hidden rounded-xl border p-4.5 transition-all duration-300 ${
                          isCaptain
                            ? "border-amber-500/30 bg-gradient-to-r from-amber-500/[0.08] to-[#0c101c]"
                            : isMe
                            ? "border-cyan-500/40 bg-gradient-to-r from-cyan-500/[0.08] to-[#0c101c]"
                            : "border-white/[0.08] bg-[#0c101c] hover:border-white/20"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            {/* Member Monogram */}
                            <div
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border font-mono text-sm font-black ${
                                isCaptain
                                  ? "border-amber-400/50 bg-amber-500/20 text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.3)]"
                                  : "border-cyan-400/40 bg-cyan-500/10 text-cyan-300"
                              }`}
                            >
                              {(m.username || "?").charAt(0).toUpperCase()}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-sans text-sm font-bold text-white truncate">
                                  {m.username}
                                </span>
                                {isMe && (
                                  <span className="rounded border border-cyan-400/50 bg-cyan-500/20 px-1.5 py-0.2 font-mono text-[9px] font-black text-cyan-300">
                                    YOU
                                  </span>
                                )}
                              </div>

                              <div className="mt-1 flex items-center gap-2">
                                <span
                                  className={`rounded-full border px-2 py-0.2 font-mono text-[9px] font-black uppercase tracking-wider ${
                                    isCaptain
                                      ? "border-amber-400/40 bg-amber-500/10 text-amber-300"
                                      : "border-cyan-400/30 bg-cyan-500/10 text-cyan-300"
                                  }`}
                                >
                                  {isCaptain ? "CAPTAIN" : "OPERATOR"}
                                </span>
                                {m.joinedAt && (
                                  <span className="font-mono text-[10px] text-white/30">
                                    Enlisted: {new Date(m.joinedAt).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Captain Controls on members */}
                          {teamManagementEnabled && isOwner && !isMe && (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() =>
                                  setPromoteTarget({
                                    userId: m.userId,
                                    username: m.username,
                                  })
                                }
                                title="Transfer Captain leadership to operator"
                                className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] font-bold text-amber-300 hover:bg-amber-500/20 transition-all"
                              >
                                <ArrowUpCircle size={12} />
                                <span className="hidden sm:inline">Promote</span>
                              </button>
                              <button
                                onClick={() =>
                                  setKickTarget({
                                    userId: m.userId,
                                    username: m.username,
                                  })
                                }
                                title="Discharge operator from squad"
                                className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[10px] font-bold text-rose-300 hover:bg-rose-500/20 transition-all"
                              >
                                <Trash2 size={12} />
                                <span className="hidden sm:inline">Discharge</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── Captain Directives & Settings (Owner Only) ── */}
            {teamManagementEnabled && isOwner && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0c101c] p-6 sm:p-7 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] space-y-5">
                <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-4">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
                    <Settings size={14} />
                  </div>
                  <div>
                    <h3 className="font-mono text-sm font-black uppercase tracking-wider text-white">
                      // SQUAD DIRECTIVES & ACCESS CONTROLS
                    </h3>
                    <p className="font-mono text-xs text-white/40">
                      Configure public identity and recruitment credentials for your squad.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleUpdateTeam} className="space-y-4 font-mono text-xs max-w-xl">
                  <div>
                    <label className="mb-1.5 block font-bold uppercase tracking-wider text-white/60">
                      Squad Codename
                    </label>
                    <input
                      className="w-full rounded-xl border border-white/[0.08] bg-[#07090e] px-4 py-2.5 text-white outline-none focus:border-cyan-500/50 focus:bg-[#090c16] transition-colors"
                      value={settingsForm.name}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, name: e.target.value }))
                      }
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-bold uppercase tracking-wider text-white/60">
                      Operational Motto
                    </label>
                    <input
                      placeholder="e.g. In Silent Pursuit of Target Vectors"
                      className="w-full rounded-xl border border-white/[0.08] bg-[#07090e] px-4 py-2.5 text-white outline-none focus:border-cyan-500/50 focus:bg-[#090c16] transition-colors"
                      value={settingsForm.motto}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, motto: e.target.value }))
                      }
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block font-bold uppercase tracking-wider text-white/60">
                      Update Security Passkey (Optional)
                    </label>
                    <input
                      type="password"
                      placeholder="Leave blank to keep current password"
                      className="w-full rounded-xl border border-white/[0.08] bg-[#07090e] px-4 py-2.5 text-white outline-none focus:border-cyan-500/50 focus:bg-[#090c16] transition-colors"
                      value={settingsForm.password}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, password: e.target.value }))
                      }
                    />
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="flex items-center gap-2 rounded-xl bg-cyan-500 px-6 py-2.5 font-mono text-xs font-black uppercase tracking-wider text-black hover:bg-cyan-400 transition-all shadow-[0_0_15px_rgba(6,182,212,0.3)] disabled:opacity-50"
                    >
                      {savingSettings ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : null}
                      <span>Commit Directives</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {/* ── Modals ── */}
        <CreateTeamModal
          open={showCreateTeamModal}
          competitionId={competitionId}
          onClose={() => setShowCreateTeamModal(false)}
          onCreated={async () => {
            setShowCreateTeamModal(false);
            await refreshUserTeam();
            await fetchTeamDetails();
          }}
        />

        <JoinTeamModal
          open={showJoinTeamModal}
          competitionId={competitionId}
          onClose={() => setShowJoinTeamModal(false)}
          onJoined={async () => {
            setShowJoinTeamModal(false);
            await refreshUserTeam();
            await fetchTeamDetails();
          }}
        />

        <ConfirmModal
          open={!!kickTarget}
          title={`Discharge @${kickTarget?.username}?`}
          message="Are you sure you want to remove this operator from your squad roster? They will forfeit access to team points and must be reinvited to rejoin."
          confirmLabel="Confirm Discharge"
          onConfirm={handleKick}
          onCancel={() => setKickTarget(null)}
        />

        <ConfirmModal
          open={!!promoteTarget}
          title={`Transfer Captaincy to @${promoteTarget?.username}?`}
          message="Are you sure you want to transfer squad leadership? You will forfeit captain permissions and become a standard squad operator."
          confirmLabel="Confirm Transfer"
          onConfirm={handlePromote}
          onCancel={() => setPromoteTarget(null)}
        />

        <ConfirmModal
          open={showLeaveModal}
          title="Discharge Self from Squad?"
          message="Are you sure you want to leave this squad? You will surrender your connection to the team scoreboard until you join another unit."
          confirmLabel="Leave Squad"
          onConfirm={handleLeaveTeam}
          onCancel={() => setShowLeaveModal(false)}
        />
      </main>

      <Footer />
    </CyberBackground>
  );
}
