"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Wordmark } from "@/shared/components/layout/Wordmark";
import { Button } from "@/shared/components/ui/Button";
import { Input } from "@/shared/components/ui/Input";
import { Field } from "@/shared/components/ui/Field";
import { InlineAlert } from "@/shared/components/ui/States";
import { useAuthStore, type User } from "@/shared/modules/auth/authStore";
import apiClient from "@/shared/lib/apiClient";

function buildOrganizerUser(org: any): User {
  return {
    id: String(org?.id || ""),
    username: org?.username || "Organizer",
    email: org?.email || "",
    role: org?.role || "organizer",
    competitionId: org?.competitionId || undefined,
    mustChangePassword: Boolean(org?.mustChangePassword ?? org?.must_change_password),
  };
}

function OrganizerLoginContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const competitionId = searchParams.get("competitionId") || "";
  const returnTo = searchParams.get("returnTo") || "";

  const [verifyingToken, setVerifyingToken] = useState(!!token);
  const [tokenSuccess, setTokenSuccess] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const persistSession = (authToken?: string, org?: any) => {
    if (org) {
      useAuthStore.getState().setAuth(buildOrganizerUser(org), authToken);
    }
  };

  const getTargetUrl = (comp?: any, org?: any) => {
    if (returnTo && returnTo.startsWith("/")) return returnTo;
    const targetId = comp?.slug || comp?.id || org?.competitionId;
    return targetId ? `/warden/${targetId}` : "/";
  };

  // Auto-verify if a one-time access token is present in the query string.
  useEffect(() => {
    if (!token) return;
    let isMounted = true;

    const verifyToken = async () => {
      try {
        const res = await apiClient.post("/api/competitions/organizer/verify-token", { token });
        const data = res.data;

        if (isMounted) {
          setTokenSuccess(true);
          persistSession(data.token, data.organizer);
          const dest = getTargetUrl(data.competition, data.organizer);
          setTimeout(() => {
            window.location.href = dest;
          }, 1500);
        }
      } catch (err: any) {
        if (isMounted) {
          setTokenError(err.response?.data?.message || err.message || "Invalid access token. Please sign in with username and password.");
        }
      } finally {
        if (isMounted) {
          setVerifyingToken(false);
        }
      }
    };

    verifyToken();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    if (!username.trim() || !password.trim()) {
      setLoginError("Please enter your staff username and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post("/api/competitions/organizer/login", {
        username: username.trim(),
        login: username.trim(),
        password: password.trim(),
        competitionId: competitionId || undefined,
      });

      const data = res.data;
      persistSession(data.token, data.organizer);
      const dest = getTargetUrl(data.competition, data.organizer);
      window.location.href = dest;
    } catch (err: any) {
      setLoginError(err.response?.data?.message || err.message || "Authentication failed. Please verify credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center px-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="ExoQuest competition console home" className="inline-flex h-10 items-center rounded focus-visible:outline-offset-4">
            <Wordmark product="Competition console" compact />
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-12 sm:items-center sm:pt-0">
        <div className="w-full max-w-[400px]">
          {verifyingToken ? (
            <div role="status" className="rounded-lg border border-line bg-surface px-6 py-10 text-center">
              <Loader2 size={20} aria-hidden="true" className="mx-auto animate-spin text-fg-2" />
              <h1 className="mt-4 text-base font-semibold text-fg">Checking your access link</h1>
              <p className="mt-1 text-sm text-fg-2">This takes a moment.</p>
            </div>
          ) : tokenSuccess ? (
            <div role="status" className="rounded-lg border border-line bg-surface px-6 py-10 text-center">
              <CheckCircle2 size={22} aria-hidden="true" className="mx-auto text-ok" />
              <h1 className="mt-4 text-base font-semibold text-fg">Access confirmed</h1>
              <p className="mt-1 text-sm text-fg-2">Opening the competition console…</p>
            </div>
          ) : (
            <div className="rounded-lg border border-line bg-surface">
              <div className="border-b border-line px-6 py-5">
                <h1 className="text-xl font-semibold text-fg">Sign in to the competition console</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-fg-2">
                  Use the staff username and password sent to you by the platform team or your organizer.
                </p>
              </div>

              <form onSubmit={handleManualLogin} className="space-y-4 px-6 py-5">
                {tokenError && (
                  <InlineAlert tone="warn" title="That access link didn’t work" live>
                    {tokenError}
                  </InlineAlert>
                )}
                {loginError && (
                  <InlineAlert tone="bad" live>
                    {loginError}
                  </InlineAlert>
                )}

                <Field label="Username">
                  <Input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. warden1"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                </Field>

                <Field label="Password">
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </Field>

                <Button type="submit" isLoading={submitting} className="w-full">
                  {submitting ? "Signing in…" : "Sign in"}
                </Button>
              </form>

              <p className="border-t border-line px-6 py-4 text-sm text-fg-2">
                Platform administrator?{" "}
                <Link href="/auth/admin-login" className="text-signal underline-offset-4 hover:underline">
                  Admin sign in
                </Link>
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function OrganizerLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" aria-busy="true" />}>
      <OrganizerLoginContent />
    </Suspense>
  );
}
