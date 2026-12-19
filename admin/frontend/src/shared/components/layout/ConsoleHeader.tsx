"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Lock, ExternalLink, ChevronRight } from "lucide-react";
import { Wordmark } from "./Wordmark";
import { buttonClasses } from "../ui/Button";
import { useAuthStore, decodeJwtPayload, getStoredAdminToken } from "@/shared/modules/auth/authStore";

interface ConsoleHeaderProps {
  competitionTitle?: string;
  competitionSlug?: string;
  competitionId?: string;
  isOrganizer?: boolean;
  currentUser?: {
    username?: string;
    email?: string;
    role?: string;
  } | null;
}

export function ConsoleHeader({ competitionTitle, competitionSlug, competitionId, isOrganizer, currentUser }: ConsoleHeaderProps) {
  const { user, isAuthenticated, logout, checkAuth } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [localTokenUser, setLocalTokenUser] = useState<{ username: string; role: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const isConsoleRoute = Boolean(pathname?.includes("/warden") || pathname?.includes("/organizer"));

  // Rehydrate auth state on mount
  useEffect(() => {
    checkAuth();
    if (typeof window !== "undefined") {
      const token = getStoredAdminToken();
      const payload = token ? decodeJwtPayload(token) : null;
      if (payload) {
        setLocalTokenUser({
          username: payload.username || (payload.email ? String(payload.email).split("@")[0] : "Staff"),
          role: String(payload.role || (isOrganizer ? "organizer" : "warden")).toUpperCase(),
        });
      }
    }
  }, [checkAuth, isOrganizer]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen]);

  const handleStaffLogout = async () => {
    // The store handles the local backend logout call, clears the competition
    // admin-console cookies/storage, and redirects to the local login page.
    try {
      sessionStorage.setItem("warden_logged_out", "true");
    } catch {}
    setLocalTokenUser(null);
    await logout();
  };

  const effectiveUser = currentUser || user;
  const activeUsername =
    currentUser?.username ||
    user?.username ||
    localTokenUser?.username ||
    (currentUser?.email ? currentUser.email.split("@")[0] : undefined) ||
    (user?.email ? user.email.split("@")[0] : undefined) ||
    (isOrganizer ? "Organizer" : isConsoleRoute ? "Staff" : undefined);
  const activeRole = isOrganizer
    ? "ORGANIZER"
    : (currentUser?.role || user?.role || localTokenUser?.role || (isConsoleRoute ? "WARDEN" : "STAFF")).toUpperCase();
  const isActuallyAuth = Boolean(
    isAuthenticated ||
    Boolean(localTokenUser) ||
    Boolean(currentUser) ||
    (isConsoleRoute && competitionId)
  );
  const isOrganizerMode = isOrganizer || pathname?.startsWith("/organizer") || activeRole === "ORGANIZER";
  const arenaUrl = process.env.NEXT_PUBLIC_COMPETITION_ARENA_URL || "http://localhost:3002";
  const targetId = competitionSlug || competitionId;

  return (
    <header className="sticky top-0 z-50 w-full border-b border-line bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" aria-label="ExoQuest competitions home" className="inline-flex h-10 shrink-0 items-center rounded focus-visible:outline-offset-4">
            <Wordmark product={isOrganizerMode ? "Organizer console" : "Warden console"} compact />
          </Link>
          {competitionTitle && (
            <div className="hidden min-w-0 items-center gap-2 md:flex">
              <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-fg-3" />
              <span className="truncate text-sm text-fg">{competitionTitle}</span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {targetId && (
            <a
              href={`${arenaUrl}/competitions/${targetId}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses("ghost", "sm", "hidden md:inline-flex")}
            >
              Public arena
              <ExternalLink size={13} aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}

          {isActuallyAuth && activeUsername ? (
            <div
              className="relative"
              ref={menuRef}
              onKeyDown={(e) => {
                if (e.key === "Escape") setMenuOpen(false);
              }}
            >
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={`Account: ${activeUsername}`}
                className="flex h-10 items-center gap-2.5 rounded-md pl-1.5 pr-2.5 transition-colors hover:bg-raised"
              >
                <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full border border-line-strong bg-raised text-xs font-medium text-fg">
                  {activeUsername.charAt(0).toUpperCase()}
                </span>
                <span className="hidden flex-col text-left leading-tight sm:flex">
                  <span className="max-w-[10rem] truncate text-sm text-fg">{activeUsername}</span>
                  <span className="text-xs capitalize text-fg-3">{(activeRole || "STAFF").toLowerCase()}</span>
                </span>
              </button>

              {menuOpen && (
                <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-64 animate-dialog-in rounded-lg border border-line-strong bg-raised p-1.5 shadow-float">
                  <div className="px-2.5 pb-2.5 pt-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-fg">{activeUsername}</span>
                      <span className="rounded-sm border border-line-strong px-1.5 py-0.5 text-xs capitalize text-fg-2">{(activeRole || "STAFF").toLowerCase()}</span>
                    </div>
                    {competitionTitle && <p className="mt-1 truncate text-xs text-fg-3">Signed in to {competitionTitle}</p>}
                    <p className="mt-0.5 text-xs text-fg-3">Competition staff session</p>
                  </div>
                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleStaffLogout}
                    className="flex h-9 w-full items-center gap-2.5 rounded px-2.5 text-left text-sm text-bad transition-colors hover:bg-bad/10"
                  >
                    <LogOut size={15} aria-hidden="true" />
                    Sign out of console
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              href={`/auth/organizer-login${targetId ? `?competitionId=${encodeURIComponent(targetId)}&returnTo=${encodeURIComponent(pathname || `/warden/${targetId}`)}` : ""}`}
              className={buttonClasses("secondary", "sm")}
            >
              <Lock size={13} aria-hidden="true" />
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
