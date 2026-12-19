"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Loader2, Shield } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import axios from "axios";

export interface CreatedTeam {
  id: string;
  name: string;
}

interface CreateTeamModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (team: CreatedTeam) => void;
  competitionId: string;
}

export function CreateTeamModal({ open, onClose, onCreated, competitionId }: CreateTeamModalProps) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
     
    setName("");
    setPassword("");
    setError(null);
    setSubmitting(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, submitting]);

  async function handleSubmit() {
    if (!name.trim() || !password.trim()) {
      setError("Team name and password are required");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.post(`/api/competitions/${competitionId}/teams`, {
        name: name.trim(),
        password: password.trim(),
      });
      const created = res.data;
      onCreated({
        id: created.id,
        name: created.name,
      });
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message ?? err.message
          : err instanceof Error ? err.message : "Failed to create team"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-110 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => !submitting && onClose()}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0d1117] shadow-2xl shadow-purple-500/10"
          >
            <div className="flex items-center justify-between border-b border-white/10 p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-500/30 bg-purple-500/10">
                  <Shield size={18} className="text-purple-400" />
                </div>
                <h3 className="text-lg font-bold text-white">Create a team</h3>
              </div>
              <button
                onClick={onClose}
                disabled={submitting}
                className="text-gray-500 hover:text-white transition-colors disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <p className="text-xs text-gray-400">
                Set up a team name and password. Share these with your team members so they can join.
              </p>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Team name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Cyber Sentinels"
                  disabled={submitting}
                  className="w-full rounded-lg border border-white/10 bg-[#0a0e14] px-4 py-2.5 text-sm text-white outline-none placeholder:text-gray-600 focus:border-purple-500/50 disabled:opacity-50"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Password <span className="text-red-400">*</span>
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Team password for members to join"
                  disabled={submitting}
                  className="w-full rounded-lg border border-white/10 bg-[#0a0e14] px-4 py-2.5 text-sm text-white outline-none placeholder:text-gray-600 focus:border-purple-500/50 disabled:opacity-50"
                />
              </div>

              {error && (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-white/10 p-6">
              <button
                onClick={onClose}
                disabled={submitting}
                className="flex-1 rounded-xl border border-white/10 py-2.5 text-sm font-medium text-gray-400 transition-all hover:border-white/20 hover:text-white disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={!name.trim() || !password.trim() || submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-purple-600 py-2.5 text-sm font-bold text-white transition-all hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting && <Loader2 size={14} className="animate-spin" />}
                Create team
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
