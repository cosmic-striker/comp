"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import toast from "react-hot-toast";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Lightbulb,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Square,
  Terminal,
  ThumbsUp,
  Users,
  X,
  Bug,
} from "lucide-react";
import type { ChallengeInfo, ChallengeInstance } from "@/shared/components/competitions/types";
import apiClient from "@/shared/lib/apiClient";
import { safeHref, getDownloadUrl } from "@/shared/lib/safeUrl";
import { useCompetitionSocket } from "@/shared/modules/competitions/useCompetitionSocket";
import { ReportIssueModal } from "@/shared/components/competitions/ReportIssueModal";
import { useFeatures } from "@/shared/lib/useFeatures";

interface SolveEntry {
  userId: string;
  username: string;
  teamId?: string;
  teamName?: string;
  solvedAt: string;
  points: number;
}

export interface ChallengeModalProps {
  challenge: ChallengeInfo;
  isAuthenticated: boolean;
  isRegistered: boolean;
  isTeamBased: boolean;
  onClose: () => void;
  onSubmit: (challengeId: string, flag: string) => Promise<void>;
  feedback?: { kind: "success" | "error" | "info"; msg: string };
  submitting: boolean;
  competitionId?: string;
  onUpvote?: (e: React.MouseEvent, challengeId: string) => void;
}

const DIFFICULTY_TEXT: Record<string, string> = {
  Easy: "text-emerald-300",
  Medium: "text-amber-300",
  Hard: "text-orange-300",
  Insane: "text-red-300",
};

/** Format a millisecond duration as a compact "Hh Mm Ss" or "Mm Ss" label. */
function formatRemaining(ms: number): string {
  if (ms <= 0) return "Expired";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m ${s.toString().padStart(2, "0")}s`;
  if (m > 0) return `${m}m ${s.toString().padStart(2, "0")}s`;
  return `${s}s`;
}

type ModalTab = "briefing" | "solves";

function normalizeInstance(d: any): ChallengeInstance | null {
  if (!d || d.status === "stopped" || d.message === "No active instance") {
    return null;
  }
  return { ...d, url: d.url ?? d.connectionString ?? "" };
}

export function ChallengeModal({
  challenge,
  isAuthenticated,
  isRegistered,
  isTeamBased,
  onClose,
  onSubmit,
  feedback,
  submitting,
  competitionId,
  onUpvote,
}: ChallengeModalProps) {
  const features = useFeatures();
  const solvesEnabled = features.challenge_solves === true;
  const instancesEnabled = features.challenge_instances === true;
  const [flag, setFlag] = useState("");
  const isSolved = !!challenge.solved || feedback?.kind === "success";
  const [activeTab, setActiveTab] = useState<ModalTab>("briefing");
  const [showReportModal, setShowReportModal] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const flagRef = useRef<HTMLInputElement>(null);

  // Instance state
  const [instance, setInstance] = useState<ChallengeInstance | null>(null);
  const [instanceBusy, setInstanceBusy] = useState(false);
  const [instanceError, setInstanceError] = useState<string | null>(null);
  const [instanceLimitWarning, setInstanceLimitWarning] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied">("idle");
  const [now, setNow] = useState<number>(() => Date.now());

  // Solves state
  const [solves, setSolves] = useState<SolveEntry[]>([]);
  const [solvesLoading, setSolvesLoading] = useState(false);
  const [solveCount, setSolveCount] = useState<number>(challenge.solveCount || 0);

  useEffect(() => {
    setFlag("");
    setInstance(null);
    setInstanceError(null);
    setSolves([]);
    setSolveCount(challenge.solveCount || 0);
    setActiveTab("briefing");
  }, [challenge.id, challenge.solveCount]);

  // Focus: move into the panel on open, trap Tab inside it, restore focus on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    (flagRef.current ?? panelRef.current?.querySelector<HTMLElement>("button"))?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (showReportModal) return;
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, showReportModal]);

  // Fetch instance
  const fetchInstance = useCallback(async () => {
    if (!instancesEnabled) return;
    const hasDynamicInstance =
      challenge.hasInstance === true ||
      (challenge.hasInstance !== false &&
        (challenge.type?.toLowerCase() === "dynamic" ||
          (!!challenge.dockerImage && challenge.dockerImage.trim() !== "")));
    if (!hasDynamicInstance || !isAuthenticated) return;
    try {
      const { data } = await apiClient.get(`/api/challenges/${challenge.id}/instance`);
      setInstance(normalizeInstance(data));
      setInstanceError(null);
    } catch {
      setInstance(null);
    }
  }, [challenge.id, challenge.hasInstance, challenge.dockerImage, challenge.type, isAuthenticated, instancesEnabled]);

  useEffect(() => {
    void fetchInstance();
  }, [fetchInstance]);

  // 1-second tick while instance is running
  useEffect(() => {
    if (!instance || instance.status !== "running") return;
    const id = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [instance]);

  // Sweeper expiry check
  useEffect(() => {
    if (!instance || instance.status !== "running") return;
    const msLeft = Date.parse(instance.expiresAt) - now;
    if (msLeft > 60_000) return;
    const id = setInterval(() => {
      void fetchInstance();
    }, 10_000);
    return () => clearInterval(id);
  }, [instance, fetchInstance, now]);

  // Fetch solves when solves tab is opened
  useEffect(() => {
    if (!solvesEnabled || activeTab !== "solves" || !competitionId) return;

    setSolvesLoading(true);
    apiClient
      .get(`/api/competitions/${competitionId}/challenges/${challenge.id}/solves`)
      .then((res) => setSolves(res.data))
      .catch(() => setSolves([]))
      .finally(() => setSolvesLoading(false));
  }, [activeTab, competitionId, challenge.id, solvesEnabled]);

  // Live socket updates for solves and solve count
  useCompetitionSocket(competitionId || null, {
    onChallengeSolves: (e) => {
      if (e.challengeId === challenge.id) {
        setSolves(e.solves || []);
      }
    },
    onChallengeUpdate: (u) => {
      if (u.challengeId === challenge.id && typeof u.solveCount === "number") {
        setSolveCount(u.solveCount);
      }
    },
  });

  async function handleStartInstance() {
    if (instanceBusy) return;
    setInstanceBusy(true);
    setInstanceError(null);
    try {
      const { data } = await apiClient.post(`/api/challenges/${challenge.id}/instance/start`);
      setInstance(normalizeInstance(data));
      setTimeout(() => {
        void fetchInstance();
      }, 2000);
    } catch (err: any) {
      const msg = err?.message || err?.response?.data?.message || "Failed to start instance";
      if (
        msg.includes("already running") ||
        msg.includes("another challenge") ||
        msg.includes("limit")
      ) {
        setInstanceLimitWarning(msg);
      } else {
        setInstanceError(msg);
      }
    } finally {
      setInstanceBusy(false);
    }
  }

  async function handleStopInstance() {
    if (instanceBusy) return;
    setInstanceBusy(true);
    setInstanceError(null);
    try {
      await apiClient.post(`/api/challenges/${challenge.id}/instance/stop`);
      setInstance(null);
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: { message?: string } } };
      if (
        e?.response?.status === 404 ||
        e?.response?.data?.message?.includes("No active instance")
      ) {
        setInstance(null);
      } else {
        setInstanceError(e?.response?.data?.message || "Failed to stop instance");
      }
    } finally {
      setInstanceBusy(false);
    }
  }

  async function handleRenewInstance() {
    if (instanceBusy) return;
    setInstanceBusy(true);
    setInstanceError(null);
    try {
      const { data } = await apiClient.post(`/api/challenges/${challenge.id}/instance/renew`);
      setInstance(normalizeInstance(data));
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      setInstanceError(e?.response?.data?.message || "Failed to renew instance");
    } finally {
      setInstanceBusy(false);
    }
  }

  async function handleCopyUrl() {
    if (!instance?.url) return;
    try {
      await navigator.clipboard.writeText(instance.url);
      setCopyState("copied");
      setTimeout(() => setCopyState("idle"), 1500);
    } catch {
      // clipboard fallback
    }
  }

  const canSubmit = isAuthenticated && isRegistered && !isSolved;

  const instanceRemainingMs = instance ? Date.parse(instance.expiresAt) - now : 0;
  const instanceExpired = !!instance && (instance.status !== "running" || instanceRemainingMs <= 0);
  const remainingLabel = formatRemaining(instanceRemainingMs);

  async function handleSubmit() {
    if (!canSubmit) return;
    const trimmed = flag.trim();
    if (!trimmed) return;
    await onSubmit(challenge.id, trimmed);
  }

  const diffText = DIFFICULTY_TEXT[challenge.difficulty] || "text-slate-300";
  const hasInstanceUi =
    instancesEnabled &&
    (challenge.hasInstance ||
      challenge.type?.toLowerCase() === "dynamic" ||
      (!!challenge.dockerImage && challenge.dockerImage.trim() !== "")) &&
    isAuthenticated &&
    isRegistered;
  const briefingText =
    challenge.briefing ||
    challenge.description ||
    (challenge as any).details ||
    (challenge as any).content ||
    (challenge as any).instructions ||
    (challenge as any).body;

  const smallBtn =
    "flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-white/10 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40";
  const sectionTitle = "mb-2 text-xs font-medium text-slate-400";

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="challenge-title"
        className="absolute inset-y-0 right-0 flex w-full flex-col border-l border-white/10 bg-[#0b0d13] sm:max-w-xl lg:max-w-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 pb-4 pt-5 sm:px-6">
          <div className="min-w-0 space-y-2">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="text-slate-300">{challenge.category}</span>
              <span className={`font-medium ${diffText}`}>{challenge.difficulty}</span>
              <span className="font-semibold tabular-nums text-white">{challenge.points ?? 0} pts</span>
              {isSolved && (
                <span className="flex items-center gap-1 font-medium text-emerald-300">
                  <CheckCircle2 size={14} aria-hidden="true" /> Solved
                </span>
              )}
            </p>
            <h2 id="challenge-title" className="text-xl font-semibold text-white sm:text-2xl">{challenge.title}</h2>
            {challenge.author && <p className="text-sm text-slate-400">Author: {challenge.author}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close challenge"
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Challenge sections" className="flex gap-1 border-b border-white/[0.08] px-3 sm:px-4">
          {([
            ["briefing", "Details"],
            ...(solvesEnabled ? [["solves", `Solves (${solveCount})`] as const] : []),
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`relative h-11 cursor-pointer px-3 text-sm font-medium transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full ${
                activeTab === key ? "text-white after:bg-blue-500" : "text-slate-400 after:bg-transparent hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          {activeTab === "briefing" && (
            <>
              <section>
                <h3 className={sectionTitle}>Description</h3>
                {briefingText && briefingText.trim() ? (
                  <div className="max-w-[68ch] whitespace-pre-wrap text-[15px] leading-relaxed text-slate-200">{briefingText}</div>
                ) : (
                  <p className="text-sm text-slate-500">The authors did not add a description for this challenge.</p>
                )}
              </section>

              {challenge.attachments && challenge.attachments.length > 0 && (
                <section>
                  <h3 className={sectionTitle}>Files</h3>
                  <ul className="flex flex-wrap gap-2">
                    {challenge.attachments.map((a) => {
                      const downloadUrl = getDownloadUrl(a.url, a.name);
                      const isExternal = /^https?:\/\//i.test(downloadUrl) && !downloadUrl.includes("/api/uploads/");
                      return (
                        <li key={a.name}>
                          <a
                            href={downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            {...(!isExternal ? { download: a.name } : {})}
                            className="flex h-10 items-center gap-2 rounded-md border border-white/10 px-3 text-sm font-medium text-blue-300 transition-colors hover:border-blue-500/50 hover:text-blue-200"
                          >
                            {isExternal ? <ExternalLink size={14} aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
                            {a.name}
                            {a.size && <span className="text-xs font-normal text-slate-500">{a.size}</span>}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {hasInstanceUi && (
                <section>
                  <h3 className={sectionTitle}>Instance</h3>
                  {instance && instance.status === "running" && !instanceExpired ? (
                    <div className="space-y-3 rounded-md border border-white/10 bg-[#0d1017] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="flex items-center gap-2 font-medium text-emerald-300">
                          <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" /> Running
                          <span className="font-normal text-slate-500">· {instance.renewsLeft ?? 3} renewals left</span>
                        </span>
                        <span className="flex items-center gap-1.5 text-slate-300">
                          <Clock size={13} aria-hidden="true" /> <span className="tabular-nums">{remainingLabel}</span> left
                        </span>
                      </div>
                      <div className="flex items-center gap-2 rounded-md bg-black/30 p-1.5 pl-3">
                        <Terminal size={14} className="shrink-0 text-slate-500" aria-hidden="true" />
                        <span className="flex-1 select-all truncate text-sm text-white">{instance.url}</span>
                        <button type="button" onClick={handleCopyUrl} className={smallBtn}>
                          {copyState === "copied" ? <CheckCircle2 size={13} className="text-emerald-400" aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                          {copyState === "copied" ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(instance.url?.startsWith("http://") || instance.url?.startsWith("https://")) && (
                          <a href={safeHref(instance.url)} target="_blank" rel="noreferrer" className="flex h-9 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-500">
                            <ExternalLink size={13} aria-hidden="true" /> Open
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={handleRenewInstance}
                          disabled={instanceBusy || (instance.renewsLeft !== undefined && instance.renewsLeft <= 0)}
                          className={smallBtn}
                          title="Extend the instance by 10 minutes"
                        >
                          {instanceBusy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}
                          Add 10 min
                        </button>
                        <button type="button" onClick={handleStopInstance} disabled={instanceBusy} className={`${smallBtn} hover:!border-red-500/50 hover:!text-red-300`}>
                          <Square size={13} aria-hidden="true" /> Stop
                        </button>
                      </div>
                    </div>
                  ) : instance && instance.status === "starting" ? (
                    <div role="status" className="flex items-center justify-between gap-3 rounded-md border border-amber-500/30 bg-amber-500/[0.08] p-3.5 text-sm text-amber-200">
                      <span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin" aria-hidden="true" /> Starting your instance…</span>
                      <button type="button" onClick={handleStopInstance} disabled={instanceBusy} className={smallBtn}>Cancel</button>
                    </div>
                  ) : instance && (instance.status === "failed" || instanceExpired) ? (
                    <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-red-500/30 bg-red-500/[0.08] p-3.5 text-sm text-red-200">
                      <span className="flex items-center gap-2"><AlertTriangle size={14} aria-hidden="true" /> {instance?.errorMessage || (instanceExpired ? "The instance expired." : "The instance failed to start.")}</span>
                      <button type="button" onClick={handleStartInstance} disabled={instanceBusy} className={smallBtn}><Play size={13} aria-hidden="true" /> Restart</button>
                    </div>
                  ) : instanceError ? (
                    <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-red-500/30 bg-red-500/[0.08] p-3.5 text-sm text-red-200">
                      <span className="flex items-center gap-2"><AlertTriangle size={14} aria-hidden="true" /> {instanceError}</span>
                      <button type="button" onClick={handleStartInstance} disabled={instanceBusy} className={smallBtn}><Play size={13} aria-hidden="true" /> Try again</button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 rounded-md border border-white/10 bg-[#0d1017] p-3.5">
                      <div>
                        <p className="text-sm font-medium text-white">Private instance</p>
                        <p className="text-xs text-slate-400">Starts a temporary container just for you.</p>
                      </div>
                      <button type="button" onClick={handleStartInstance} disabled={instanceBusy} className="flex h-9 cursor-pointer items-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50">
                        {instanceBusy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                        Start instance
                      </button>
                    </div>
                  )}
                </section>
              )}

              {challenge.hints && challenge.hints.length > 0 && (
                <section>
                  <h3 className={sectionTitle}>Hints</h3>
                  <ul className="divide-y divide-white/[0.06] rounded-md border border-white/10 bg-[#0d1017]">
                    {challenge.hints.map((hint, idx) => (
                      <li key={hint.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                        <span className="flex items-center gap-2 text-slate-300"><Lightbulb size={14} className="text-slate-500" aria-hidden="true" /> Hint {idx + 1}</span>
                        <span className="text-amber-300">Costs {hint.cost} pts</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {solvesEnabled && activeTab === "solves" && (
            <div>
              {solvesLoading ? (
                <div role="status" className="flex h-40 items-center justify-center text-sm text-slate-400">
                  <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" /> Loading solves…
                </div>
              ) : solves.length === 0 ? (
                <div className="flex h-40 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-white/10 text-center">
                  <p className="text-sm font-medium text-white">No solves yet</p>
                  <p className="text-sm text-slate-400">Be the first to capture this flag.</p>
                </div>
              ) : (
                <div className="overflow-hidden rounded-md border border-white/10">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-white/10 bg-white/[0.03] text-xs text-slate-400">
                        <th scope="col" className="w-12 px-4 py-2.5 font-medium">#</th>
                        <th scope="col" className="px-4 py-2.5 font-medium">{isTeamBased ? "Team" : "Player"}</th>
                        <th scope="col" className="px-4 py-2.5 text-right font-medium">Solved at</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {solves.map((solve, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2.5 tabular-nums text-slate-500">{idx + 1}</td>
                          <td className="px-4 py-2.5 font-medium text-white">{isTeamBased ? solve.teamName || "Unnamed team" : solve.username}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-slate-400">
                            {new Date(solve.solvedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Flag submission: always in view while solving */}
        <div className="space-y-3 border-t border-white/[0.08] bg-[#090b10] px-5 py-4 sm:px-6">
          {isSolved ? (
            <p role="status" className="flex items-center gap-2 text-sm font-medium text-emerald-300">
              <CheckCircle2 size={16} aria-hidden="true" /> Solved. Your points are on the scoreboard.
            </p>
          ) : !isAuthenticated ? (
            <p className="text-sm text-amber-200">Sign in to submit flags.</p>
          ) : !isRegistered ? (
            <p className="text-sm text-slate-300">Register for this competition to submit flags and earn points.</p>
          ) : (
            <form
              onSubmit={(e) => { e.preventDefault(); void handleSubmit(); }}
              className="space-y-1.5"
            >
              <label htmlFor="flag-input" className="text-xs font-medium text-slate-400">Flag</label>
              <div className="flex gap-2">
                <input
                  ref={flagRef}
                  id="flag-input"
                  type="text"
                  value={flag}
                  onChange={(e) => setFlag(e.target.value)}
                  placeholder="EXOQ{...}"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={submitting}
                  aria-describedby={feedback ? "flag-feedback" : undefined}
                  aria-invalid={feedback?.kind === "error" || undefined}
                  className="h-11 min-w-0 flex-1 rounded-md border border-white/10 bg-[#11141b] px-3 text-sm text-white placeholder:text-slate-600 transition-colors focus:border-blue-500 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!flag.trim() || submitting}
                  className="flex h-11 cursor-pointer items-center gap-2 rounded-md bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {submitting ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Flag size={15} aria-hidden="true" />}
                  Submit
                </button>
              </div>
            </form>
          )}

          <div aria-live="polite" id="flag-feedback">
            {feedback && (
              <p
                className={`rounded-md px-3 py-2 text-sm ${
                  feedback.kind === "success"
                    ? "bg-emerald-500/10 text-emerald-300"
                    : feedback.kind === "error"
                    ? "bg-red-500/10 text-red-300"
                    : "bg-blue-500/10 text-blue-300"
                }`}
              >
                {feedback.msg}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!challenge.solved}
                onClick={(e) => onUpvote?.(e, challenge.id)}
                aria-pressed={!!challenge.hasUpvoted}
                title={challenge.solved ? "Recommend this challenge" : "Solve the challenge to recommend it"}
                className={`${smallBtn} ${challenge.hasUpvoted ? "!border-blue-500/50 !text-blue-300" : ""}`}
              >
                <ThumbsUp size={13} fill={challenge.hasUpvoted ? "currentColor" : "none"} aria-hidden="true" />
                {challenge.upvoteCount ?? 0}
              </button>
              <button type="button" onClick={() => setShowReportModal(true)} className={smallBtn}>
                <Bug size={13} aria-hidden="true" /> Report a problem
              </button>
            </div>
            <button type="button" onClick={onClose} className={smallBtn}>Close</button>
          </div>
        </div>
      </div>

      <ReportIssueModal
        open={showReportModal}
        competitionId={competitionId || ""}
        onClose={() => setShowReportModal(false)}
      />

      {instanceLimitWarning && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-modal="true" aria-labelledby="limit-title">
          <div className="w-full max-w-md space-y-4 rounded-lg border border-white/10 bg-[#0d1017] p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
              <div>
                <h3 id="limit-title" className="text-base font-semibold text-white">Instance limit reached</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">{instanceLimitWarning}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" autoFocus onClick={() => setInstanceLimitWarning(null)} className="h-10 cursor-pointer rounded-md bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-500">
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
