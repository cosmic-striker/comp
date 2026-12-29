"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import NextImage from "next/image";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { useHydrated } from "@/shared/hooks/useHydrated";
import apiClient from "@/shared/lib/apiClient";
import { Container } from "./Container";
import {
  Swords,
  LogOut,
  HelpCircle,
  BookOpen,
  Flag,
  Settings,
  Trophy,
} from "lucide-react";
import { Button } from "../ui/Button";

const getDefaultAvatar = (username?: string) =>
  `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(username || "ExoQuestDefault")}`;

export function Navbar() {
  const { user, isAuthenticated, isAuthInitialized, logout, openLogoutConfirm } = useAuthStore();
  const hydrated = useHydrated();
  const pathname = usePathname();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [organizerEvent, setOrganizerEvent] = useState<{ slug: string; title?: string } | null>(null);

  const isAuthPage = pathname === "/auth/organizer-login" || pathname === "/login";
  const isConsolePage = pathname === "/organizer" || pathname === "/warden" || pathname?.endsWith("/warden");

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

  const landingPageUrl = sanitizeDomain(
    process.env.NEXT_PUBLIC_LANDING_PAGE_URL,
    isProd ? "https://exoquest.dev" : "http://localhost:3000"
  );

  const practicesUrl = sanitizeDomain(
    process.env.NEXT_PUBLIC_PRACTICES_URL,
    isProd ? "https://practices.exoquest.dev" : "http://localhost:3001"
  );

  const competitionsUrl = sanitizeDomain(
    process.env.NEXT_PUBLIC_COMPETITIONS_URL || process.env.NEXT_PUBLIC_SITE_URL,
    isProd ? "https://competitions.exoquest.dev" : "http://localhost:3002"
  );

  const writeupUrl = sanitizeDomain(
    process.env.NEXT_PUBLIC_WRITEUP_URL,
    isProd ? "https://writeups.exoquest.dev" : "http://localhost:3003"
  );

  const cleanLandingUrl = landingPageUrl.replace(/\/$/, "");
  const cleanPracticesUrl = practicesUrl.replace(/\/$/, "");
  const cleanCompetitionsUrl = competitionsUrl.replace(/\/$/, "");
  const cleanWriteupUrl = writeupUrl.replace(/\/$/, "");

  const organizerRole = (user?.role || "").toLowerCase();
  const canOwnEvent = ["organizer", "warden", "moderator", "event_moderator"].includes(organizerRole);

  useEffect(() => {
    if (!isAuthenticated || !canOwnEvent) {
      setOrganizerEvent(null);
      return;
    }

    let active = true;
    apiClient
      .get("/api/competitions/organizer/me")
      .then((res) => {
        const competition = res.data?.competition;
        const approval = String(competition?.approvalStatus || "").toLowerCase();
        const status = String(competition?.status || "").toLowerCase();
        if (
          active &&
          competition?.slug &&
          approval === "approved" &&
          status !== "trashed"
        ) {
          setOrganizerEvent({ slug: competition.slug, title: competition.title });
        } else if (active) {
          setOrganizerEvent(null);
        }
      })
      .catch(() => {
        if (active) setOrganizerEvent(null);
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated, canOwnEvent, user?.id, user?.competitionId]);

  const handleLogout = () => {
    openLogoutConfirm({
      title: "Confirm Logout",
      message: "Are you sure you want to log out of your Competition account?",
      onConfirm: async () => {
        await logout();
        window.location.href = "/login";
      },
    });
  };

  const avatarSrc = user?.avatarUrl || user?.avatar || getDefaultAvatar(user?.username);

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--color-card-border)] bg-[#08090d]/90 backdrop-blur-xl">
      <Container className="flex h-16 items-center justify-between">
        {/* Brand Logo */}
        <Link href="/" className="flex items-center gap-2.5 text-xl font-black tracking-widest text-[var(--color-foreground)]">
          <span>
            Exo<span className="text-[var(--color-primary)]">Quest</span>
          </span>
        </Link>

        {/* Right-Side Actions */}
        <div className="flex items-center gap-3">
          {!hydrated || !isAuthInitialized ? (
            <div className="h-9 w-24 rounded-xl bg-[var(--color-card)] animate-pulse" />
          ) : !isAuthenticated ? (
            <a href={`/login${pathname && pathname !== "/" ? `?returnTo=${encodeURIComponent(pathname)}` : ""}`}>
              <Button variant="primary" leftIcon={<Swords className="w-4 h-4" />}>
                Start Exploiting
              </Button>
            </a>
          ) : (
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="relative flex items-center justify-center p-0.5 rounded-full ring-2 ring-cyan-500/30 hover:ring-cyan-500/70 hover:scale-105 active:scale-95 transition-all cursor-pointer focus:outline-none"
                title={user?.username || "Account menu"}
                aria-label="Account menu"
              >
                <div className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full">
                  <NextImage
                    src={avatarSrc}
                    alt={user?.username || "User avatar"}
                    width={32}
                    height={32}
                    unoptimized
                    className="h-full w-full object-cover"
                  />
                </div>
              </button>

              {/* Dropdown Menu */}
              {profileMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 rounded-xl border border-white/10 bg-[#0c0e14] py-2 shadow-2xl z-50 text-sm animate-in fade-in zoom-in-95 backdrop-blur-xl">
                  {/* Name & Level */}
                  <div className="px-4 py-2.5 border-b border-white/[0.08]">
                    <p className="font-mono text-xs font-bold text-white truncate">
                      {user?.username || "OPERATOR"}
                    </p>
                    <p className="text-[10px] text-cyan-400 font-mono mt-0.5">
                      Level {user?.level || 1}
                    </p>
                  </div>

                  {/* Settings */}
                  <div className="py-1">
                    <Link
                      href="/settings"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-gray-300 hover:bg-cyan-500/10 hover:text-white transition-colors"
                    >
                      <Settings size={15} className="text-cyan-400 shrink-0" />
                      <span>Account Settings</span>
                    </Link>
                  </div>

                  {/* Support */}
                  <div className="py-1">
                    <a
                      href="/support"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-gray-300 hover:bg-cyan-500/10 hover:text-white transition-colors"
                    >
                      <HelpCircle size={15} className="text-cyan-400 shrink-0" />
                      <span>Support</span>
                    </a>
                  </div>

                  <div className="my-1 border-t border-white/[0.08]" />

                  {/* Competition & Writeup & Practice */}
                  <div className="py-1">
                    <a
                      href={cleanPracticesUrl}
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-gray-300 hover:bg-cyan-500/10 hover:text-white transition-colors">
                        <Flag size={15} className="text-cyan-400 shrink-0" />
                        <span>Practice</span>
                    </a>
                    <a
                      href={cleanCompetitionsUrl}
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-gray-300 hover:bg-cyan-500/10 hover:text-white transition-colors"
                    >
                      <Swords size={15} className="text-cyan-400 shrink-0" />
                      <span>Competition</span>
                    </a>

                    {organizerEvent && (
                      <a
                        href={`${cleanCompetitionsUrl}/competitions/${encodeURIComponent(organizerEvent.slug)}`}
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-gray-300 hover:bg-cyan-500/10 hover:text-white transition-colors"
                      >
                        <Trophy size={15} className="text-cyan-400 shrink-0" />
                        <span>Your event</span>
                      </a>
                    )}

                    <a
                      href={cleanWriteupUrl}
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-gray-300 hover:bg-cyan-500/10 hover:text-white transition-colors"
                    >
                      <BookOpen size={15} className="text-cyan-400 shrink-0" />
                      <span>Writeup</span>
                    </a>
                  </div>

                  <div className="my-1 border-t border-white/[0.08]" />

                  {/* Logout */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        handleLogout();
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-red-400 hover:bg-red-500/10 transition-colors text-left cursor-pointer"
                    >
                      <LogOut size={15} className="shrink-0" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Container>
    </header>
  );
}
