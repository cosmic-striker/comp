"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Wordmark } from "@/shared/components/layout/Wordmark";
import { Button } from "@/shared/components/ui/Button";
import { Input } from "@/shared/components/ui/Input";
import { Field } from "@/shared/components/ui/Field";
import { InlineAlert } from "@/shared/components/ui/States";
import { useAuthStore, type User } from "@/shared/modules/auth/authStore";
import apiClient from "@/shared/lib/apiClient";

function AdminLoginContent() {
  const searchParams = useSearchParams();
  const returnTo = searchParams.get("returnTo") || "";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError("Enter your platform administrator username and password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post("/api/admin/login", {
        username: username.trim(),
        login: username.trim(),
        password,
      });

      const admin = res.data?.admin;
      const user: User = {
        id: String(admin?.id || ""),
        username: admin?.username || username.trim(),
        email: admin?.email || "",
        role: admin?.role || "admin",
      };
      useAuthStore.getState().setAuth(user, res.data?.token);
      window.location.href = returnTo && returnTo.startsWith("/") ? returnTo : "/";
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Authentication failed. Please verify credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center px-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="ExoQuest competition console home" className="inline-flex h-10 items-center rounded focus-visible:outline-offset-4">
            <Wordmark product="Platform admin" compact />
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-12 sm:items-center sm:pt-0">
        <div className="w-full max-w-[400px]">
          <div className="rounded-lg border border-line bg-surface">
            <div className="border-b border-line px-6 py-5">
              <h1 className="text-xl font-semibold text-fg">Platform administrator sign in</h1>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-2">
                Platform administrators manage competition requests, organizers, and platform-wide settings.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
              {error && (
                <InlineAlert tone="bad" live>
                  {error}
                </InlineAlert>
              )}

              <Field label="Username or email">
                <Input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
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
              Competition staff?{" "}
              <Link href="/auth/organizer-login" className="text-signal underline-offset-4 hover:underline">
                Staff sign in
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" aria-busy="true" />}>
      <AdminLoginContent />
    </Suspense>
  );
}
