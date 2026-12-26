// src/app/(public)/competitions/layout.tsx
"use client";

import { ReactNode, useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { useHydrated } from "@/shared/hooks/useHydrated";

/**
 * Auth gate for the /competitions route group.
 * The /competitions listing page and public tournament overview pages are public.
 * Specific arena subroutes are gated for authenticated users.
 */
export default function CompetitionsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthInitialized = useAuthStore((s) => s.isAuthInitialized);
  const hydrated = useHydrated();

  // Public routes: listing, competition details overview, rules, and scoreboard
  const isPublicRoute =
    !pathname ||
    pathname === "/" ||
    pathname === "/competitions" ||
    pathname === "/competitions/" ||
    (/^\/competitions\/[^/]+(?:\/(?:rules|scoreboard))?$/.test(pathname));

  useEffect(() => {
    if (hydrated && isAuthInitialized && !isAuthenticated && !isPublicRoute) {
      const returnTo =
        typeof window !== "undefined"
          ? window.location.pathname + window.location.search
          : pathname || "/competitions";
      window.location.href = `/login?returnTo=${encodeURIComponent(returnTo)}`;
    }
  }, [hydrated, isAuthInitialized, isAuthenticated, pathname, isPublicRoute]);

  if (!isPublicRoute && (!hydrated || !isAuthInitialized || !isAuthenticated)) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#08090d]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-purple-500 border-t-transparent" />
      </div>
    );
  }

  return <>{children}</>;
}
