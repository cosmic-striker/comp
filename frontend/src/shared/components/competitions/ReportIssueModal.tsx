"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertCircle, X, CheckCircle2, Shield, Loader2, Send } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import toast from "react-hot-toast";

interface ReportIssueModalProps {
  open: boolean;
  competitionId: string;
  competitionTitle?: string;
  onClose: () => void;
}

export function ReportIssueModal({
  open,
  competitionId,
  competitionTitle,
  onClose,
}: ReportIssueModalProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("challenge_glitch");
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error("Please provide an issue title and description.");
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post(`/api/competitions/${competitionId}/issues`, {
        title: title.trim(),
        category,
        severity,
        description: description.trim(),
      });

      setSubmitted(true);
      toast.success("Issue report dispatched to Tournament Wardens.");
      setTimeout(() => {
        setSubmitted(false);
        setTitle("");
        setDescription("");
        onClose();
      }, 1600);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to submit issue report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#131622] p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_12px_36px_rgba(0,0,0,0.6)] text-white font-sans overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400">
                <AlertCircle size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">Report Tournament Issue</h3>
                <p className="text-[11px] text-slate-400 font-mono">
                  {competitionTitle || "Competition Incident Telemetry"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {submitted ? (
            <div className="py-12 text-center space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 mx-auto animate-pulse">
                <CheckCircle2 size={24} />
              </div>
              <h4 className="text-base font-bold text-white">Report Dispatched</h4>
              <p className="text-xs text-slate-400">
                Tournament Wardens and Organizers have received your incident ticket.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                  Issue Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Container port 30045 unreachable in Web Challenge 3"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#07090e] px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:border-cyan-500/60 focus:outline-none transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#07090e] px-3 py-2 text-xs text-white focus:border-cyan-500/60 focus:outline-none"
                  >
                    <option value="challenge_glitch">Challenge Glitch</option>
                    <option value="hint_bug">Hint Error</option>
                    <option value="suspected_cheating">Suspected Anti-Cheat</option>
                    <option value="platform_error">Platform Connectivity</option>
                    <option value="other">Other Inquiry</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                    Severity
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#07090e] px-3 py-2 text-xs text-white focus:border-cyan-500/60 focus:outline-none"
                  >
                    <option value="low">Low (Cosmetic)</option>
                    <option value="medium">Medium (Impaired)</option>
                    <option value="high">High (Broken Target)</option>
                    <option value="critical">Critical (Arena Blocker)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                  Detailed Description *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Describe what occurred, steps to reproduce, or evidence for staff review..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#07090e] px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:border-cyan-500/60 focus:outline-none transition-colors resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 px-5 py-2 text-xs font-bold text-slate-950 transition-colors disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Dispatching...</span>
                    </>
                  ) : (
                    <>
                      <Send size={13} />
                      <span>Transmit Incident Report</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
