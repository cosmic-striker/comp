"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { useAuthStore, storeAuthToken } from "@/shared/modules/auth/authStore";
import { Input } from "@/shared/components/ui/Input";
import { GridBackground } from "@/shared/components/effects/GridBackground";
import { EyeToggleButton } from "@/shared/modules/auth/components/EyeToggleButton";
import apiClient from "@/shared/lib/apiClient";

function safeReturnTo(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  if (value === "/login" || value.startsWith("/login?") || value.startsWith("/login/")) return null;
  return value;
}

function oauthErrorMessage(reason: string | null, provider: string | null): string {
  const name = provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : "OAuth";
  switch (reason) {
    case "denied":
      return `${name} sign-in was cancelled.`;
    case "not_configured":
      return `${name} sign-in is not configured.`;
    case "email_unverified":
      return "Your provider account needs a verified email address.";
    case "account_suspended":
      return "This account has been suspended.";
    case "conflict":
      return "An account with this email already exists and could not be linked.";
    case "state":
    case "missing_code":
      return "Sign-in session expired. Please try again.";
    case "provider":
      return `Could not complete sign-in with ${name}.`;
    default:
      return "Could not complete sign-in. Please try again.";
  }
}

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

type Mode = "login" | "register" | "verify";
type UsernameStatus = "idle" | "checking" | "available" | "taken" | "invalid";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get("returnTo"));
  const oauthParam = searchParams.get("oauth");
  const oauthReason = searchParams.get("reason");
  const oauthProviderParam = searchParams.get("provider");

  const [mode, setMode] = useState<Mode>("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");

  const [verifyEmail, setVerifyEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [attemptCooldown, setAttemptCooldown] = useState(0);

  const [oauthOnboarding, setOauthOnboarding] = useState(false);
  const [oauthPending, setOauthPending] = useState<{
    provider: string;
    email: string;
    avatarUrl?: string;
  } | null>(null);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [username, setUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>("idle");
  const [usernameMessage, setUsernameMessage] = useState("");

  const { setAuth, isAuthenticated } = useAuthStore();

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(returnTo || "/competitions");
    }
  }, [isAuthenticated, returnTo, router]);

  useEffect(() => {
    if (oauthParam === "error") {
      setOauthOnboarding(false);
      setError(oauthErrorMessage(oauthReason, oauthProviderParam));
      return;
    }
    if (oauthParam !== "onboarding") return;

    setMode("login");
    setError("");
    setNotice("");
    setOauthOnboarding(true);
    setOauthLoading(true);
    setOauthPending(null);
    apiClient
      .get("/api/auth/oauth/pending")
      .then((res) => {
        setOauthPending({
          provider: res.data?.provider || "oauth",
          email: res.data?.email || "",
          avatarUrl: res.data?.avatarUrl || undefined,
        });
      })
      .catch((err: any) => {
        setError(err?.response?.data?.message || err?.message || "OAuth session expired. Please sign in again.");
      })
      .finally(() => setOauthLoading(false));
  }, [oauthParam, oauthReason, oauthProviderParam]);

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

  useEffect(() => {
    if (!oauthOnboarding) {
      setUsernameStatus("idle");
      setUsernameMessage("");
      return;
    }
    const value = username.trim();
    if (!value) {
      setUsernameStatus("idle");
      setUsernameMessage("");
      return;
    }
    if (value.length < 3 || value.length > 30 || !/^[a-zA-Z0-9_]+$/.test(value)) {
      setUsernameStatus("invalid");
      setUsernameMessage("Username must be 3-30 characters using letters, numbers, or underscores");
      return;
    }

    let cancelled = false;
    setUsernameStatus("checking");
    setUsernameMessage("Checking availability...");
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get("/api/auth/username-available", {
          params: { username: value },
        });
        if (cancelled) return;
        if (res.data?.available) {
          setUsernameStatus("available");
          setUsernameMessage("Username is available");
        } else {
          setUsernameStatus("taken");
          setUsernameMessage(res.data?.message || "Username is already taken");
        }
      } catch {
        if (cancelled) return;
        setUsernameStatus("idle");
        setUsernameMessage("");
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, oauthOnboarding]);

  const startOAuth = (provider: "google" | "github") => {
    const target = returnTo || "/competitions";
    window.location.href = `/api/auth/oauth/${provider}?returnTo=${encodeURIComponent(target)}`;
  };

  const resetToLogin = () => {
    setMode("login");
    setError("");
    setNotice("");
    setOtp("");
    setOauthOnboarding(false);
    setOauthPending(null);
    if (oauthParam) {
      router.replace(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : "/login");
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!identifier.trim() || !password) {
      setError("Username/email and password are required.");
      return;
    }

    setLoading(true);
    try {
      try {
        const staffRes = await apiClient.post("/api/competitions/organizer/login", {
          username: identifier.trim(),
          login: identifier.trim(),
          password,
        });
        if (staffRes.data?.success && staffRes.data?.organizer) {
          const org = staffRes.data.organizer;
          if (staffRes.data.token) {
            storeAuthToken(staffRes.data.token, { organizer: true });
          }
          setAuth({
            id: org.id,
            username: org.username,
            email: org.email || "",
            role: org.role || "organizer",
            level: 1,
            xp: 0,
            competitionId: org.competitionId || undefined,
          });
          toast.success(`Welcome ${org.username}!`);
          router.replace(returnTo || "/competitions");
          return;
        }
      } catch (staffErr: any) {
        const status = staffErr?.response?.status;
        if (status !== 400 && status !== 401 && status !== 404) {
          throw staffErr;
        }
      }

      const { data } = await apiClient.post("/api/auth/login", {
        login: identifier.trim(),
        password,
      });
      if (!data?.user) {
        throw new Error("Invalid username or password.");
      }
      setAuth(mapUser(data.user));
      toast.success(`Welcome back, ${data.user.username}!`);
      router.replace(returnTo || "/competitions");
    } catch (err: any) {
      const status = err?.response?.status;
      const message = err?.response?.data?.message || err?.message || "Invalid username or password.";
      if (err?.response?.data?.code === "EMAIL_NOT_VERIFIED") {
        setVerifyEmail(identifier.includes("@") ? identifier.trim().toLowerCase() : "");
        setOtp("");
        setNotice("Please verify your email address to finish signing in.");
        setError(message);
        setMode("verify");
      } else if (status === 429) {
        const retryAfter = Number(err?.response?.data?.retryAfter || err?.response?.headers?.["retry-after"] || 0);
        if (retryAfter > 0) setAttemptCooldown(retryAfter);
        setError(retryAfter > 0 ? `Too many attempts. Please try again in ${retryAfter} seconds.` : message);
      } else {
        setError(message);
        toast.error(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!regUsername.trim() || !regEmail.trim() || !regPassword) {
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
      setVerifyEmail(data?.email || regEmail.trim().toLowerCase());
      setOtp("");
      setAttemptCooldown(0);
      setResendCooldown(0);
      setNotice(data?.message || "Registration successful. Please check your email for the verification code.");
      setError("");
      setMode("verify");
      toast.success(data?.emailSent === false ? "Account created. Please request a new verification code." : "Verification code sent to your email.");
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Registration failed.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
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
        throw new Error("Verification completed, but sign-in failed. Please log in manually.");
      }
      setAuth(mapUser(data.user));
      toast.success(`Email verified. Welcome, ${data.user.username}!`);
      router.replace(returnTo || "/competitions");
    } catch (err: any) {
      const status = err?.response?.status;
      const message = err?.response?.data?.message || err?.message || "Verification failed.";
      if (status === 429) {
        const retryAfter = Number(err?.response?.data?.retryAfter || 0);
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
    setError("");
    setNotice("");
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
      const status = err?.response?.status;
      const message = err?.response?.data?.message || err?.message || "Could not resend verification code.";
      if (status === 429) {
        const retryAfter = Number(err?.response?.data?.retryAfter || 0);
        if (retryAfter > 0) setResendCooldown(retryAfter);
        setError(retryAfter > 0 ? `Too many attempts. Please try again in ${retryAfter} seconds.` : message);
      } else {
        setError(message);
        toast.error(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!username.trim()) {
      setError("Please choose a username.");
      return;
    }
    if (usernameStatus === "taken" || usernameStatus === "invalid") {
      setError(usernameMessage || "Please choose a different username.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await apiClient.post("/api/auth/oauth/complete", {
        username: username.trim(),
      });
      if (!data?.user) {
        throw new Error("Account creation completed, but sign-in failed. Please log in manually.");
      }
      setAuth(mapUser(data.user));
      toast.success(`Welcome, ${data.user.username}!`);
      router.replace(returnTo || "/competitions");
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Could not complete sign-up.";
      setError(message);
      if (/username/i.test(message) && /taken|exists|available/i.test(message)) {
        setUsernameStatus("taken");
        setUsernameMessage(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const renderOAuthButtons = () => (
    <div className="mt-6">
      <div className="mb-4 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-widest text-gray-500">
        <span className="h-px flex-1 bg-white/10" />
        or continue with
        <span className="h-px flex-1 bg-white/10" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => startOAuth("google")}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-cyan-500/10"
        >
          Google
        </button>
        <button
          type="button"
          onClick={() => startOAuth("github")}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-cyan-500/10"
        >
          GitHub
        </button>
      </div>
    </div>
  );

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden">
      <GridBackground />
      <div className="absolute left-4 top-4">
        <Link href="/" className="text-white hover:text-cyan-400 transition-colors mt-8 block text-sm ml-4">
          &larr; Back to main site
        </Link>
      </div>
      <div className="relative w-full max-w-md px-4">
        <Link href="/" className="mb-8 block text-center text-2xl font-black tracking-widest text-white">
          EXO<span className="text-cyan-400">QUEST</span>
        </Link>

        <div className="rounded-2xl border border-white/10 bg-[#0d1117] p-8">
          {oauthOnboarding ? (
            <>
              <h1 className="text-2xl font-black text-white">Choose your username</h1>
              <p className="mt-2 text-xs text-gray-400">
                {oauthPending?.provider ? `Signed in with ${oauthPending.provider.charAt(0).toUpperCase() + oauthPending.provider.slice(1)}. ` : ""}
                Pick a unique username to finish creating your Competition account.
              </p>

              {error && <p className="mt-4 text-xs text-red-400">{error}</p>}

              {oauthLoading ? (
                <div className="mt-6 flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
                  <Loader2 size={16} className="animate-spin" />
                  Checking OAuth session...
                </div>
              ) : oauthPending ? (
                <form onSubmit={handleOAuthComplete} className="mt-6 space-y-4">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
                    <p>{oauthPending.email}</p>
                    <p className="mt-1 text-[10px] text-slate-500">This email is verified by your provider.</p>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Username
                    </label>
                    <Input
                      type="text"
                      placeholder="cyber_operator"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                    />
                    {usernameMessage && (
                      <p
                        className={`mt-1.5 text-[11px] ${
                          usernameStatus === "available"
                            ? "text-emerald-400"
                            : usernameStatus === "taken" || usernameStatus === "invalid"
                              ? "text-red-400"
                              : "text-slate-500"
                        }`}
                      >
                        {usernameMessage}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={loading || usernameStatus === "taken" || usernameStatus === "invalid"}
                    className="mt-2 w-full rounded-xl bg-cyan-500 py-3 font-semibold text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.25)] transition-all hover:bg-cyan-400 disabled:opacity-50"
                  >
                    {loading ? "Creating account..." : "Complete sign-up"}
                  </button>
                </form>
              ) : null}

              <button
                type="button"
                onClick={resetToLogin}
                className="mt-5 w-full text-center text-xs text-gray-500 transition-colors hover:text-cyan-400"
              >
                &larr; Back to login
              </button>
            </>
          ) : (
            <>
              {mode !== "verify" ? (
                <div className="mb-6 flex rounded-xl border border-white/10 bg-white/[0.03] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError("");
                      setNotice("");
                    }}
                    className={`flex-1 rounded-lg py-2 font-bold uppercase tracking-wider transition-all ${
                      mode === "login" ? "bg-cyan-500 text-slate-950" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setError("");
                      setNotice("");
                    }}
                    className={`flex-1 rounded-lg py-2 font-bold uppercase tracking-wider transition-all ${
                      mode === "register" ? "bg-cyan-500 text-slate-950" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Register
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError("");
                    setNotice("");
                  }}
                  className="mb-4 text-xs text-gray-500 transition-colors hover:text-cyan-400"
                >
                  &larr; Back to login
                </button>
              )}

              <h1 className="text-2xl font-black text-white">
                {mode === "login"
                  ? "Competition Login"
                  : mode === "register"
                    ? "Create Competition Account"
                    : "Verify your email"}
              </h1>

              {error && <p className="mt-4 text-xs text-red-400">{error}</p>}
              {notice && <p className="mt-4 text-xs text-cyan-300">{notice}</p>}

              {mode === "login" && (
                <>
                  <form onSubmit={handleLogin} className="mt-6 space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                        Username or Email
                      </label>
                      <Input
                        type="text"
                        placeholder="operator"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        autoComplete="username"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                        Password
                      </label>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="Enter your password"
                          className="pr-12"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          autoComplete="current-password"
                        />
                        <div className="absolute inset-y-0 right-3 flex items-center">
                          <EyeToggleButton visible={showPassword} onToggle={() => setShowPassword(!showPassword)} />
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="mt-2 w-full rounded-xl bg-cyan-500 py-3 font-semibold text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.25)] transition-all hover:bg-cyan-400 disabled:opacity-50"
                    >
                      {loading ? "Authenticating..." : "Login"}
                    </button>
                  </form>
                  {renderOAuthButtons()}
                </>
              )}

              {mode === "register" && (
                <>
                  <form onSubmit={handleRegister} className="mt-6 space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                        Username
                      </label>
                      <Input
                        type="text"
                        placeholder="cyber_operator"
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        autoComplete="username"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                        Email
                      </label>
                      <Input
                        type="email"
                        placeholder="operator@domain.com"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        autoComplete="email"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                        Password (min 8 characters)
                      </label>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="Enter a strong password"
                          className="pr-12"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          autoComplete="new-password"
                        />
                        <div className="absolute inset-y-0 right-3 flex items-center">
                          <EyeToggleButton visible={showPassword} onToggle={() => setShowPassword(!showPassword)} />
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="mt-2 w-full rounded-xl bg-cyan-500 py-3 font-semibold text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.25)] transition-all hover:bg-cyan-400 disabled:opacity-50"
                    >
                      {loading ? "Creating account..." : "Register"}
                    </button>
                  </form>
                  {renderOAuthButtons()}
                </>
              )}

              {mode === "verify" && (
                <form onSubmit={handleVerify} className="mt-6 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Email
                    </label>
                    <Input
                      type="email"
                      placeholder="operator@domain.com"
                      value={verifyEmail}
                      onChange={(e) => setVerifyEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Verification code
                    </label>
                    <Input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit code"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      autoComplete="one-time-code"
                    />
                  </div>

                  {attemptCooldown > 0 && (
                    <p className="text-xs text-amber-300">
                      Verification temporarily blocked. Try again in {attemptCooldown} seconds.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={loading || attemptCooldown > 0}
                    className="mt-2 w-full rounded-xl bg-cyan-500 py-3 font-semibold text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.25)] transition-all hover:bg-cyan-400 disabled:opacity-50"
                  >
                    {loading ? "Verifying..." : "Verify email"}
                  </button>

                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={() => void handleResend()}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.03] py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-500/40 hover:bg-cyan-500/10 disabled:opacity-50"
                  >
                    {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Resend verification code"}
                  </button>
                </form>
              )}
            </>
          )}

          <p className="mt-6 text-center text-xs text-gray-500">
            Competition staff and organizers sign in through the{" "}
            <a
              href={`${(process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006").replace(/\/$/, "")}/auth/organizer-login`}
              className="text-cyan-400 hover:text-cyan-300 transition-colors"
            >
              organizer console
            </a>
            .
          </p>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center text-white">Loading...</div>}>
      <LoginForm />
    </Suspense>
  );
}
