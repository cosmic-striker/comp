"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import Link from "next/link";
import NextImage from "next/image";
import * as Icons from "lucide-react";
import { Crosshair, ShieldOff, Clock, Users, Sparkles } from "lucide-react";
import { motion, AnimatePresence, useInView } from "framer-motion";
import apiClient from "@/shared/lib/apiClient";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { useCompetitionSocket } from "@/shared/modules/competitions/useCompetitionSocket";
import { useCmsSocket } from "@/shared/modules/competitions/useCmsSocket";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { PremiumCard } from "@/shared/components/ui/PremiumCard";
import type {
  CompetitionParticipants,
  CompetitionUpdateEvent,
} from "@/shared/modules/competitions/useCompetitionSocket";
import type { CompetitionSummary } from "@/shared/components/competitions/types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function safeImageSrc(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (!v) return null;
  if (v.startsWith("data:image/")) return v;
  try {
    if (v.startsWith("http://") || v.startsWith("https://")) {
      new URL(v);
      return v;
    }
  } catch {}
  return null;
}

function formatCountdown(targetIso: string): string {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) return "00:00:00";
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function CMSIcon({ name, size = 18, className = "" }: { name: string; size?: number; className?: string }) {
  const formattedName = name ? name.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('') : "";
  const IconComponent = (Icons as any)[formattedName];
  if (!IconComponent) return <Icons.HelpCircle size={size} className={className} aria-hidden="true" />;
  return <IconComponent size={size} className={className} aria-hidden="true" />;
}

// ─── Shared Section Components ────────────────────────────────────────────────

function BlockRef({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 24 }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
      transition={{ type: "spring", stiffness: 100, damping: 20 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function SectionHeader({ eyebrow, title, desc }: { eyebrow: string; title: string; desc?: string }) {
  return (
    <div className="mb-12 max-w-2xl">
      <div className="flex items-center gap-3 mb-4">
        <span className="text-xs font-mono font-medium uppercase tracking-[0.2em] text-cyan-500/80">
          [ {eyebrow} ]
        </span>
      </div>
      <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance font-sans">
        {title}
      </h2>
      {desc && <p className="mt-4 text-sm md:text-base text-slate-400 leading-relaxed text-pretty font-sans">{desc}</p>}
    </div>
  );
}

// ─── Main Page Component ──────────────────────────────────────────────────────

export default function CompetitionsPage() {
  const [allComps, setAllComps] = useState<CompetitionSummary[]>([]);
  const [activeComps, setActiveComps] = useState<CompetitionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [countdowns, setCountdowns] = useState<Record<string, string>>({});
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const [cmsData, setCmsData] = useState<any>({
    rules: [],
    stats: [],
    faqs: [],
    upcoming: [],
    heroSettings: {
      title: "ExoQuest Competitions",
      subtitle: "Compete, solve, and climb the leaderboard. Hacker Arena — Season 2026",
      buttonText: "View Events",
      buttonLink: "#competitions"
    },
    sponsors: [],
    recentWinners: [],
    supportLinks: []
  });

  const loadCmsData = useCallback(() => {
    apiClient.get("/api/competitions-cms/homepage?_t=" + Date.now())
      .then(res => {
        if (res.data) setCmsData(res.data);
      })
      .catch(err => console.error("CMS load failed:", err));
  }, []);

  useEffect(() => {
    loadCmsData();
    apiClient
      .get("/api/competitions?_t=" + Date.now())
      .then((res) => {
        const comps: CompetitionSummary[] = res.data || [];
        setAllComps(comps);
        const activeList = comps.filter((c) => c.status === "active");
        setActiveComps(activeList);
      })
      .catch(() => { setAllComps([]); setActiveComps([]); })
      .finally(() => setLoading(false));
  }, [loadCmsData]);

  useCmsSocket({ onCmsUpdated: loadCmsData });

  useEffect(() => {
    if (activeComps.length === 0) return;
    const tick = () => {
      const updatedCountdowns: Record<string, string> = {};
      activeComps.forEach((c) => {
        updatedCountdowns[c.id] = formatCountdown(c.endTime);
      });
      setCountdowns(updatedCountdowns);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeComps]);

  const upcomingComps = useMemo(() => {
    const now = new Date().toISOString();
    return allComps.filter((c) => {
      if (c.status === "upcoming") return true;
      if (c.startTime && now < c.startTime) return true;
      return false;
    });
  }, [allComps]);

  const hasActive = !loading && activeComps.length > 0;

  return (
    <CyberBackground withGrid={true} withScanlines={true} withVolumetric={true}>
      <Navbar />

      {/* ─── Hero (Clean & Layered Layout) ─── */}
      <section className="relative pt-32 pb-24 lg:pt-40 lg:pb-32 overflow-hidden">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="flex flex-col items-center text-center">
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 100, damping: 20 }}
              className="max-w-3xl flex flex-col items-center"
            >
              
              
              <h1 className="text-5xl font-bold tracking-tight text-white sm:text-7xl mb-8 text-balance leading-tight font-sans">
                <span>EXO</span>
                <span className="text-cyan-400">QUEST</span>
                <br />
                <span className="text-white/40">COMPETITIONS</span>
              </h1>
              
              <p className="text-lg text-slate-300 leading-relaxed max-w-2xl mb-12 text-pretty font-sans font-normal">
                Compete, solve, and climb the leaderboard. Hacker Arena — Season 2026
              </p>
              
              <div className="flex flex-wrap items-center justify-center gap-4 font-sans">
                <a
                  href="#competitions"
                  className="flex items-center justify-center gap-2 rounded-sm bg-cyan-500 px-8 py-3.5 text-sm font-semibold text-black transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50 hover:bg-cyan-400"
                >
                  View Events
                </a>
                <Link
                  href="/host"
                  className="flex items-center justify-center gap-2 rounded-sm border border-cyan-500/20 bg-cyan-500/5 px-8 py-3.5 text-sm font-medium text-cyan-400 transition-colors hover:bg-cyan-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50"
                >
                  Host Your CTF
                </Link>
                <a
                  href="#rules"
                  className="flex items-center justify-center gap-2 rounded-sm border border-cyan-500/20 bg-cyan-500/5 px-8 py-3.5 text-sm font-medium text-cyan-400 transition-colors hover:bg-cyan-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50"
                >
                  Protocol Rules
                </a>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ─── Statistics (Minimal Cards) ─── */}
      {cmsData.stats?.length > 0 && (
        <section className="relative pb-24 z-10">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <BlockRef className="grid grid-cols-2 gap-6 sm:grid-cols-3">
              {cmsData.stats.map((s: any) => (
                <PremiumCard key={s.id} interactive className="p-8 group flex flex-col justify-between">
                  <div className="mb-6 flex items-center justify-between opacity-50 group-hover:opacity-100 transition-opacity">
                    <CMSIcon name={s.iconName || "Activity"} size={20} className="text-white" />
                  </div>
                  <div>
                    <p className="text-4xl font-bold tracking-tight text-white mb-2 font-sans">{s.value}</p>
                    <p className="text-xs font-medium text-slate-400 uppercase tracking-wider font-sans">{s.label}</p>
                  </div>
                </PremiumCard>
              ))}
            </BlockRef>
          </div>
        </section>
      )}



      {/* ─── Active Deployments ─── */}
      <section id="competitions" className="relative scroll-mt-32 pb-24 z-10">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <SectionHeader eyebrow="Deployments" title="Active Arenas" desc="Engage live targets, capture flags, and secure progression before the operation window closes." />
          
          {loading && (
            <div className="grid gap-6 sm:grid-cols-2">
              <PremiumCard className="h-72 animate-pulse bg-white/5 border-transparent" />
              <PremiumCard className="h-72 animate-pulse bg-white/5 border-transparent" />
            </div>
          )}

          {hasActive && (
            <BlockRef className="space-y-8">
              {activeComps.map((comp) => {
                const banner = safeImageSrc(comp.banner);
                const compCountdown = countdowns[comp.id] || formatCountdown(comp.endTime);
                const compSlug = comp.slug || comp.id;
                return (
                  <Link key={comp.id} href={`/competitions/${compSlug}`} prefetch={false} className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-2xl">
                    <PremiumCard interactive className="flex flex-col md:flex-row">
                      
                      {/* Visual Half */}
                      <div className="md:w-2/5 relative overflow-hidden min-h-[250px] md:min-h-full">
                        {banner ? (
                          <NextImage
                            src={banner}
                            alt={comp.title}
                            fill
                            className="object-cover opacity-60 group-hover:scale-105 group-hover:opacity-80 transition-all duration-700"
                            unoptimized
                          />
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center opacity-10 bg-white/5">
                            <Icons.Swords size={64} aria-hidden="true" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#0a0a0c] hidden md:block" />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0c] to-transparent md:hidden" />
                      </div>

                      {/* Data Half */}
                      <div className="md:w-3/5 p-8 md:p-12 flex flex-col justify-center relative z-10 bg-[#0B0B0F]">
                        <div className="flex items-center gap-3 mb-6">
                          <span className="flex items-center gap-2 rounded-full border border-red-500/20 bg-red-500/10 px-3 py-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                            <span className="text-[10px] font-medium tracking-wide text-red-400 uppercase">Live Target</span>
                          </span>
                          {comp.isPremium && (
                            <span className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[10px] font-bold text-amber-400 uppercase tracking-wide">
                              <Icons.Lock size={12} className="text-amber-400" aria-hidden="true" /> PRO
                            </span>
                          )}
                          {comp.teamBased && (
                            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-medium tracking-wide text-white/60 uppercase">
                              Team Op
                            </span>
                          )}
                        </div>

                        <h2 className="text-3xl font-medium tracking-tight text-white mb-4 transition-colors">
                          {comp.title}
                        </h2>
                        
                        {comp.description && (
                          <p className="text-base text-white/50 leading-relaxed line-clamp-2 mb-8 max-w-lg">
                            {comp.description}
                          </p>
                        )}

                        <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/10">
                          <div>
                            <p className="text-[11px] font-medium text-white/40 mb-2 uppercase tracking-wide">Time Remaining</p>
                            <p className="text-sm font-mono text-white flex items-center gap-2"><Clock size={14} className="text-white/40" aria-hidden="true"/> {compCountdown}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-medium text-white/40 mb-2 uppercase tracking-wide">Operators</p>
                            <p className="text-sm font-mono text-white flex items-center gap-2"><Users size={14} className="text-white/40" aria-hidden="true"/> {comp.registeredUsers?.length || 0}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-medium text-white/40 mb-2 uppercase tracking-wide">Targets</p>
                            <p className="text-sm font-mono text-white flex items-center gap-2"><Crosshair size={14} className="text-white/40" aria-hidden="true"/> {comp.challengeIds?.length || 0}</p>
                          </div>
                        </div>
                      </div>
                    </PremiumCard>
                  </Link>
                );
              })}
            </BlockRef>
          )}

          {!loading && activeComps.length === 0 && (
            <BlockRef>
              <PremiumCard className="p-16 text-center flex flex-col items-center">
                <ShieldOff size={40} className="text-white/20 mb-6" aria-hidden="true" />
                <h3 className="text-xl font-medium text-white mb-3">No Active Deployments</h3>
                <p className="text-base text-white/50 mb-8 max-w-md text-pretty">
                  The arena is currently offline. Stand by for the next operational window or proceed to the main labs for training.
                </p>
                {(() => {
                  const isProd = process.env.NODE_ENV === "production";
                  const practicesUrl = (
                    process.env.NEXT_PUBLIC_PRACTICES_URL ||
                    process.env.NEXT_PUBLIC_MAIN_URL ||
                    (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
                  ).replace(/\/$/, "");
                  const challengesUrl = `${practicesUrl}/challenges`;

                  return (
                    <a
                      href={challengesUrl}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-6 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                    >
                      Access Missions <Icons.ArrowRight size={16} className="ml-1" aria-hidden="true" />
                    </a>
                  );
                })()}
              </PremiumCard>
            </BlockRef>
          )}
        </div>
      </section>



      {/* ─── Upcoming Operations (Matches Reference Layout) ─── */}
      <section className="relative pb-24 z-10">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <SectionHeader eyebrow="Horizon" title="Upcoming Operations" />
          {upcomingComps.length > 0 ? (
            <BlockRef>
              <div className="space-y-8">
                {upcomingComps.map((c) => {
                  const banner = safeImageSrc(c.banner);
                  const startDateStr = c.startTime
                    ? new Date(c.startTime).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
                    : "TBA";
                  const compSlug = c.slug || c.id;
                  return (
                    <Link key={c.id} href={`/competitions/${compSlug}`} prefetch={false} className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-2xl">
                      <PremiumCard interactive className="flex flex-col md:flex-row overflow-hidden rounded-2xl border border-white/10 bg-[#0B0B0F]">
                        
                        {/* Visual Half */}
                        <div className="md:w-2/5 relative overflow-hidden min-h-[220px] md:min-h-full">
                          {banner ? (
                            <NextImage
                              src={banner}
                              alt={c.title}
                              fill
                              className="object-cover opacity-70 group-hover:scale-105 group-hover:opacity-90 transition-all duration-700"
                              unoptimized
                            />
                          ) : (
                            <div className="absolute inset-0 flex items-center justify-center bg-white/5 opacity-20">
                              <Clock size={64} aria-hidden="true" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#0B0B0F] hidden md:block" />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0F] to-transparent md:hidden" />
                        </div>

                        {/* Data Half */}
                        <div className="md:w-3/5 p-8 md:p-12 flex flex-col justify-between relative z-10 bg-[#0B0B0F]">
                          <div>
                            <div className="flex items-center gap-3 mb-6">
                              <span className="flex items-center gap-2 rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                                <span className="text-[10px] font-medium tracking-wide text-amber-400 uppercase">Standby Target</span>
                              </span>
                              {c.isPremium && (
                                <span className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[10px] font-bold text-amber-400 uppercase tracking-wide">
                                  <Icons.Lock size={12} className="text-amber-400" aria-hidden="true" /> PRO
                                </span>
                              )}
                              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-medium tracking-wide text-white/60 uppercase">
                                {c.participationType || (c.teamBased ? "Team Op" : "Individual")}
                              </span>
                            </div>

                            <h2 className="text-3xl font-bold tracking-tight text-white mb-4 transition-colors font-sans">
                              {c.title}
                            </h2>
                            
                            <p className="text-base text-white/50 leading-relaxed line-clamp-2 mb-8 max-w-lg font-sans">
                              {c.description || "The operation parameters are locked. Mission briefings and challenge access will unlock automatically at the operational launch time."}
                            </p>
                          </div>

                          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/10">
                            <div>
                              <p className="text-[11px] font-medium text-white/40 mb-2 uppercase tracking-wide">Starts At</p>
                              <p className="text-sm font-sans text-white flex items-center gap-2">
                                <Clock size={14} className="text-amber-400/80" aria-hidden="true"/> {startDateStr}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-medium text-white/40 mb-2 uppercase tracking-wide">Format</p>
                              <p className="text-sm font-sans text-white flex items-center gap-2">
                                <Users size={14} className="text-white/40" aria-hidden="true"/> {c.teamBased ? "Squad" : "Solo"}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-medium text-white/40 mb-2 uppercase tracking-wide">Status</p>
                              <p className="text-sm font-sans text-amber-400 flex items-center gap-2 font-medium">
                                <Icons.Lock size={14} className="text-amber-400" aria-hidden="true"/> Locked
                              </p>
                            </div>
                          </div>
                        </div>
                      </PremiumCard>
                    </Link>
                  );
                })}
              </div>
            </BlockRef>
          ) : cmsData.upcoming?.length > 0 ? (
            <BlockRef>
              <PremiumCard className="flex flex-col">
                {cmsData.upcoming.map((ev: any, idx: number) => (
                  <div key={ev.id || `upcoming-${idx}`} className={`p-6 flex items-center justify-between ${idx !== 0 ? 'border-t border-white/5' : ''} hover:bg-white/[0.02] transition-colors`}>
                    <div className="flex items-center gap-6">
                      <span className="text-sm font-mono text-white/30">{String(idx + 1).padStart(2, '0')}</span>
                      <div>
                        <h4 className="text-base font-medium text-white mb-1.5 font-sans">{ev.title}</h4>
                        <div className="flex gap-4 text-[11px] font-medium text-white/40 uppercase tracking-wide">
                          <span>Type: {ev.type}</span>
                          <span>Diff: {ev.difficulty.substring(0,3)}</span>
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-sans rounded-md bg-white/5 px-2.5 py-1.5 text-white/60">{ev.date}</span>
                  </div>
                ))}
              </PremiumCard>
            </BlockRef>
          ) : (
            <p className="text-sm text-white/40 font-mono">No scheduled deployments.</p>
          )}
        </div>
      </section>

      {/* ─── Directives: Rules of Engagement ─── */}
      <section id="rules" className="relative pb-24 z-10 scroll-mt-32">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <SectionHeader eyebrow="Directives" title="Rules of Engagement" />
          {cmsData.rules?.length > 0 ? (
            <BlockRef>
              <PremiumCard className="p-8 space-y-8">
                {cmsData.rules.map((rule: any, idx: number) => {
                  const ruleKey = typeof rule === 'object' && rule?.id ? `${rule.id}-${idx}` : `rule-${idx}`;
                  const ruleTitle = typeof rule === 'object' && rule?.title ? rule.title : (typeof rule === 'string' ? rule : `Rule ${idx + 1}`);
                  const ruleDesc = typeof rule === 'object' ? rule?.desc : '';
                  const iconName = typeof rule === 'object' ? (rule?.iconName || "Shield") : "Shield";
                  return (
                  <div key={ruleKey} className="flex gap-6 group">
                    <div className="flex-shrink-0 mt-1 text-white/30 group-hover:text-white transition-colors">
                      <CMSIcon name={iconName} size={20} />
                    </div>
                    <div>
                      <h4 className="text-base font-medium text-white mb-2 font-sans">{ruleTitle}</h4>
                      {ruleDesc && <p className="text-sm text-white/50 leading-relaxed text-pretty font-sans">{ruleDesc}</p>}
                    </div>
                  </div>
                  );
                })}
              </PremiumCard>
            </BlockRef>
          ) : (
            <p className="text-sm text-white/40 font-mono">No rules published.</p>
          )}
        </div>
      </section>

      {/* ─── Hall of Fame ─── */}
      {cmsData.recentWinners?.length > 0 && (
        <section className="relative pb-24 z-10">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <SectionHeader eyebrow="Hall of Fame" title="Recent Champions" />
            <BlockRef>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {cmsData.recentWinners.map((winner: any, idx: number) => (
                  <PremiumCard key={winner.id || `winner-${idx}`} interactive className="p-8 flex flex-col justify-between">
                    <div className="flex justify-between items-start mb-8">
                      <span className="text-sm font-mono text-white/30">#{idx + 1}</span>
                      {winner.prize && (
                        <span className="text-[10px] font-medium tracking-wide text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded-md border border-emerald-400/20 uppercase">
                          {winner.prize}
                        </span>
                      )}
                    </div>
                    <div>
                      <h4 className="text-lg font-medium text-white tracking-tight">{winner.username}</h4>
                      <p className="text-xs text-white/50 mt-2">{winner.competitionName}</p>
                    </div>
                  </PremiumCard>
                ))}
              </div>
            </BlockRef>
          </div>
        </section>
      )}

      {/* ─── CTA ─── */}
      <section className="relative pb-32 z-10">
        <div className="mx-auto max-w-4xl px-6 lg:px-8">
          <BlockRef>
            <PremiumCard className="p-12 sm:p-20 text-center relative">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-sm h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
              <Icons.TerminalSquare size={40} className="mx-auto text-white/20 mb-8" aria-hidden="true" />
              <h2 className="text-3xl font-medium tracking-tight text-white sm:text-4xl mb-6 text-balance">
                Get Your Hands Dirty
              </h2>
              <p className="text-base text-white/50 leading-relaxed max-w-lg mx-auto mb-12 text-pretty">
                Access the main labs to train on standalone environments before stepping into the live competitive arenas.
              </p>
              {(() => {
                const isProd = process.env.NODE_ENV === "production";
                const practicesUrl = (
                  process.env.NEXT_PUBLIC_PRACTICES_URL ||
                  process.env.NEXT_PUBLIC_MAIN_URL ||
                  (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
                ).replace(/\/$/, "");
                const challengesUrl = `${practicesUrl}/challenges`;

                return (
                  <a
                    href={challengesUrl}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-8 py-3.5 text-sm font-medium text-black transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    <Icons.Zap size={16} aria-hidden="true" />
                    Initiate Training
                  </a>
                );
              })()}
            </PremiumCard>
          </BlockRef>
        </div>
      </section>

      {/* ─── Footer Overrides ─── */}
      <div className="relative z-10 mx-auto max-w-7xl px-6 lg:px-8 pb-12">
        {cmsData.supportLinks?.length > 0 && (
          <div className="flex flex-wrap justify-center gap-8 mb-12">
            {cmsData.supportLinks.map((link: any, idx: number) => (
              <a key={link.id || `support-${idx}`} href={link.link} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm font-medium text-white/40 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-md px-2 py-1">
                <CMSIcon name={link.iconName || "Link"} size={14} /> {link.label}
              </a>
            ))}
          </div>
        )}
        {cmsData.sponsors?.length > 0 && (
          <div className="flex flex-wrap justify-center items-center gap-10 border-t border-white/10 pt-12">
            <span className="text-[11px] font-medium uppercase tracking-wide text-white/30">Supported By</span>
            {cmsData.sponsors.map((s: any) => (
              <a key={s.id} href={s.websiteUrl || "#"} target="_blank" rel="noreferrer" className="text-base font-medium text-white/50 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 rounded-md px-2 py-1">
                {s.name}
              </a>
            ))}
          </div>
        )}
      </div>

      <Footer />
    </CyberBackground>
  );
}
