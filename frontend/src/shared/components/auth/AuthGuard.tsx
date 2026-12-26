"use client";

import { useEffect, useSyncExternalStore, ReactNode } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { useAuthSync } from "@/shared/modules/auth/useAuthSync";
import { useHydrated } from "@/shared/hooks/useHydrated";
import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle } from "lucide-react";

interface AuthGuardProps {
  children: ReactNode;
  /** Routes that are PUBLICLY accessible (no auth required) */
  publicRoutes?: string[];
  /** Routes that authenticated users should be redirected AWAY from (e.g. /login) */
  authRoutes?: string[];
}



/**
 * AuthGuard
 *
 * Single shared auth boundary for every ExoQuest frontend.
 *
 * Responsibilities:
 *  - Mounts `useAuthSync()` which handles cross-port rehydration,
 *    cross-tab BroadcastChannel sync, and periodic token refresh.
 *  - After hydration, redirects unauthenticated users to /login.
 *  - After hydration, redirects authenticated users away from auth pages.
 *  - Renders the global logout-confirm modal.
 *
 * Future apps ONLY need to wrap their root layout with this component —
 * all cross-frontend auth behaviour is inherited automatically.
 */
export function AuthGuard({ children, publicRoutes, authRoutes }: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useHydrated();

  // ── Mount the cross-port & cross-tab sync engine ─────────────────────────
  useAuthSync();

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthInitialized = useAuthStore((s) => s.isAuthInitialized);
  const user = useAuthStore((s) => s.user);
  const isLogoutConfirmOpen = useAuthStore((s) => s.isLogoutConfirmOpen);
  const logoutConfirmTitle = useAuthStore((s) => s.logoutConfirmTitle);
  const logoutConfirmMessage = useAuthStore((s) => s.logoutConfirmMessage);
  const logoutConfirmCallback = useAuthStore((s) => s.logoutConfirmCallback);
  const closeLogoutConfirm = useAuthStore((s) => s.closeLogoutConfirm);

  const handleConfirm = () => {
    if (logoutConfirmCallback) logoutConfirmCallback();
    closeLogoutConfirm();
  };

  // ── Route guard ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!hydrated || !isAuthInitialized) return;

    const checkMatch = (routes: string[]) =>
      routes.some((route) =>
        route === "/"
          ? pathname === "/"
          : pathname === route || pathname.startsWith(`${route}/`)
      );

    const isAuthPage = authRoutes
      ? checkMatch(authRoutes)
      : pathname.startsWith("/login") ||
        pathname.startsWith("/register") ||
        pathname.startsWith("/forgot-password") ||
        pathname.startsWith("/reset-password") ||
        pathname.startsWith("/auth/callback");

    const isPublicPage = publicRoutes
      ? checkMatch(publicRoutes)
      : pathname === "/" ||
        pathname.startsWith("/about") ||
        pathname.startsWith("/profile") ||
        pathname.startsWith("/verify") ||
        pathname === "/maintenance" ||
        pathname.startsWith("/competitions") ||
        pathname.startsWith("/writeups");

    const isProtectedPage =
      pathname.startsWith("/competitions/host") ||
      pathname.startsWith("/settings") ||
      pathname.includes("/warden") ||
      pathname.includes("/arena");

    if (!isAuthenticated && !isAuthPage && isProtectedPage) {
      const returnTo = typeof window !== "undefined" ? window.location.pathname + window.location.search : pathname;
      window.location.href = `/login?returnTo=${encodeURIComponent(returnTo)}`;
    } else if (isAuthenticated && isAuthPage) {
      const searchParams = new URLSearchParams(window.location.search);
      const returnTo = searchParams.get("returnTo");

      const target = returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//")
        ? returnTo
        : "/competitions";
      if (target.startsWith("http")) {
        window.location.href = target;
      } else {
        router.push(target);
      }
    }
  }, [hydrated, isAuthInitialized, isAuthenticated, pathname, router, user, publicRoutes, authRoutes]);

  const isAuthPage = authRoutes
    ? authRoutes.some((route) => route === "/" ? pathname === "/" : pathname === route || pathname.startsWith(`${route}/`))
    : pathname.startsWith("/login") || pathname.startsWith("/register") || pathname.startsWith("/auth/callback");

  const isPublicPage = publicRoutes
    ? publicRoutes.some((route) => route === "/" ? pathname === "/" : pathname === route || pathname.startsWith(`${route}/`))
    : pathname === "/" ||
      pathname.startsWith("/about") ||
      pathname.startsWith("/profile") ||
      pathname.startsWith("/verify") ||
      pathname === "/maintenance" ||
      pathname.startsWith("/competitions") ||
      pathname.startsWith("/writeups");

  const isProtectedPage =
    pathname.startsWith("/competitions/host") ||
    pathname.startsWith("/settings") ||
    pathname.includes("/warden") ||
    pathname.includes("/arena");

  if (isProtectedPage && !isAuthPage && (!hydrated || !isAuthInitialized || !isAuthenticated)) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#08090d]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-purple-500 border-t-transparent" />
          <p className="text-sm font-medium text-gray-400">Verifying session...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {children}
      {/* ── Global logout-confirm modal ────────────────────────────────────── */}
      <AnimatePresence>
        {isLogoutConfirmOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="w-full max-w-sm border border-red-500/20 bg-[#0d090d]/95 p-6 rounded-2xl shadow-[0_0_50px_rgba(239,68,68,0.15)] text-center"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-500 mb-4">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-white font-sans tracking-wide">
                {logoutConfirmTitle}
              </h3>
              <p className="mt-2 text-sm text-gray-400 font-sans">
                {logoutConfirmMessage}
              </p>
              <div className="mt-6 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={closeLogoutConfirm}
                  className="w-28 rounded-xl border border-white/10 bg-white/5 py-2.5 text-sm font-semibold text-gray-300 transition-all hover:bg-white/10 hover:text-white"
                >
                  No, Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="w-28 rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white transition-all hover:bg-red-500 hover:scale-105 hover:shadow-[0_0_20px_rgba(239,68,68,0.4)] active:scale-95"
                >
                  Yes, Logout
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

