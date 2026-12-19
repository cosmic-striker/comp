"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useHydrated } from "@/shared/hooks/useHydrated";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { toast } from "react-hot-toast";
import apiClient from "@/shared/lib/apiClient";
import { useFeatures } from "@/shared/lib/useFeatures";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { CompetitionNav } from "@/shared/components/competitions/public/CompetitionNav";
import { Loader2, Users, Settings, Link as LinkIcon, LogOut, Trash2, ArrowRight, Shield, Copy, UserX, Trophy, CheckCircle2, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { PremiumCard } from "@/shared/components/ui/PremiumCard";

export default function ArenaDashboardPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const { user } = useAuthStore();
  const features = useFeatures();
  const teamInvitesEnabled = features.team_invites === true;
  const teamManagementEnabled = features.team_management === true;
  const hydrated = useHydrated();
  const authLoading = !hydrated;

  const [loading, setLoading] = useState(true);
  const [comp, setComp] = useState<any>(null);
  const [team, setTeam] = useState<any>(null);

  // Leader state
  const [invites, setInvites] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);

  // Update form
  const [updateName, setUpdateName] = useState("");
  const [updateMotto, setUpdateMotto] = useState("");
  const [updatePassword, setUpdatePassword] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);

  const myMember = team?.members?.find((m: any) => m.userId === user?.id || m.userId === (user as any)?.userId);
  const isLeader = team?.ownerId === user?.id || ["owner", "leader", "captain"].includes(String(myMember?.role || ""));

  useEffect(() => {
    if (!authLoading && !user) {
      const isProd = process.env.NODE_ENV === "production";
      const practicesUrl = (
        process.env.NEXT_PUBLIC_PRACTICES_URL ||
        process.env.NEXT_PUBLIC_MAIN_URL ||
        (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
      ).replace(/\/$/, "");
      const returnTo = typeof window !== "undefined" ? window.location.href : `/competitions/${id}/arena/dashboard`;
      window.location.href = `${practicesUrl}/login?returnTo=${encodeURIComponent(returnTo)}`;
      return;
    }
    if (user) {
      fetchData();
    }
  }, [user, authLoading, id, router]);

  const fetchData = async () => {
    try {
      const [compRes, teamRes] = await Promise.all([
        apiClient.get(`/api/competitions/${id}`),
        apiClient.get(`/api/competitions/${id}/teams/my`).catch(() => ({ data: null }))
      ]);
      setComp(compRes.data);

      const isStaff =
        user?.role === "organizer" ||
        user?.role === "warden" ||
        user?.role === "moderator" ||
        user?.role === "admin" ||
        user?.role === "superadmin";

      if (isStaff) {
        router.replace(`/competitions/${id}`);
        return;
      }

      const isInd = compRes.data?.teamBased === false || compRes.data?.competitionType === "individual";
      if (isInd) {
        apiClient.post(`/api/competitions/${id}/register`).catch(() => null);
        setLoading(false);
        return;
      }

      if (!teamRes.data) {
        router.push(`/competitions/${id}/arena/entry`);
      } else {
        setTeam(teamRes.data);
        setUpdateName(teamRes.data.name || "");
        setUpdateMotto(teamRes.data.motto || "");
        setLoading(false);

        const leader = teamRes.data.ownerId === user?.id || ["owner", "leader", "captain"].includes(
          String(teamRes.data.members?.find((m: any) => m.userId === (user as any)?.userId || m.userId === user?.id)?.role || ""),
        );
        if (leader) {
          fetchLeaderData();
        }
      }
    } catch (err) {
      toast.error("Failed to fetch dashboard data");
      router.push(`/competitions/${id}`);
    }
  };

  const fetchLeaderData = async () => {
    try {
      const [invitesRes, auditRes] = await Promise.all([
        teamInvitesEnabled ? apiClient.get(`/api/competitions/${id}/teams/my/invites`) : Promise.resolve({ data: [] }),
        teamManagementEnabled ? apiClient.get(`/api/competitions/${id}/teams/my/audit`) : Promise.resolve({ data: [] }),
      ]);
      setInvites(invitesRes.data || []);
      setAudits(auditRes.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamManagementEnabled) return;
    try {
      await apiClient.put(`/api/competitions/${id}/teams/my`, {
        name: updateName,
        motto: updateMotto,
        password: updatePassword || undefined,
      });
      toast.success("Team settings updated");
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to update settings");
    }
  };

  const handleLeave = async () => {
    if (!confirm("Are you sure you want to leave this team?")) return;
    try {
      await apiClient.post(`/api/competitions/${id}/teams/my/leave`);
      toast.success("Left the team");
      router.push(`/competitions/${id}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to leave");
    }
  };

  const handleDelete = async () => {
    if (!teamManagementEnabled) return;
    if (!confirm("Are you absolutely sure you want to disband the team? This cannot be undone.")) return;
    try {
      await apiClient.delete(`/api/competitions/${id}/teams/my`);
      toast.success("Team deleted");
      router.push(`/competitions/${id}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to delete team");
    }
  };

  const handleGenerateInvite = async () => {
    if (!teamInvitesEnabled) return;
    try {
      const res = await apiClient.post(`/api/competitions/${id}/teams/my/invites`, { usageLimit: 0 });
      setInvites([res.data, ...invites]);
      toast.success("Invite link generated");
      fetchLeaderData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to generate invite");
    }
  };

  const activeInvite = invites.find((i: any) => i.status === "active") || invites[0];
  const activeInviteUrl = activeInvite ? `${window.location.origin}/competitions/${id}/arena/invite/${activeInvite.token}` : "";

  const copyInviteToClipboard = () => {
    if (!activeInviteUrl) return;
    navigator.clipboard.writeText(activeInviteUrl);
    setCopiedInvite(true);
    toast.success("Invite link copied to clipboard!");
    setTimeout(() => setCopiedInvite(false), 2500);
  };

  if (loading || authLoading) {
    return (
      <CyberBackground>
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="animate-spin text-cyan-400" size={32} />
        </div>
      </CyberBackground>
    );
  }

  const isIndividual = comp?.teamBased === false || comp?.competitionType === "individual";
  const myScoreboardEntry = comp?.scoreboard?.find(
    (s: any) => s.userId === user?.id || s.username?.toLowerCase() === user?.username?.toLowerCase()
  );
  const myRank = myScoreboardEntry?.rank || "—";
  const myScore = myScoreboardEntry?.score || 0;
  const mySolves = myScoreboardEntry?.solves || 0;

  return (
    <CyberBackground>
      <CompetitionNav
        competitionId={id}
        competitionTitle={comp?.title || "Competition"}
        teamBased={comp?.teamBased}
        type={comp?.competitionType || (comp?.teamBased ? "team" : "individual")}
        isRegistered={true}
      />

      <main className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-8 flex flex-col space-y-6">
        {isIndividual ? (
          <>
            {/* Operator Header Card */}
            <div className="rounded-2xl border border-white/[0.07] bg-[#0d0f17] p-6 sm:p-8 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)]">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="font-mono text-xs text-cyan-400 font-bold uppercase tracking-wider">[ OPERATOR PROFILE ]</span>
                    <span className="rounded bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-cyan-300 border border-cyan-500/20">
                      SOLO MODE
                    </span>
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">{user?.username || "Operator"}</h1>
                  <p className="mt-1 text-xs text-slate-400 font-mono">Enrolled as solo operative in {comp?.title}.</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/competitions/${id}/challenges`}
                    className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-2.5 px-6 rounded-xl transition-all shadow-[0_0_16px_rgba(6,182,212,0.25)] flex items-center gap-2 text-xs uppercase tracking-wider"
                  >
                    <span>Launch Challenges</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-white/[0.06] flex flex-wrap items-center gap-8 text-xs font-mono text-slate-400">
                <div>Current Rank: <span className="text-amber-400 font-bold text-sm">#{myRank}</span></div>
                <div>Total Score: <span className="text-cyan-400 font-bold text-sm">{myScore} PTS</span></div>
                <div>Solves Captured: <span className="text-emerald-400 font-bold text-sm">{mySolves}</span></div>
              </div>
            </div>

            {/* Performance & Shortcuts Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <PremiumCard className="p-6">
                <h3 className="font-mono text-xs uppercase tracking-wider text-cyan-400 font-bold mb-4 flex items-center gap-2">
                  <Trophy size={16} /> Performance Summary
                </h3>
                <div className="space-y-3 font-mono text-xs">
                  <div className="flex justify-between items-center py-2 border-b border-white/[0.04]">
                    <span className="text-slate-400">Operator Handle</span>
                    <span className="text-white font-bold">{user?.username}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-white/[0.04]">
                    <span className="text-slate-400">Arena Status</span>
                    <span className="text-emerald-400 font-bold uppercase">{comp?.status || "Active"}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-white/[0.04]">
                    <span className="text-slate-400">Scoring Engine</span>
                    <span className="text-indigo-400 font-bold">{comp?.scoringMode === "dynamic" ? "Dynamic Decay" : "Static Scoring"}</span>
                  </div>
                </div>
              </PremiumCard>

              <PremiumCard className="p-6 flex flex-col justify-between">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-wider text-cyan-400 font-bold mb-3 flex items-center gap-2">
                    <Shield size={16} /> Arena Ready
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed font-sans">
                    Target environments are primed. Solve challenges, capture flags, and maintain scoreboard momentum before the operation window closes.
                  </p>
                </div>
                <div className="mt-6 flex gap-3">
                  <Link
                    href={`/competitions/${id}/scoreboard`}
                    className="flex-1 text-center py-2.5 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    Leaderboard
                  </Link>
                  <Link
                    href={`/competitions/${id}/challenges`}
                    className="flex-1 text-center py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    Challenge Board
                  </Link>
                </div>
              </PremiumCard>
            </div>
          </>
        ) : (
          <>
            {/* Squad Header Banner */}
            <div className="rounded-2xl border border-white/[0.07] bg-[#0d0f17] p-6 sm:p-8 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)]">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="font-mono text-xs text-cyan-400 font-bold uppercase tracking-wider">[ SQUAD COMMAND ]</span>
                    <span className="rounded bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-indigo-300 border border-indigo-500/20">
                      {isLeader ? "CAPTAIN" : "OPERATOR"}
                    </span>
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">{team?.name}</h1>
                  <p className="mt-1 text-xs text-slate-400 font-mono">{team?.motto || "No squad motto configured."}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/competitions/${id}/challenges`}
                    className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-2.5 px-6 rounded-xl transition-all shadow-[0_0_16px_rgba(6,182,212,0.25)] flex items-center gap-2 text-xs uppercase tracking-wider"
                  >
                    <span>Launch Challenges</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-white/[0.06] flex flex-wrap items-center gap-6 text-xs font-mono text-slate-400">
                <div>Roster Size: <span className="text-white font-bold">{team?.members?.length || 0} Operators</span></div>
                <div>Squad Score: <span className="text-cyan-400 font-bold">{team?.score || 0} PTS</span></div>
              </div>
            </div>

            {/* Two-Column Grid: Roster & Solves Left, Settings & Invites Right */}
            <div className="grid lg:grid-cols-12 gap-6">
              
              {/* Left Section (7 cols): Roster & Solves */}
              <div className="lg:col-span-7 space-y-6">
                {/* Roster Card */}
                <div className="rounded-2xl border border-white/[0.07] bg-[#0d0f17] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)] overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-white/[0.07] bg-white/[0.015] flex items-center justify-between">
                    <h2 className="font-mono text-xs uppercase tracking-wider text-cyan-400 font-bold flex items-center gap-2">
                      <Users size={15} /> Squad Roster ({team?.members?.length || 0})
                    </h2>
                    {isLeader && (
                      <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                        Captain Authority
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-white/[0.04]">
                    {team?.members?.map((member: any) => (
                      <div key={member.userId} className="p-4 flex items-center justify-between hover:bg-white/[0.02] transition-colors">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center font-bold text-sm text-cyan-300 font-mono">
                            {member.username.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-white">{member.username}</span>
                              {["owner", "leader", "captain"].includes(String(member.role || "")) && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-2 py-0.5 text-[9px] font-bold uppercase text-amber-300 border border-amber-500/20 font-mono">
                                  <Shield size={10} /> Captain
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] font-mono text-slate-500">
                              Joined {new Date(member.joinedAt || Date.now()).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        {teamManagementEnabled && isLeader && member.userId !== ((user as any)?.userId || user?.id) && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm(`Remove ${member.username} from squad?`)) return;
                              try {
                                await apiClient.post(`/api/competitions/${id}/teams/my/kick/${member.userId}`);
                                toast.success("Member removed");
                                fetchData();
                              } catch {
                                toast.error("Failed to remove member");
                              }
                            }}
                            className="text-rose-400 hover:text-rose-300 p-2 hover:bg-rose-500/10 rounded-lg transition-colors"
                            title="Remove from squad"
                          >
                            <UserX size={15} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Team Solves Card */}
                <div className="rounded-2xl border border-white/[0.07] bg-[#0d0f17] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)] overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-white/[0.07] bg-white/[0.015] flex items-center justify-between">
                    <h2 className="font-mono text-xs uppercase tracking-wider text-cyan-400 font-bold flex items-center gap-2">
                      <Trophy size={15} /> Squad Solves Log
                    </h2>
                    <span className="text-[10px] font-mono text-slate-500 uppercase">{team?.solves?.length || 0} Recorded</span>
                  </div>
                  <div className="p-4 sm:p-5">
                    {!team?.solves || team.solves.length === 0 ? (
                      <div className="text-center py-8 text-slate-500 font-mono text-xs">
                        No targets captured yet by this squad.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {team.solves.map((s: any, idx: number) => (
                          <div key={idx} className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/[0.04] text-xs">
                            <div>
                              <div className="font-bold text-white">{s.challengeTitle}</div>
                              <div className="text-[10px] text-slate-400 font-mono">Solved by: {s.solvedBy}</div>
                            </div>
                            <div className="text-right">
                              <div className="font-mono font-bold text-cyan-400">+{s.points} PTS</div>
                              <div className="text-[10px] text-slate-500 font-mono">{new Date(s.solvedAt).toLocaleTimeString()}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Section (5 cols): Settings & Invite Link */}
              <div className="lg:col-span-5 space-y-6">
                
                {/* Squad Settings */}
                {teamManagementEnabled && (
                <div className="rounded-2xl border border-white/[0.07] bg-[#0d0f17] p-5 sm:p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)]">
                  <h2 className="font-mono text-xs uppercase tracking-wider text-cyan-400 font-bold mb-4 flex items-center gap-2">
                    <Settings size={15} /> Squad Configuration
                  </h2>

                  <form onSubmit={handleUpdateSettings} className="space-y-4">
                    <div>
                      <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider block mb-1.5">
                        Squad Name
                      </label>
                      <input
                        type="text"
                        disabled={!isLeader}
                        value={updateName}
                        onChange={(e) => setUpdateName(e.target.value)}
                        className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider block mb-1.5">
                        Squad Motto
                      </label>
                      <input
                        type="text"
                        disabled={!isLeader}
                        value={updateMotto}
                        onChange={(e) => setUpdateMotto(e.target.value)}
                        className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all disabled:opacity-60"
                        placeholder="Offensive security operatives..."
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider block mb-1.5">
                        Squad Password
                      </label>
                      <input
                        type="password"
                        disabled={!isLeader}
                        value={updatePassword}
                        onChange={(e) => setUpdatePassword(e.target.value)}
                        className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all disabled:opacity-60 font-mono"
                        placeholder="••••••••"
                      />
                      <p className="mt-1 text-[10px] text-slate-500 font-mono">
                        Only needed if members join using direct credentials.
                      </p>
                    </div>

                    {isLeader && (
                      <button
                        type="submit"
                        className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-2.5 px-4 rounded-xl text-xs uppercase tracking-wider transition-colors shadow-[0_0_16px_rgba(6,182,212,0.25)]"
                      >
                        Save Configuration
                      </button>
                    )}
                  </form>
                </div>
                )}

                {/* Squad Invite Link */}
                {teamInvitesEnabled && (
                <div className="rounded-2xl border border-white/[0.07] bg-[#0d0f17] p-5 sm:p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)]">
                  <h2 className="font-mono text-xs uppercase tracking-wider text-cyan-400 font-bold mb-2 flex items-center gap-2">
                    <LinkIcon size={15} /> Recruitment Link
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed mb-4">
                    Share a direct recruitment link to enroll teammates into your squad without exposing password credentials.
                  </p>

                  {activeInviteUrl ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <input
                          readOnly
                          value={activeInviteUrl}
                          className="flex-1 bg-[#07080b] border border-white/[0.08] rounded-xl px-3 py-2 text-xs font-mono text-cyan-300 outline-none truncate"
                        />
                        <button
                          type="button"
                          onClick={copyInviteToClipboard}
                          className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 active:scale-[0.98] transition-all shrink-0 flex items-center gap-1.5"
                        >
                          {copiedInvite ? <CheckCircle2 size={14} className="text-emerald-400" /> : <Copy size={14} />}
                          {copiedInvite ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    isLeader && (
                      <button
                        type="button"
                        onClick={handleGenerateInvite}
                        className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition-colors"
                      >
                        Generate Recruitment Link
                      </button>
                    )
                  )}
                </div>
                )}

                {/* Squad Danger Actions */}
                <div className="p-4 rounded-2xl border border-rose-500/20 bg-rose-500/5 space-y-2">
                  <button
                    type="button"
                    onClick={handleLeave}
                    className="w-full flex items-center justify-center gap-2 py-2 text-xs font-bold uppercase tracking-wider text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors"
                  >
                    <LogOut size={14} /> Leave Squad
                  </button>
                  {teamManagementEnabled && isLeader && (
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="w-full flex items-center justify-center gap-2 py-2 text-xs font-bold uppercase tracking-wider text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors"
                    >
                      <Trash2 size={14} /> Disband Squad
                    </button>
                  )}
                </div>

              </div>
            </div>
          </>
        )}
      </main>
    </CyberBackground>
  );
}
