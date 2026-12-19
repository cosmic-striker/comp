"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { useAuthStore, storeAuthToken } from "@/shared/modules/auth/authStore";
import { Input } from "@/shared/components/ui/Input";
import { GridBackground } from "@/shared/components/effects/GridBackground";
import { EyeToggleButton } from "@/shared/modules/auth/components/EyeToggleButton";
import apiClient from "@/shared/lib/apiClient";

function safeReturnTo(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get("returnTo"));

  const [mode, setMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [regUsername, setRegUsername] = useState("");
  const [regFullName, setRegFullName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");

  const { setAuth, isAuthenticated } = useAuthStore();

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(returnTo || "/competitions");
    }
  }, [isAuthenticated, returnTo, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError("Username/email and password are required.");
      return;
    }

    setLoading(true);
    try {
      // Try Competition staff/organizer login first.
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

      // Participant login
      const { data } = await apiClient.post("/api/participant/login", {
        login: identifier.trim(),
        password,
      });
      if (!data?.token || !data?.user) {
        throw new Error("Invalid username or password.");
      }
      storeAuthToken(data.token);
      setAuth({
        id: data.user.id,
        username: data.user.username,
        email: data.user.email,
        role: data.user.role || "user",
        level: 1,
        xp: 0,
      });
      toast.success(`Welcome back, ${data.user.username}!`);
      router.replace(returnTo || "/competitions");
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Invalid username or password.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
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
      await apiClient.post("/api/participant/register", {
        username: regUsername.trim(),
        email: regEmail.trim().toLowerCase(),
        password: regPassword,
        fullName: regFullName.trim() || regUsername.trim(),
        countryCode: "US",
      });

      const { data } = await apiClient.post("/api/participant/login", {
        login: regUsername.trim(),
        password: regPassword,
      });
      if (data?.token && data?.user) {
        storeAuthToken(data.token);
        setAuth({
          id: data.user.id,
          username: data.user.username,
          email: data.user.email,
          role: "user",
          level: 1,
          xp: 0,
        });
        toast.success("Account created! You are now signed in.");
        router.replace(returnTo || "/competitions");
      } else {
        setMode("login");
        setIdentifier(regUsername.trim());
        setPassword("");
        toast.success("Account created. Please sign in.");
      }
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Registration failed.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden">
      <GridBackground />
      <div className="absolute left-4 top-4">
        <Link href="/" className="text-white hover:text-cyan-400 transition-colors mt-8 block text-sm ml-4">
          &larr; Back to main site
        </Link>
      </div>
      <div className="relative w-full max-w-md px-4">
        {/* Logo */}
        <Link href="/" className="mb-8 block text-center text-2xl font-black tracking-widest text-white">
          EXO<span className="text-cyan-400">QUEST</span>
        </Link>

        <div className="rounded-2xl border border-white/10 bg-[#0d1117] p-8">
          <div className="mb-6 flex rounded-xl border border-white/10 bg-white/[0.03] p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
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
              }}
              className={`flex-1 rounded-lg py-2 font-bold uppercase tracking-wider transition-all ${
                mode === "register" ? "bg-cyan-500 text-slate-950" : "text-slate-400 hover:text-white"
              }`}
            >
              Register
            </button>
          </div>

          <h1 className="text-2xl font-black text-white">
            {mode === "login" ? "Competition Login" : "Create Competition Account"}
          </h1>

          {error && <p className="mt-4 text-xs text-red-400">{error}</p>}

          {mode === "login" ? (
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
          ) : (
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
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-400">
                  Full Name
                </label>
                <Input
                  type="text"
                  placeholder="Operator name"
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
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
