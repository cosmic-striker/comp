"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Flag, LayoutGrid, Trophy, Users, User, ArrowLeft, Zap,
  LogIn, LogOut, Shield, TerminalSquare, ExternalLink
} from "lucide-react";
import { useAuthStore, getStoredToken } from "@/shared/modules/auth/authStore";
import { CompetitionAuthModal } from "../CompetitionAuthModal";

interface CompetitionNavProps {
  competitionId: string;
  competitionTitle: string;
  teamBased?: boolean;
  type?: "team" | "individual";
  isRegistered?: boolean;
  onOpenAuthModal?: () => void;
}

export function CompetitionNav({
  competitionId,
  competitionTitle,
  teamBased = true,
  type,
  isRegistered,
  onOpenAuthModal,
}: CompetitionNavProps) {
  const pathname = usePathname();
  const { user, isAuthenticated, logout } = useAuthStore();
  const [internalAuthOpen, setInternalAuthOpen] = useState(false);
  const [isSubdomain, setIsSubdomain] = useState(false);
  const [apexListUrl, setApexListUrl] = useState("/competitions");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const host = window.location.hostname.toLowerCase();
      // Apex origin = current host without the competition label (keeps port / production domain).
      const labels = window.location.host.split(".");
      if (labels.length > 1) {
        setApexListUrl(`${window.location.protocol}//${labels.slice(1).join(".")}/competitions`);
      }
      setIsSubdomain(
        (host.endsWith(".localhost") || host.endsWith(".exoquest.dev")) &&
        !["www", "competitions", "admin", "accounts", "api"].includes(host.split(".")[0])
      );
    }
  }, []);

  const isOrganizer = Boolean(
    user?.role?.toLowerCase() === "organizer" ||
    user?.role?.toLowerCase() === "admin" ||
    user?.role?.toLowerCase() === "superadmin"
  );

  const isStaff = Boolean(
    isOrganizer ||
    user?.role?.toLowerCase() === "warden" ||
    user?.role?.toLowerCase() === "moderator"
  );

  const isIndividual = type === "individual" || teamBased === false;
  const hasNavAccess = isAuthenticated && (isStaff || isRegistered !== false);

  // Subdomain route resolution:
  // On subdomain (e.g. newdayctf.localhost:3002): base is "", URLs are /challenges, /scoreboard
  // On apex (localhost:3002): base is /competitions/${competitionId}
  const base = isSubdomain ? "" : `/competitions/${competitionId}`;
  const configUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";

  const navLinks = [
    { label: "Overview", href: isSubdomain ? "/" : "", icon: Flag },
    { label: "Challenges", href: "/challenges", icon: LayoutGrid },
    { label: "Scoreboard", href: "/scoreboard", icon: Trophy },
    { label: isIndividual ? "Operators" : "Squads", href: "/teams", icon: Users },
    ...(!isStaff ? [{ label: isIndividual ? "Profile" : "My Squad", href: "/arena/dashboard", icon: isIndividual ? User : Zap }] : []),
  ];

  const handleOpenAuth = () => {
    if (onOpenAuthModal) {
      onOpenAuthModal();
    } else {
      setInternalAuthOpen(true);
    }
  };

  const handleLogout = async () => {
    await logout();
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const apexHref = isSubdomain ? apexListUrl : "/competitions";

  const tabClass = (active: boolean) =>
    `relative flex h-11 shrink-0 items-center gap-2 px-3 text-sm font-medium transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full ${
      active
        ? "text-white after:bg-blue-500"
        : "text-slate-400 hover:text-white after:bg-transparent"
    }`;

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#07080b]">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <Link
              href={apexHref}
              className="flex shrink-0 items-center gap-1.5 text-slate-400 transition-colors hover:text-white"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Competitions</span>
              <span className="sr-only sm:hidden">All competitions</span>
            </Link>
            <span className="text-white/20" aria-hidden="true">/</span>
            <span className="truncate font-semibold text-white">{competitionTitle}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isAuthenticated ? (
              <>
                {isStaff ? (
                  <>
                    <span className="hidden items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 md:flex">
                      <Shield size={12} aria-hidden="true" />
                      <span className="capitalize">{user?.role || "Staff"}</span>
                      {user?.username && <span className="text-slate-400">{user.username}</span>}
                    </span>
                    {(() => {
                      const consolePath = isOrganizer ? "organizer" : "warden";
                      const currentToken = getStoredToken();
                      const targetUrl = `${configUrl}/${consolePath}/${competitionId}${currentToken ? `?token=${encodeURIComponent(currentToken)}` : ""}`;
                      return (
                        <a
                          href={targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-9 items-center gap-1.5 rounded-md border border-white/10 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-blue-500/50 hover:text-white"
                        >
                          <TerminalSquare size={14} aria-hidden="true" />
                          <span className="hidden sm:inline">Open {isOrganizer ? "organizer" : "warden"} console</span>
                          <span className="sm:hidden">Console</span>
                          <ExternalLink size={12} className="opacity-60" aria-hidden="true" />
                        </a>
                      );
                    })()}
                  </>
                ) : (
                  <span className="flex items-center gap-1.5 text-sm text-slate-300">
                    <User size={14} className="text-slate-500" aria-hidden="true" />
                    <span className="max-w-[9rem] truncate font-medium">{user?.username}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <LogOut size={16} aria-hidden="true" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleOpenAuth}
                className="flex h-9 cursor-pointer items-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500 active:bg-blue-700"
              >
                <LogIn size={14} aria-hidden="true" />
                Sign in<span className="hidden sm:inline">&nbsp;or register</span>
              </button>
            )}
          </div>
        </div>

        {hasNavAccess && (
          <nav aria-label="Competition" className="border-t border-white/[0.05]">
            <div className="mx-auto flex max-w-7xl overflow-x-auto px-2 sm:px-5 lg:px-7 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {navLinks.map((link) => {
                // The scoreboard is public by design; on a competition host only the id-based path passes the
                // public-route check in competitions/layout.tsx, so link to that form.
                const href = isSubdomain
                  ? link.href === "/scoreboard"
                    ? `/competitions/${competitionId}/scoreboard`
                    : link.href
                  : `${base}${link.href}`;
                const isActive = isSubdomain
                  ? link.href === "/"
                    ? pathname === "/" || pathname === ""
                    : pathname.startsWith(link.href) || pathname.includes(link.href)
                  : link.href === ""
                  ? pathname === base
                  : pathname.startsWith(href);
                const Icon = link.icon;
                return (
                  <Link
                    key={link.label}
                    href={href}
                    aria-current={isActive ? "page" : undefined}
                    className={tabClass(isActive)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {link.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Embedded Auth Modal fallback */}
      {!onOpenAuthModal && (
        <CompetitionAuthModal
          open={internalAuthOpen}
          competitionId={competitionId}
          competitionTitle={competitionTitle}
          onClose={() => setInternalAuthOpen(false)}
          onSuccess={() => {
            setInternalAuthOpen(false);
            if (typeof window !== "undefined") window.location.reload();
          }}
        />
      )}
    </>
  );
}
