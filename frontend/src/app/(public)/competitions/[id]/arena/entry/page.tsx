"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useHydrated } from "@/shared/hooks/useHydrated";
import { useAuthStore, getStoredToken } from "@/shared/modules/auth/authStore";
import { toast } from "react-hot-toast";
import apiClient from "@/shared/lib/apiClient";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { Loader2, Users, Shield, Plus, Key, ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";

export default function ArenaEntryPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const { user } = useAuthStore();
  const hydrated = useHydrated();
  const authLoading = !hydrated;

  const [loading, setLoading] = useState(true);
  const [comp, setComp] = useState<any>(null);

  const [mode, setMode] = useState<"join" | "create">("join");

  // Forms
  const [joinName, setJoinName] = useState("");
  const [joinPassword, setJoinPassword] = useState("");

  const [createName, setCreateName] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createMotto, setCreateMotto] = useState("");

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      const isProd = process.env.NODE_ENV === "production";
      const practicesUrl = (
        process.env.NEXT_PUBLIC_PRACTICES_URL ||
        process.env.NEXT_PUBLIC_MAIN_URL ||
        (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
      ).replace(/\/$/, "");
      const returnTo = typeof window !== "undefined" ? window.location.href : `/competitions/${id}/arena/entry`;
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
        apiClient.get(`/api/competitions/${id}/teams/my`).catch(() => ({ data: null })),
      ]);
      setComp(compRes.data);

      if (compRes.data?.teamBased === false || compRes.data?.competitionType === "individual") {
        router.replace(`/competitions/${id}/arena/dashboard`);
        return;
      }

      if (teamRes.data) {
        // User is already in a team for this competition
        router.push(`/competitions/${id}/arena/dashboard`);
      } else {
        setLoading(false);
      }
    } catch {
      toast.error("Failed to fetch arena data");
      router.push(`/competitions/${id}`);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinName || !joinPassword) return toast.error("Squad name and password required");
    setSubmitting(true);
    try {
      await apiClient.post(`/api/competitions/${id}/teams/join`, {
        name: joinName,
        password: joinPassword,
      });
      toast.success("Successfully enrolled into squad");
      router.push(`/competitions/${id}/arena/dashboard`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to join squad");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName || !createPassword) return toast.error("Squad name and password required");
    if (createPassword.length < 8) return toast.error("Password must be at least 8 characters");
    setSubmitting(true);
    try {
      await apiClient.post(`/api/competitions/${id}/teams`, {
        name: createName,
        password: createPassword,
        motto: createMotto,
      });
      toast.success("Squad initialized and authorized");
      router.push(`/competitions/${id}/arena/dashboard`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to create squad");
    } finally {
      setSubmitting(false);
    }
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

  const isStaff =
    user?.role === "organizer" ||
    user?.role === "warden" ||
    user?.role === "moderator" ||
    user?.role === "admin" ||
    user?.role === "superadmin";

  if (isStaff) {
    return (
      <CyberBackground>
        <main className="min-h-screen flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
          <div className="max-w-md w-full mx-auto space-y-6">
            <Link
              href={`/competitions/${id}`}
              className="text-slate-400 hover:text-white transition-colors flex items-center gap-1.5 w-fit text-xs font-mono uppercase tracking-wider"
            >
              <ArrowLeft size={14} /> Back to Briefing
            </Link>

            {(() => {
              const isOrganizer = Boolean(
                user?.role?.toLowerCase() === "organizer" ||
                user?.role?.toLowerCase() === "admin" ||
                user?.role?.toLowerCase() === "superadmin"
              );
              const consolePath = isOrganizer ? "organizer" : "warden";
              const consoleLabel = isOrganizer ? "Launch Organizer Console" : "Launch Warden Console";
              const currentToken = getStoredToken();
              const configUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";
              const consoleUrl = `${configUrl}/${consolePath}/${id}${currentToken ? `?token=${encodeURIComponent(currentToken)}` : ""}`;

              return (
                <div className="rounded-2xl border border-amber-500/30 bg-[#0d0f17] p-8 shadow-[0_0_30px_rgba(245,158,11,0.15)] space-y-4">
                  <div className="flex items-center gap-2">
                    <Shield size={20} className="text-amber-400" />
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
                      Staff Clearance Detected
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-white">
                    Tournament {isOrganizer ? "Organizer" : "Staff"} Authority
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed font-mono">
                    You are authenticated as {isOrganizer ? "ORGANIZER" : (user?.role?.toUpperCase() || "STAFF")} ({user?.username}). Organizers and Wardens do not register as competitor squads. Manage tournament operations in the {isOrganizer ? "Organizer" : "Warden"} Console or inspect targets in the Arena.
                  </p>
                  <div className="space-y-2 pt-2">
                    <a
                      href={consoleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-between bg-amber-500 px-5 py-3 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-950 hover:bg-amber-400 transition-all font-mono shadow-[0_0_16px_rgba(245,158,11,0.25)]"
                    >
                      <span>{consoleLabel}</span>
                      <ArrowRight size={15} />
                    </a>
                    <Link
                      href={`/competitions/${id}/challenges`}
                      className="flex w-full items-center justify-between border border-white/10 bg-white/5 px-5 py-3 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-white/10 transition-all font-mono"
                    >
                      <span>Preview Arena Targets</span>
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                </div>
              );
            })()}
          </div>
        </main>
      </CyberBackground>
    );
  }

  return (
    <CyberBackground>
      <main className="min-h-screen flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full mx-auto">
          {/* Back Link */}
          <Link
            href={`/competitions/${id}`}
            className="text-slate-400 hover:text-white transition-colors flex items-center gap-1.5 w-fit mb-6 text-xs font-mono uppercase tracking-wider"
          >
            <ArrowLeft size={14} /> Back to Briefing
          </Link>

          {/* Header */}
          <div className="mb-8">
            <span className="px-2.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 font-mono text-[10px] font-bold uppercase tracking-wider">
              Squad Gatekeeper
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-2">
              Deploy to {comp?.title}
            </h1>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              This tournament requires squad authorization. Join an existing team with credentials or initialize a new squad.
            </p>
          </div>

          {/* Tab Switcher */}
          <div className="flex p-1 bg-[#0d0f17] rounded-xl border border-white/[0.07] mb-6">
            <button
              type="button"
              onClick={() => setMode("join")}
              className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${
                mode === "join"
                  ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Join Squad
            </button>
            <button
              type="button"
              onClick={() => setMode("create")}
              className={`flex-1 py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${
                mode === "create"
                  ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Form Squad
            </button>
          </div>

          {/* Card Form */}
          <div className="rounded-2xl border border-white/[0.07] bg-[#0d0f17] p-6 sm:p-8 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_4px_20px_rgba(0,0,0,0.4)]">
            {mode === "create" ? (
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="flex items-center gap-3 pb-4 border-b border-white/[0.06]">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                    <Plus size={20} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white uppercase tracking-wider font-mono">Initialize New Squad</h2>
                    <p className="text-[11px] text-slate-400">Become squad captain and recruit teammates</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider">Squad Designation</label>
                  <input
                    type="text"
                    required
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all placeholder:text-slate-600"
                    placeholder="e.g. CyberKnights"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider">Access Protocol (Password)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all font-mono placeholder:text-slate-600"
                    placeholder="Minimum 8 characters"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider">Squad Motto (Optional)</label>
                  <input
                    type="text"
                    value={createMotto}
                    onChange={(e) => setCreateMotto(e.target.value)}
                    className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all placeholder:text-slate-600"
                    placeholder="e.g. In code we trust"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full mt-4 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 px-6 rounded-xl transition-all shadow-[0_0_16px_rgba(6,182,212,0.25)] flex items-center justify-center gap-2 disabled:opacity-50 uppercase text-xs tracking-wider cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <>
                      <Shield size={16} /> Deploy Squad
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleJoin} className="space-y-4">
                <div className="flex items-center gap-3 pb-4 border-b border-white/[0.06]">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                    <Key size={20} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white uppercase tracking-wider font-mono">Join Existing Squad</h2>
                    <p className="text-[11px] text-slate-400">Enter squad credentials provided by your captain</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider">Squad Designation</label>
                  <input
                    type="text"
                    required
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all placeholder:text-slate-600"
                    placeholder="Exact squad name"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-400 uppercase font-mono tracking-wider">Squad Password</label>
                  <input
                    type="password"
                    required
                    value={joinPassword}
                    onChange={(e) => setJoinPassword(e.target.value)}
                    className="w-full bg-[#07080b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/50 transition-all font-mono placeholder:text-slate-600"
                    placeholder="••••••••"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full mt-4 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 px-6 rounded-xl transition-all shadow-[0_0_16px_rgba(6,182,212,0.25)] flex items-center justify-center gap-2 disabled:opacity-50 uppercase text-xs tracking-wider cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <>
                      <Users size={16} /> Enter with Squad
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </CyberBackground>
  );
}
