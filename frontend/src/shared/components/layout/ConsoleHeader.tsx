"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Shield, LogOut, User, Lock, ExternalLink } from "lucide-react";
import { useAuthStore } from "@/shared/modules/auth/authStore";

interface ConsoleHeaderProps {
  competitionTitle?: string;
  competitionSlug?: string;
  competitionId?: string;
}

export function ConsoleHeader({ competitionTitle, competitionSlug, competitionId }: ConsoleHeaderProps) {
  const { user, logout } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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
    // Clear the competition-scoped staff session, then hand off to the local
    // organizer console login (config console on port 3006).
    await logout();
    window.location.href = "/auth/organizer-login";
  };

  const username = user?.username || "tournament_staff";
  const role = (user?.role || "organizer").toUpperCase();
  const targetId = competitionSlug || competitionId;

  return (
    <header className="sticky top-0 z-50 w-full border-b border-cyan-500/20 bg-[#07090e]/95 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: Console Brand & Context */}
        <div className="flex items-center gap-3">
          <Link href="/competitions" className="flex items-center gap-2 group">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 group-hover:border-cyan-500/60 transition-colors">
              <Shield size={18} />
            </div>
            <div className="flex flex-col">
              <span className="font-mono text-sm font-black tracking-wider text-white">
                EXO<span className="text-cyan-400">QUEST</span>
              </span>
              <span className="text-[9px] font-mono tracking-widest text-cyan-400/80 uppercase -mt-0.5">
                Tournament Console
              </span>
            </div>
          </Link>

          {competitionTitle && (
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-white/10">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                {competitionTitle}
              </span>
            </div>
          )}
        </div>

        {/* Right: Public Arena link & Staff Profile Card */}
        <div className="flex items-center gap-3">
          {targetId && (
            <Link
              href={`/competitions/${targetId}`}
              className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-mono transition-colors"
            >
              <span>Public Arena</span>
              <ExternalLink size={12} />
            </Link>
          )}

          {/* Local Staff Profile Menu (Isolated from main platform) */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-cyan-500/30 bg-[#0c101c] hover:border-cyan-500/60 transition-all cursor-pointer focus:outline-none"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300 font-mono text-xs font-bold">
                {username.charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:flex flex-col text-left">
                <span className="font-mono text-xs font-bold text-white leading-tight">
                  {username}
                </span>
                <span className="text-[9px] font-mono font-semibold text-cyan-400 uppercase">
                  {role}
                </span>
              </div>
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 rounded-xl border border-cyan-500/30 bg-[#0c101c] p-3 shadow-2xl shadow-black/80 z-50 text-xs font-sans backdrop-blur-xl animate-in fade-in zoom-in-95">
                {/* Staff Badge Header */}
                <div className="pb-2.5 border-b border-white/10 mb-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-white text-sm truncate">
                      {username}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                      {role}
                    </span>
                  </div>
                  {competitionTitle && (
                    <p className="text-[10px] text-slate-400 font-mono mt-1 truncate">
                      Scope: {competitionTitle}
                    </p>
                  )}
                  <p className="text-[10px] text-emerald-400 font-mono flex items-center gap-1 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Isolated Tournament Auth
                  </p>
                </div>

                {/* Local Sign Out (Only logs out of Tournament Staff session) */}
                <button
                  type="button"
                  onClick={handleStaffLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 font-mono text-xs transition-colors cursor-pointer"
                >
                  <LogOut size={14} />
                  <span>Sign Out of Console</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
