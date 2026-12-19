"use client";

import React, { useState, useEffect } from "react";
import { Cookie, ShieldCheck, X, ChevronRight } from "lucide-react";
import { useLegalModal } from "@/shared/components/legal/LegalModalContext";
import { isHostedCompetitionSubdomain, getSafeCookieDomainSuffix } from "@/shared/lib/cookieDomain";

export type CookieBannerTheme = "purple" | "cyan" | "emerald" | "amber" | "auto";

interface CookieConsentBannerProps {
  theme?: CookieBannerTheme;
  /** Custom position class if needed (defaults to fixed bottom right) */
  className?: string;
}

export function CookieConsentBanner({ theme = "auto", className = "" }: CookieConsentBannerProps) {
  const [visible, setVisible] = useState(false);
  const [activeTheme, setActiveTheme] = useState<"purple" | "cyan" | "emerald" | "amber">("purple");
  const { openCookie } = useLegalModal();

  // Determine current hostname and whether this is a hosted competition subdomain (e.g. trailctf.exoquest.dev)
  const getContextInfo = () => {
    if (typeof window === "undefined") {
      return { host: "", isHosted: false, storageKey: "exo_cookie_consent", cookieName: "exo_cookie_consent" };
    }
    const host = window.location.hostname.toLowerCase().split(":")[0].trim();
    const isHosted = isHostedCompetitionSubdomain(host);

    // Hosted competition subdomains use host-isolated storage and cookie keys so they NEVER inherit or leak parent cookies
    const storageKey = isHosted ? `exo_consent_${host.replace(/[^a-zA-Z0-9]/g, "_")}` : "exo_cookie_consent";
    const cookieName = isHosted ? `exo_consent_${host.replace(/[^a-zA-Z0-9]/g, "_")}` : "exo_cookie_consent";

    return { host, isHosted, storageKey, cookieName };
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    const { host, isHosted, storageKey, cookieName } = getContextInfo();
    const { port, pathname } = window.location;
    const path = pathname.toLowerCase();

    // 1. Determine active theme based on explicit prop or window location
    if (theme !== "auto") {
      setActiveTheme(theme);
    } else {
      if (isHosted || port === "3002" || host.includes("competition") || path.startsWith("/competition") || path.startsWith("/arena")) {
        // Hosted competition subdomains (like trailctf.exoquest.dev) and competitions arena use Cyan
        setActiveTheme("cyan");
      } else if (port === "3003" || host.includes("writeup") || path.startsWith("/writeup")) {
        setActiveTheme("emerald");
      } else if (port === "3001" || host.includes("practice") || path.startsWith("/practice")) {
        setActiveTheme("amber");
      } else {
        // Defaults to purple for Landing (3000), Accounts (3005), and root exoquest.dev
        setActiveTheme("purple");
      }
    }

    // 2. Check if user has already acknowledged/accepted/rejected cookies for THIS specific scope
    try {
      const localConsent = localStorage.getItem(storageKey);
      
      // Check cookies for this specific cookie name
      const hasCookieConsent = document.cookie
        .split(";")
        .some((c) => c.trim().startsWith(`${cookieName}=`));

      // If user has already made any decision (accepted, essential_only, or rejected), do not show
      if (!localConsent && !hasCookieConsent) {
        // Delay slightly for smooth entrance after initial page hydration
        const timer = setTimeout(() => setVisible(true), 1200);
        return () => clearTimeout(timer);
      }
    } catch {
      // Fallback if local storage is restricted
      setVisible(false);
    }
  }, [theme]);

  const recordConsent = (value: "accepted" | "essential_only" | "rejected") => {
    try {
      const { host, storageKey, cookieName } = getContextInfo();
      
      // Store in host-isolated localStorage
      localStorage.setItem(storageKey, value);

      // Get safe cookie domain suffix:
      // - Empty string ("") for hosted competition subdomains (e.g. trailctf.exoquest.dev), ensuring Host-Only cookie
      // - "; domain=.exoquest.dev" ONLY for verified official platform core domains
      const domainSuffix = getSafeCookieDomainSuffix(host);

      document.cookie = `${cookieName}=${value}; path=/; max-age=31536000; SameSite=Lax${domainSuffix}`;
    } catch {
      // Ignore write errors if storage is partitioned/blocked
    }
    setVisible(false);
  };

  const handleAcceptAll = () => recordConsent("accepted");
  const handleEssentialOnly = () => recordConsent("essential_only");
  const handleRejectClose = () => recordConsent("rejected");

  if (!visible) return null;

  // Theme-specific visual tokens with minimal/zero glow
  const themeStyles = {
    purple: {
      cardBorder: "border-purple-500/20",
      badgeBg: "bg-purple-500/10 text-purple-400 border-purple-500/20",
      iconColor: "text-purple-400",
      primaryBtn: "bg-purple-600 hover:bg-purple-500 text-white shadow-sm",
      linkText: "text-purple-400 hover:text-purple-300",
      accentDot: "bg-purple-400",
    },
    cyan: {
      cardBorder: "border-cyan-500/20",
      badgeBg: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
      iconColor: "text-cyan-400",
      primaryBtn: "bg-cyan-600 hover:bg-cyan-500 text-white shadow-sm",
      linkText: "text-cyan-400 hover:text-cyan-300",
      accentDot: "bg-cyan-400",
    },
    emerald: {
      cardBorder: "border-emerald-500/20",
      badgeBg: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
      iconColor: "text-emerald-400",
      primaryBtn: "bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm",
      linkText: "text-emerald-400 hover:text-emerald-300",
      accentDot: "bg-emerald-400",
    },
    amber: {
      cardBorder: "border-amber-500/20",
      badgeBg: "bg-amber-500/10 text-amber-400 border-amber-500/20",
      iconColor: "text-amber-400",
      primaryBtn: "bg-amber-500 hover:bg-amber-400 text-black font-semibold shadow-sm",
      linkText: "text-amber-400 hover:text-amber-300",
      accentDot: "bg-amber-400",
    },
  }[activeTheme];

  return (
    <aside
      role="region"
      aria-label="Cookie and Privacy Preferences"
      className={`fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 max-w-md w-[calc(100vw-2rem)] sm:w-[420px] transition-all duration-300 animate-slide-up pointer-events-auto ${className}`}
    >
      <div
        className={`relative rounded-2xl border ${themeStyles.cardBorder} bg-[#0c0e14]/98 shadow-[0_12px_32px_rgba(0,0,0,0.65)] p-5 sm:p-6 text-slate-200 transition-all`}
      >
        {/* Top Header Row with Dedicated Close/Reject Button */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${themeStyles.badgeBg}`}>
              <Cookie size={18} className={themeStyles.iconColor} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold tracking-tight text-white">
                  Cookie Preferences
                </h3>
                <span className={`h-1.5 w-1.5 rounded-full ${themeStyles.accentDot}`} />
              </div>
              <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                <ShieldCheck size={12} className={themeStyles.iconColor} />
                Essential &amp; functional cookies
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRejectClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
            aria-label="Close and reject non-essential cookies"
            title="Close and reject cookies"
          >
            <X size={15} />
          </button>
        </div>

        {/* Description Body */}
        <p className="mt-3.5 text-xs text-slate-300 leading-relaxed">
          ExoQuest uses strictly necessary cookies for session authorization, cross-service authentication, and anti-CSRF protection. We never use third-party marketing or tracking cookies.
        </p>

        {/* Action Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <button
            type="button"
            onClick={openCookie}
            className={`flex items-center gap-1 text-xs font-semibold ${themeStyles.linkText} transition-colors cursor-pointer group`}
          >
            <span>Read Policy</span>
            <ChevronRight size={13} className="transition-transform group-hover:translate-x-0.5" />
          </button>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleEssentialOnly}
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
            >
              Essential Only
            </button>
            <button
              type="button"
              onClick={handleAcceptAll}
              className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${themeStyles.primaryBtn}`}
            >
              Accept All
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
