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

type ModalTab = "login" | "register" | "verify";

function mapUser(raw: any) {
  return {
    id: String(raw.id),
    username: raw.username || "",
    email: raw.email || "",
    avatarUrl: raw.avatarUrl || raw.avatar,
    avatar: raw.avatar,
    level: raw.level ?? 1,
    xp: raw.xp ?? 0,
    role: raw.role || "user",
    competitionId: raw.competitionId || undefined,
  };
}

export function CompetitionAuthModal({
  open,
  competitionId,
  competitionTitle,
  onClose,
  onSuccess,
}: CompetitionAuthModalProps) {
  const [tab, setTab] = useState<ModalTab>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register form state
  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");

  // Verification state
  const [verifyEmail, setVerifyEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [attemptCooldown, setAttemptCooldown] = useState(0);

  const { setAuth } = useAuthStore();

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setLoading(false);
    setTab("login");
  }, [open]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (attemptCooldown <= 0) return;
    const timer = setTimeout(() => setAttemptCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [attemptCooldown]);

  const enrollInCompetition = async () => {
    try {
      await apiClient.post(`/api/competitions/${competitionId}/register`, {});
    } catch {
      // Already registered / registration closed: login still succeeds.
    }
  };

  const startOAuth = (provider: "google" | "github") => {
    const target =
      typeof window !== "undefined"
        ? window.location.pathname + window.location.search
        : `/competitions/${competitionId}`;
    window.location.href = `/api/auth/oauth/${provider}?returnTo=${encodeURIComponent(target)}`;
  };

  const finishParticipantLogin = async (rawUser: any, message: string) => {
    const user = mapUser(rawUser);
    await enrollInCompetition();
    setAuth(user);
    toast.success(message);
    onSuccess();
    onClose();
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
    setNotice(null);

    try {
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
            role: org.role,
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
        if (staffErr.response?.status !== 401 && staffErr.response?.status !== 404 && staffErr.response?.status !== 400) {
          throw staffErr;
        }
      }

      const partRes = await apiClient.post("/api/auth/login", {
        login: loginIdentifier.trim(),
        password: loginPassword,
      });

      if (partRes.data?.user) {
        await finishParticipantLogin(partRes.data.user, "Signed in as participant!");
        return;
      }

      throw new Error("Invalid username or password.");
    } catch (err: any) {
      const message = err.response?.data?.message || err.message || "Invalid credentials. Please verify your login details.";
      if (err.response?.data?.code === "EMAIL_NOT_VERIFIED") {
        setVerifyEmail(loginIdentifier.includes("@") ? loginIdentifier.trim().toLowerCase() : "");
        setOtp("");
        setNotice("Please verify your email address to finish signing in.");
        setError(message);
        setTab("verify");
      } else if (err.response?.status === 429) {
        const retryAfter = Number(err.response?.data?.retryAfter || 0);
        if (retryAfter > 0) setAttemptCooldown(retryAfter);
        setError(retryAfter > 0 ? `Too many attempts. Please try again in ${retryAfter} seconds.` : message);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  // 2. Handle Registration (sends OTP; sign-in happens after verification)
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!regUsername.trim() || !regEmail.trim() || !regPassword.trim()) {
      setError("All fields are required.");
      return;
    }
    if (regPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await apiClient.post("/api/auth/register", {
        username: regUsername.trim(),
        email: regEmail.trim().toLowerCase(),
        password: regPassword,
      });

      const email = data?.email || regEmail.trim().toLowerCase();
      setVerifyEmail(email);
      setOtp("");
      setAttemptCooldown(0);
      setResendCooldown(0);
      setError(null);
      setNotice(data?.message || "Registration successful. Please check your email for the verification code.");
      setTab("verify");

      if (data?.emailSent === false) {
        toast.error("Account created, but the verification email could not be sent. Request a new code.");
      } else {
        toast.success("Verification code sent to your email.");
      }
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Registration failed. Please check your inputs.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const email = verifyEmail.trim().toLowerCase();
    if (!email || !otp.trim()) {
      setError("Email and verification code are required.");
      return;
    }
    if (attemptCooldown > 0) {
      setError(`Too many attempts. Please try again in ${attemptCooldown} seconds.`);
      return;
    }

    setLoading(true);
    try {
      const { data } = await apiClient.post("/api/auth/verify-otp", {
        email,
        otp: otp.trim(),
      });
      if (!data?.user) {
        throw new Error("Verification completed, but sign-in failed. Please sign in manually.");
      }
      await finishParticipantLogin(data.user, "Email verified and registered into competition!");
    } catch (err: any) {
      const message = err.response?.data?.message || err.message || "Verification failed.";
      if (err.response?.status === 429) {
        const retryAfter = Number(err.response?.data?.retryAfter || 0);
        if (retryAfter > 0) setAttemptCooldown(retryAfter);
        setError(retryAfter > 0 ? `Too many attempts. Please try again in ${retryAfter} seconds.` : message);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setNotice(null);
    const email = verifyEmail.trim().toLowerCase();
    if (!email) {
      setError("Email address is required.");
      return;
    }
    if (resendCooldown > 0) return;

    setLoading(true);
    try {
      const { data } = await apiClient.post("/api/auth/otp/resend", { email });
      setNotice(data?.message || "A new verification code has been sent.");
      setResendCooldown(30);
      toast.success("Verification code sent.");
    } catch (err: any) {
      const message = err.response?.data?.message || err.message || "Could not resend verification code.";
      if (err.response?.status === 429) {
        const retryAfter = Number(err.response?.data?.retryAfter || 0);
        if (retryAfter > 0) setResendCooldown(retryAfter);
        setError(retryAfter > 0 ? `Too many attempts. Please try again in ${retryAfter} seconds.` : message);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const renderOAuthButtons = () => (
    <div className="pt-1">
      <div className="mb-3 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-widest text-slate-500">
        <span className="h-px flex-1 bg-white/10" />
        or continue with
        <span className="h-px flex-1 bg-white/10" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => startOAuth("google")}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[10px] font-semibold text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-cyan-500/10"
        >
          Google
        </button>
        <button
          type="button"
          onClick={() => startOAuth("github")}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[10px] font-semibold text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-cyan-500/10"
        >
          GitHub
        </button>
      </div>
    </div>
  );

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/85 backdrop-blur-md"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-md overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#0a0c14] p-6 shadow-2xl shadow-cyan-950/50"
        >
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

          {tab !== "verify" && (
            <div className="mb-5 flex rounded-xl border border-white/10 bg-white/[0.03] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setError(null);
                  setNotice(null);
                }}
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
                onClick={() => {
                  setTab("register");
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded-lg py-2 font-bold uppercase tracking-wider transition-all ${
                  tab === "register"
                    ? "bg-cyan-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Join / Register
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              <AlertCircle size={15} className="shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="mb-4 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-200">
              {notice}
            </div>
          )}

          {tab === "login" && (
            <>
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
                      className="w-full rounded-xl border border-white/10 bg-[#121624] py-2.5 pl-10 pr-10 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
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
              {renderOAuthButtons()}
            </>
          )}

          {tab === "register" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-[11px] text-slate-300">
                <Shield size={15} className="shrink-0 text-cyan-400" />
                <span>Create a Competition account to register for this event. We will email you a verification code.</span>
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
                        <span>Register & Send Code</span>
                        <CheckCircle2 size={14} />
                      </>
                    )}
                  </button>
                </div>
              </form>
              {renderOAuthButtons()}
            </div>
          )}

          {tab === "verify" && (
            <form onSubmit={handleVerify} className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setError(null);
                  setNotice(null);
                }}
                className="text-[11px] text-slate-400 transition-colors hover:text-cyan-400"
              >
                &larr; Back to login
              </button>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={verifyEmail}
                  onChange={(e) => setVerifyEmail(e.target.value)}
                  placeholder="operator@domain.com"
                  className="w-full rounded-xl border border-white/10 bg-[#121624] py-2.5 px-3 text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Verification Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit code"
                  className="w-full rounded-xl border border-white/10 bg-[#121624] py-2.5 px-3 text-center font-mono text-base tracking-[0.35em] text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                />
              </div>

              {attemptCooldown > 0 && (
                <p className="text-[11px] text-amber-300">
                  Verification temporarily blocked. Try again in {attemptCooldown} seconds.
                </p>
              )}

              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={loading || attemptCooldown > 0}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 py-3 text-xs font-bold uppercase tracking-wider text-slate-950 hover:bg-cyan-400 active:scale-[0.99] transition-all disabled:opacity-50 shadow-lg shadow-cyan-500/20"
                >
                  {loading ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>Verify & Enter</span>
                      <CheckCircle2 size={14} />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={loading || resendCooldown > 0}
                  onClick={() => void handleResend()}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2.5 text-[11px] font-semibold text-slate-300 transition-colors hover:border-cyan-500/40 hover:bg-cyan-500/10 disabled:opacity-50"
                >
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Resend verification code"}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
