"use client";

import { useEffect, useState } from "react";
import { X, Users, User, Loader2, Shield, AlertCircle, Trophy, ChevronRight } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import type { CompetitionSummary } from "./types";
import { CreateTeamModal } from "@/shared/components/teams/CreateTeamModal";
import { JoinTeamModal } from "@/shared/components/teams/JoinTeamModal";

interface RegisterCompetitionModalProps {
  open: boolean;
  competition: CompetitionSummary;
  userId: string | undefined;
  userTeamId: string | undefined;
  onClose: () => void;
  onSuccess: () => void;
}

type Step = "loading" | "choose" | "confirm" | "submitting" | "success" | "error";

export function RegisterCompetitionModal({
  open,
  competition,
  //userId,
  userTeamId,
  onClose,
  onSuccess,
}: RegisterCompetitionModalProps) {
  const [step, setStep] = useState<Step>("loading");
  const [error, setError] = useState<string | null>(null);
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [showJoinTeam, setShowJoinTeam] = useState(false);
  const [myTeam, setMyTeam] = useState<{ id: string; name: string; memberCount: number } | null>(null);
  const [teamAlreadyRegistered, setTeamAlreadyRegistered] = useState(false);

  // Reset state on open
  useEffect(() => {
    if (!open) return;
    // Reset all state when modal is opened
     
    setStep("loading");
    setError(null);
    setMyTeam(null);
    setTeamAlreadyRegistered(false);

    if (competition.teamBased) {
      setStep("loading");
      // Check if user already has a team
      if (userTeamId) {
        apiClient
          .get(`/api/competitions/${competition.id}/teams/my`)
          .then((res) => {
            if (res.data) {
              const teamData = {
                id: res.data.id,
                name: res.data.name,
                memberCount: res.data.members?.length || 0,
              };
              setMyTeam(teamData);
              // Check if team is already registered for this competition
              const alreadyRegistered = competition.registeredTeams?.some(
                (t: { teamId: string }) => t.teamId === teamData.id
              );
              setTeamAlreadyRegistered(alreadyRegistered || false);
            }
            setStep("confirm");
          })
          .catch(() => {
            setStep("choose");
          });
      } else {
        setStep("choose");
      }
    } else {
      setStep("confirm");
    }
  }, [open, competition.id, competition.teamBased, userTeamId, competition.registeredTeams]);

  // Escape key
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !showCreateTeam && !showJoinTeam) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, showCreateTeam, showJoinTeam]);

  async function handleRegister() {
    setStep("submitting");
    setError(null);
    try {
      if (competition.teamBased) {
        if (!myTeam) {
          setError("Please create or join a team first");
          setStep("choose");
          return;
        }
        // If team already registered, skip API call and just succeed
        if (teamAlreadyRegistered) {
          setStep("success");
          setTimeout(() => {
            onSuccess();
            onClose();
          }, 1200);
          return;
        }
        await apiClient.post(
          `/api/competitions/${competition.id}/register-team`,
          { teamId: myTeam.id },
        );
      } else {
        await apiClient.post(`/api/competitions/${competition.id}/register`);
      }
      setStep("success");
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1200);
    } catch (err: unknown) {
      // If error is "Team already registered", treat as success
      const errorMessage = 
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
        (err as { message?: string })?.message ||
        "Failed to register";
      
      if (errorMessage.toLowerCase().includes("already registered")) {
        setTeamAlreadyRegistered(true);
        setStep("confirm");
        return;
      }
      
      setError(errorMessage);
      setStep("error");
    }
  }

  if (!open) return null;

  return (
    <>
        <div className="fixed inset-0 z-100 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity duration-150"
            onClick={onClose}
          />
          <div
            className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0d1117] shadow-2xl shadow-purple-500/10"
          >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/10 p-6">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-500/10">
                    {competition.teamBased ? (
                      <Users size={20} className="text-purple-400" />
                    ) : (
                      <User size={20} className="text-cyan-400" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">
                      {competition.teamBased ? "Join Team" : "Register"} — {competition.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-gray-400">
                      {competition.teamBased
                        ? "Create or join a team to compete together"
                        : "Individual competition"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="text-gray-500 hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-5">
                {step === "loading" && (
                  <div className="flex h-32 items-center justify-center">
                    <Loader2 size={22} className="animate-spin text-purple-500" />
                  </div>
                )}

                {step === "choose" && (
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm text-gray-300">
                        You need to be on a team to enter this competition.{" "}
                        <span className="text-gray-500">Create a team</span> as captain, or{" "}
                        <span className="text-gray-500">join an existing team</span> using the team name and password.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <button
                        onClick={() => setShowCreateTeam(true)}
                        className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-5 text-left transition-all hover:border-purple-500/50 hover:bg-purple-500/10"
                      >
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-purple-500/30 bg-purple-500/10">
                          <Users size={18} className="text-purple-400" />
                        </div>
                        <p className="mt-3 text-sm font-bold text-white">Create a team</p>
                        <p className="mt-1 text-[11px] text-gray-500">
                          Be the captain. Set a name & password for your team.
                        </p>
                      </button>

                      <button
                        onClick={() => setShowJoinTeam(true)}
                        className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-5 text-left transition-all hover:border-cyan-500/50 hover:bg-cyan-500/10"
                      >
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10">
                          <ChevronRight size={18} className="text-cyan-400" />
                        </div>
                        <p className="mt-3 text-sm font-bold text-white">Join a team</p>
                        <p className="mt-1 text-[11px] text-gray-500">
                          Enter team name & password from your captain.
                        </p>
                      </button>
                    </div>

                    {error && (
                      <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                        {error}
                      </p>
                    )}
                  </div>
                )}

                {step === "confirm" && (
                  <div className="space-y-4">
                    {!competition.teamBased ? (
                      <div className="space-y-3">
                        <p className="text-sm text-gray-300">
                          You&apos;re about to register for{" "}
                          <span className="font-bold text-white">
                            {competition.title}
                          </span>{" "}
                          as an individual competitor.
                        </p>
                        <div className="rounded-xl border border-white/10 bg-white/2 p-4">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                            What to expect
                          </p>
                          <ul className="mt-2 space-y-2 text-xs text-gray-300">
                            <li className="flex items-start gap-2">
                              <ChevronRight size={12} className="mt-0.5 text-cyan-400" />
                              <span>You&apos;ll appear on the scoreboard as yourself.</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <ChevronRight size={12} className="mt-0.5 text-cyan-400" />
                              <span>You can unregister any time before the event starts.</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <ChevronRight size={12} className="mt-0.5 text-cyan-400" />
                              <span>Solves are attributed to your account only.</span>
                            </li>
                          </ul>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {teamAlreadyRegistered ? (
                          <div className="space-y-3">
                            <p className="text-sm text-gray-300">
                              Your team{" "}
                              <span className="font-bold text-white">
                                {myTeam?.name}
                              </span>
                              {" is already registered for "}
                              <span className="font-bold text-white">
                                {competition.title}
                              </span>
                              .
                            </p>
                            {myTeam && (
                              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-gray-300">
                                <div className="flex items-center justify-between">
                                  <span className="text-emerald-400">✓ Already Registered</span>
                                  <span className="font-mono font-bold text-emerald-300">
                                    {myTeam.memberCount} Members
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <p className="text-sm text-gray-300">
                              You&apos;re on team{" "}
                              <span className="font-bold text-white">
                                {myTeam?.name}
                              </span>
                              . Register this team for {competition.title}.
                            </p>
                            {myTeam && (
                              <div className="rounded-xl border border-white/10 bg-white/2 p-3 text-xs text-gray-300">
                                <div className="flex items-center justify-between">
                                  <span className="text-gray-500">Members</span>
                                  <span className="font-mono font-bold text-white">
                                    {myTeam.memberCount}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-start gap-2 rounded-lg border border-purple-500/20 bg-purple-500/5 px-3 py-2">
                      <Shield size={14} className="mt-0.5 shrink-0 text-purple-400" />
                      <p className="text-[11px] text-purple-200/80">
                        Your registration is revocable until the competition begins. Once it starts, you can no longer unregister.
                      </p>
                    </div>
                  </div>
                )}

                {step === "submitting" && (
                  <div className="flex h-32 flex-col items-center justify-center gap-3">
                    <Loader2 size={24} className="animate-spin text-purple-500" />
                    <p className="text-sm text-gray-400">Registering...</p>
                  </div>
                )}

                {step === "success" && (
                  <div className="flex h-32 flex-col items-center justify-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10">
                      <Trophy size={22} className="text-emerald-400" />
                    </div>
                    <p className="text-sm font-medium text-emerald-300">
                      Registration confirmed!
                    </p>
                  </div>
                )}

                {step === "error" && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4">
                      <div className="flex items-start gap-3">
                        <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-400" />
                        <div>
                          <p className="text-sm font-medium text-red-300">
                            Registration failed
                          </p>
                          <p className="mt-1 text-xs text-red-300/80">{error}</p>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setError(null);
                        setStep(competition.teamBased && !myTeam ? "choose" : "confirm");
                      }}
                      className="w-full rounded-xl border border-white/10 py-2.5 text-sm text-gray-300 transition-all hover:border-white/20 hover:text-white"
                    >
                      Try again
                    </button>
                  </div>
                )}
              </div>

              {/* Footer */}
              {step === "confirm" && (
                <div className="flex items-center gap-3 border-t border-white/10 p-6">
                  <button
                    onClick={onClose}
                    className="flex-1 rounded-xl border border-white/10 py-2.5 text-sm font-medium text-gray-400 transition-all hover:border-white/20 hover:text-white"
                  >
                    Cancel
                  </button>
                  {teamAlreadyRegistered ? (
                    <button
                      onClick={() => {
                        onClose();
                        onSuccess();
                      }}
                      className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white transition-all hover:bg-emerald-500"
                    >
                      Go to Challenges
                    </button>
                  ) : (
                    <button
                      onClick={handleRegister}
                      className="flex-1 rounded-xl bg-purple-600 py-2.5 text-sm font-bold text-white transition-all hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed"
                     >
                      {competition.teamBased
                        ? `Register "${myTeam?.name}"`
                        : "Confirm & enter"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

      <CreateTeamModal
        open={showCreateTeam}
        onClose={() => setShowCreateTeam(false)}
        competitionId={competition.id}
        onCreated={(team) => {
          setShowCreateTeam(false);
          setMyTeam({ id: team.id, name: team.name, memberCount: 1 });
          setStep("confirm");
        }}
      />

      <JoinTeamModal
        open={showJoinTeam}
        onClose={() => setShowJoinTeam(false)}
        competitionId={competition.id}
        onJoined={(team) => {
          setShowJoinTeam(false);
          // Refresh to get full team info
          apiClient
            .get(`/api/competitions/${competition.id}/teams/my`)
            .then((res) => {
              if (res.data) {
                setMyTeam({
                  id: res.data.id,
                  name: res.data.name,
                  memberCount: res.data.members?.length || 0,
                });
              }
              setStep("confirm");
            })
            .catch(() => {
              setMyTeam({ id: team.id, name: team.name, memberCount: 1 });
              setStep("confirm");
            });
        }}
      />
    </>
  );
}
