"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { useHydrated } from "@/shared/hooks/useHydrated";
import { Container } from "./Container";
import { Swords, LogOut, Shield, BookOpen, Flag, KeyRound } from "lucide-react";
import { buttonClasses } from "../ui/Button";
import { cn } from "@/shared/lib/cn";
import { Wordmark } from "./Wordmark";
import { IS_PLATFORM_ADMIN_SURFACE } from "@/shared/lib/consoleSurface";

const menuItem =
  "flex h-9 items-center gap-2.5 rounded px-2.5 text-sm text-fg-2 transition-colors hover:bg-highlight hover:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal";

export function Navbar() {
  const { user, isAuthenticated, isAuthInitialized, checkAuth, logout } = useAuthStore();
  const hydrated = useHydrated();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Rehydrate the local competition console session on mount.
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Close profile dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    }
    if (profileMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [profileMenuOpen]);

  const isProd = process.env.NODE_ENV === "production";

  const sanitizeDomain = (raw: string | undefined, fallback: string) => {
    if (!raw || (isProd && !raw.startsWith("https://"))) {
      return fallback;
    }
    return raw;
  };

  const rawLanding = process.env.NEXT_PUBLIC_LANDING_PAGE_URL;
  const defaultLanding = isProd ? "https://exoquest.dev" : "http://localhost:3000";
  const landingPageUrl = sanitizeDomain(rawLanding, defaultLanding);

  const practicesUrl = sanitizeDomain(
    process.env.NEXT_PUBLIC_PRACTICES_URL,
    isProd ? "https://practices.exoquest.dev" : "http://localhost:3001"
  );

  const rawCompetitions = process.env.NEXT_PUBLIC_COMPETITION_ARENA_URL;
  const defaultCompetitions = isProd ? "https://competitions.exoquest.dev" : "http://localhost:3002";
  const competitionsUrl = sanitizeDomain(rawCompetitions, defaultCompetitions);

  const rawWriteup = process.env.NEXT_PUBLIC_WRITEUP_URL;
  const defaultWriteup = isProd ? "https://writeups.exoquest.dev" : "http://localhost:3003";
  const writeupUrl = sanitizeDomain(rawWriteup, defaultWriteup);

  const cleanLandingUrl = landingPageUrl.endsWith("/") ? landingPageUrl.slice(0, -1) : landingPageUrl;
  const cleanPracticesUrl = practicesUrl.endsWith("/") ? practicesUrl.slice(0, -1) : practicesUrl;
  const cleanCompetitionsUrl = competitionsUrl.endsWith("/") ? competitionsUrl.slice(0, -1) : competitionsUrl;
  const cleanWriteupUrl = writeupUrl.endsWith("/") ? writeupUrl.slice(0, -1) : writeupUrl;

  const handleLogout = async () => {
    setProfileMenuOpen(false);
    await logout();
  };

  const pathname = usePathname();
  const navLinks = IS_PLATFORM_ADMIN_SURFACE
    ? [{ href: "/", label: "Review queue", active: pathname === "/" }]
    : [
        { href: "/", label: "Console", active: pathname === "/" },
        { href: `${cleanCompetitionsUrl}/host`, label: "Host a competition", active: false },
      ];

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-canvas/95 backdrop-blur-sm">
      <Container className="flex h-14 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-6">
          <Link href="/" aria-label="ExoQuest competition console home" className="inline-flex h-10 shrink-0 items-center rounded focus-visible:outline-offset-4">
            <Wordmark product={IS_PLATFORM_ADMIN_SURFACE ? "Platform admin" : "Organizer"} />
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
            {navLinks.map((l) =>
              l.href.startsWith("http") ? (
                <a
                  key={l.href}
                  href={l.href}
                  className="inline-flex h-8 items-center rounded-md px-2.5 text-sm text-fg-2 transition-colors hover:bg-raised hover:text-fg"
                >
                  {l.label}
                </a>
              ) : (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={l.active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-8 items-center rounded-md px-2.5 text-sm transition-colors",
                    l.active ? "bg-raised text-fg" : "text-fg-2 hover:bg-raised hover:text-fg"
                  )}
                >
                  {l.label}
                </Link>
              )
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {!hydrated || !isAuthInitialized ? (
            <div className="h-8 w-8 animate-pulse-slow rounded-full bg-highlight" aria-hidden="true" />
          ) : !isAuthenticated ? (
            <div className="flex items-center gap-2">
              {IS_PLATFORM_ADMIN_SURFACE ? (
                <Link href="/auth/admin-login" className={buttonClasses("primary", "sm")}>
                  Admin sign in
                </Link>
              ) : (
                <Link href="/auth/organizer-login" className={buttonClasses("secondary", "sm")}>
                  <KeyRound size={13} aria-hidden="true" />
                  Staff sign in
                </Link>
              )}
            </div>
          ) : (
            <div
              className="relative"
              ref={profileMenuRef}
              onKeyDown={(e) => {
                if (e.key === "Escape") setProfileMenuOpen(false);
              }}
            >
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex h-10 items-center gap-2 rounded-md pl-1 pr-2 transition-colors hover:bg-raised"
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
              >
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-xs font-medium text-fg"
                >
                  {(user?.username || "A").charAt(0).toUpperCase()}
                </span>
                <span className="hidden max-w-[12rem] truncate text-sm text-fg-2 md:block">{user?.username || "Account"}</span>
              </button>

              {profileMenuOpen && (
                <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-60 animate-dialog-in rounded-lg border border-line-strong bg-raised p-1.5 shadow-float">
                  <div className="px-2.5 pb-2 pt-1.5">
                    <p className="truncate text-sm font-medium text-fg">{user?.username || "Account"}</p>
                    <p className="mt-0.5 text-xs capitalize text-fg-3">{user?.role || "staff"}</p>
                  </div>
                  <div className="my-1 border-t border-line" />
                  <a role="menuitem" href={`${cleanLandingUrl}/support`} onClick={() => setProfileMenuOpen(false)} className={menuItem}>
                    <Shield size={15} aria-hidden="true" className="text-fg-3" />
                    Support
                  </a>
                  <div className="my-1 border-t border-line" />
                  <p className="px-2.5 pb-1 pt-1.5 text-xs text-fg-3">ExoQuest apps</p>
                  <a role="menuitem" href={cleanPracticesUrl} onClick={() => setProfileMenuOpen(false)} className={menuItem}>
                    <Flag size={15} aria-hidden="true" className="text-fg-3" />
                    Practice
                  </a>
                  <a role="menuitem" href={cleanCompetitionsUrl} onClick={() => setProfileMenuOpen(false)} className={menuItem}>
                    <Swords size={15} aria-hidden="true" className="text-fg-3" />
                    Competitions arena
                  </a>
                  <a role="menuitem" href={cleanWriteupUrl} onClick={() => setProfileMenuOpen(false)} className={menuItem}>
                    <BookOpen size={15} aria-hidden="true" className="text-fg-3" />
                    Writeups
                  </a>
                  <div className="my-1 border-t border-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className={cn(menuItem, "w-full text-left text-bad hover:bg-bad/10 hover:text-bad")}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </Container>
    </header>
  );
}
