"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, Lock, User, Shield, ArrowRight, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle
} from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useAuthStore, storeAuthToken } from "@/shared/modules/auth/authStore";
import toast from "react-hot-toast";

interface CompetitionAuthModalProps {
  open: boolean;
  competitionId: string;
  competitionTitle: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function CompetitionAuthModal({
  open,
  competitionId,
  competitionTitle,
  onClose,
  onSuccess,
}: CompetitionAuthModalProps) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register form state
  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regFullName, setRegFullName] = useState("");
  const [regPassword, setRegPassword] = useState("");

  const { setAuth } = useAuthStore();

  useEffect(() => {
    if (!open) return;
    setError(null);
    setLoading(false);
  }, [open, tab]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const enrollInCompetition = async () => {
    try {
      await apiClient.post(`/api/competitions/${competitionId}/register`, {});
    } catch {
      // Already registered / registration closed: login still succeeds.
    }
  };

  // 1. Handle Login (Organizer / Warden / Moderator / Participant)
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginIdentifier.trim() || !loginPassword.trim()) {
      setError("Please enter your login and password.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Step A: Attempt Competition Staff / Organizer login first
      try {
        const orgRes = await apiClient.post("/api/competitions/organizer/login", {
          username: loginIdentifier.trim(),
          login: loginIdentifier.trim(),
          password: loginPassword,
          competitionId,
        });

        if (orgRes.data?.success && orgRes.data?.organizer) {
          const org = orgRes.data.organizer;
          const authToken = orgRes.data?.token;
          if (authToken) {
            storeAuthToken(authToken, { organizer: true });
          }

          setAuth({
            id: org.id,
            username: org.username,
            email: org.email || "",
            role: org.role, // 'organizer' | 'warden' | 'moderator'
            level: 1,
            xp: 0,
            competitionId: org.competitionId || competitionId,
          });

          const roleTitle = org.role === "organizer" ? "Organizer" : org.role === "warden" ? "Warden" : "Moderator";
          toast.success(`Access Authorized: Welcome ${roleTitle}! [Console] unlocked.`, {
            duration: 4000,
          });

          onSuccess();
          onClose();
          return;
        }
      } catch (staffErr: any) {
        // If 400 / 401 / 404, fallback to participant standalone login below
        if (staffErr.response?.status !== 401 && staffErr.response?.status !== 404 && staffErr.response?.status !== 400) {
          throw staffErr;
        }
      }

      // Step B: Attempt Participant standalone login
      const partRes = await apiClient.post("/api/participant/login", {
        login: loginIdentifier.trim(),
        password: loginPassword,
      });

      if (partRes.data?.token && partRes.data?.user) {
        const user = partRes.data.user;
        const authToken = partRes.data.token;
        storeAuthToken(authToken);

        // Register participant into this competition (idempotent from the UI's perspective).
        await enrollInCompetition();

        setAuth({
          id: user.id,
          username: user.username,
          email: user.email,
          role: "user",
          level: 1,
          xp: 0,
        });

        toast.success("Signed in as participant!");
        onSuccess();
        onClose();
        return;
      }

      throw new Error("Invalid username or password.");
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Invalid credentials. Please verify your login details.");
    } finally {
      setLoading(false);
    }
  };

  // 2. Handle Direct Registration
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regUsername.trim() || !regEmail.trim() || !regPassword.trim()) {
      setError("All fields are required.");
      return;
    }
    if (regPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await apiClient.post("/api/participant/register", {
        username: regUsername.trim(),
        email: regEmail.trim().toLowerCase(),
        password: regPassword,
        fullName: regFullName.trim() || regUsername.trim(),
        countryCode: "US",
      });

      // Auto-login newly registered participant
      const loginRes = await apiClient.post("/api/participant/login", {
        login: regUsername.trim(),
        password: regPassword,
      });

      if (loginRes.data?.token && loginRes.data?.user) {
        const authToken = loginRes.data.token;
        storeAuthToken(authToken);

        // Enroll into this competition
        await enrollInCompetition();

        setAuth({
          id: loginRes.data.user.id,
          username: loginRes.data.user.username,
          email: loginRes.data.user.email,
          role: "user",
          level: 1,
          xp: 0,
        });

        toast.success("Account created and registered into competition!");
        onSuccess();
        onClose();
        return;
      }

      throw new Error("Registration completed, but automatic sign-in failed. Please sign in manually.");
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Registration failed. Please check your inputs.");
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/85 backdrop-blur-md"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-md overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#0a0c14] p-6 shadow-2xl shadow-cyan-950/50"
        >
          {/* Header */}
          <div className="mb-5 flex items-start justify-between border-b border-white/10 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-cyan-400">
                  COMPETITION ACCESS GATE
                </span>
                <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[9px] text-cyan-300 border border-cyan-500/20">
                  ISOLATED
                </span>
              </div>
              <h2 className="mt-1 text-lg font-bold text-white tracking-tight">{competitionTitle}</h2>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Tab Selector */}
          <div className="mb-5 flex rounded-xl border border-white/10 bg-white/[0.03] p-1 text-xs">
            <button
              type="button"
              onClick={() => setTab("login")}
              className={`flex-1 rounded-lg py-2 font-bold uppercase tracking-wider transition-all ${
                tab === "login"
                  ? "bg-cyan-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Operator / Login
            </button>
            <button
              type="button"
              onClick={() => setTab("register")}
              className={`flex-1 rounded-lg py-2 font-bold uppercase tracking-wider transition-all ${
                tab === "register"
                  ? "bg-cyan-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Join / Register
            </button>
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle size={15} className="shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: LOGIN */}
          {tab === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Username or Email
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500">
                    <User size={15} />
                  </div>
                  <input
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="Username"
                    className="w-full rounded-xl border border-white/10 bg-[#121624] py-2.5 pl-10 pr-4 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Access Password
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-500">
                    <Lock size={15} />
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-white/10 bg-[#121624] py-2.5 pl-10 pr-10 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-500 hover:text-white"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-3 text-xs font-bold uppercase tracking-wider text-slate-950 hover:bg-cyan-400 active:scale-[0.99] transition-all disabled:opacity-50 shadow-lg shadow-cyan-500/20"
                >
                  {loading ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Authenticating...</span>
                    </>
                  ) : (
                    <>
                      <span>Authenticate & Enter</span>
                      <ArrowRight size={14} />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: REGISTER */}
          {tab === "register" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-[11px] text-slate-300">
                <Shield size={15} className="shrink-0 text-cyan-400" />
                <span>Create a Competition account to register for this event.</span>
              </div>

              <form onSubmit={handleRegister} className="space-y-3">
                <div>
                  <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Call-Sign / Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="e.g. cyber_operator"
                    className="w-full rounded-xl border border-white/10 bg-[#121624] py-2 px-3 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder="Operator name"
                    className="w-full rounded-xl border border-white/10 bg-[#121624] py-2 px-3 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="operator@domain.com"
                    className="w-full rounded-xl border border-white/10 bg-[#121624] py-2 px-3 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    Password (min 8 chars) *
                  </label>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Enter a strong password"
                    className="w-full rounded-xl border border-white/10 bg-[#121624] py-2 px-3 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-all disabled:opacity-50"
                  >
                    {loading ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Creating Account...</span>
                      </>
                    ) : (
                      <>
                        <span>Register & Enroll</span>
                        <CheckCircle2 size={14} />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
