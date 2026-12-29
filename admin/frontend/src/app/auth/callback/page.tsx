"use client";

import { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { Loader2 } from "lucide-react";
import { IS_PLATFORM_ADMIN_SURFACE } from "@/shared/lib/consoleSurface";

function AuthCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuth, checkAuth } = useAuthStore();

  useEffect(() => {
    async function handleAuth() {
      const token = searchParams.get("token");
      const userParam = searchParams.get("user");

      // Internal session hand-off: persist the competition console token and
      // continue to the console. There is no external identity provider here.
      if (token && userParam) {
        try {
          const user = JSON.parse(decodeURIComponent(userParam));
          setAuth(user, token);
          router.replace("/");
          return;
        } catch {}
      }

      const ok = await checkAuth();
      router.replace(ok ? "/" : IS_PLATFORM_ADMIN_SURFACE ? "/auth/admin-login" : "/auth/organizer-login");
    }
    handleAuth();
  }, [searchParams, router, setAuth, checkAuth]);

  return (
    <div role="status" className="flex min-h-dvh items-center justify-center bg-canvas">
      <div className="flex items-center gap-2.5 text-sm text-fg-2">
        <Loader2 size={16} aria-hidden="true" className="animate-spin" />
        <span>Restoring your console session…</span>
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-canvas" aria-busy="true" />}>
      <AuthCallbackInner />
    </Suspense>
  );
}
