"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, CheckCircle2, Clock, Laptop, Loader2, Trash2 } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { Navbar } from "@/shared/components/layout/Navbar";

interface DeviceSession {
  id: string;
  deviceName: string;
  userAgent?: string;
  ipAddress?: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString();
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, clearAuth } = useAuthStore();
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiClient.get("/api/auth/sessions");
      setSessions(res.data?.sessions || []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || "Could not load device sessions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleRevoke = async (session: DeviceSession) => {
    setRevokingId(session.id);
    try {
      const res = await apiClient.delete(`/api/auth/sessions/${session.id}`);
      if (res.data?.currentSessionRevoked || session.current) {
        clearAuth();
        toast.success("Signed out of this device");
        router.replace("/login");
        return;
      }
      setSessions((items) => items.filter((item) => item.id !== session.id));
      toast.success("Device session revoked");
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Could not revoke this device session.";
      toast.error(message);
      if (err?.response?.status === 404) {
        void loadSessions();
      }
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#08090d] text-white">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link
          href="/competitions"
          className="mb-6 inline-flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-white"
        >
          <ArrowLeft size={15} />
          Back to competitions
        </Link>

        <section className="rounded-2xl border border-white/10 bg-[#0d1117] p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-400">
                Account Settings
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">Logged-in devices</h1>
              <p className="mt-2 text-sm text-slate-400">
                Signed in as <span className="font-mono text-slate-200">{user?.username}</span>
                {user?.email ? <span className="text-slate-500"> · {user.email}</span> : null}
              </p>
            </div>
            <Laptop size={24} className="shrink-0 text-cyan-400" />
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-14 text-slate-400">
              <Loader2 className="mr-2 animate-spin" size={18} />
              Loading sessions...
            </div>
          ) : error ? (
            <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => void loadSessions()}
                className="mt-3 rounded-lg border border-rose-400/30 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/10"
              >
                Try again
              </button>
            </div>
          ) : sessions.length === 0 ? (
            <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.02] p-6 text-sm text-slate-400">
              No active device sessions found.
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">
                        {session.deviceName || "Unknown device"}
                      </span>
                      {session.current && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                          <CheckCircle2 size={11} />
                          This device
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} />
                        Last used {formatDate(session.lastUsedAt)}
                      </span>
                      <span>Signed in {formatDate(session.createdAt)}</span>
                      {session.ipAddress ? <span>IP {session.ipAddress}</span> : null}
                    </div>
                    {session.userAgent ? (
                      <p className="mt-1 truncate text-[11px] text-slate-500" title={session.userAgent}>
                        {session.userAgent}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    disabled={revokingId === session.id}
                    onClick={() => void handleRevoke(session)}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    {revokingId === session.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                    {session.current ? "Sign out" : "Revoke"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
