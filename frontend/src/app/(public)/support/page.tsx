"use client";

import React, { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  Search,
  ChevronDown,
  Mail,
  ShieldCheck,
  Users,
  Trophy,
  Terminal,
  Flag,
  HelpCircle,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Sliders,
  Send,
  X,
  RotateCcw,
  Sparkles,
  SlidersHorizontal,
} from "lucide-react";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";

type FaqCategory = "All" | "General" | "Players" | "Organizers";

interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, "All">;
  categoryBadge: string;
  question: string;
  answer: string[];
}

const PLAYER_TOPICS = [
  { title: "Getting Started", desc: "Learn how to browse competitions, register, and join your first CTF event." },
  { title: "Teams & Invites", desc: "Create a team, generate invite codes, manage members, and join team competitions." },
  { title: "Challenges & Flags", desc: "Understand challenge formats, dynamic instances, attachments, hints, and flag submission." },
  { title: "Scoring & Tiebreakers", desc: "How static and dynamic scoring work, first blood bonuses, and scoreboard rankings." },
  { title: "Rules & Fair Play", desc: "Code of conduct, allowed tools, prohibited actions, and disqualification guidelines." },
  { title: "Writeups & Reviews", desc: "When and how to publish competition writeups after an event concludes." },
  { title: "Account & Access Issues", desc: "Fix login errors, expired invites, verification issues, or permission restrictions." },
  { title: "Technical Troubleshooting", desc: "Resolve challenge container errors, connection timeouts, or flag submission bugs." },
];

const ORGANIZER_TOPICS = [
  { title: "Hosting a Competition", desc: "Set up public or private CTF events with custom branding, schedules, and rules." },
  { title: "Challenge Management", desc: "Upload static or Dockerized challenges, configure flags, hints, and categories." },
  { title: "Team & Registration Controls", desc: "Manage participant limits, team size rules, eligibility, and domain restrictions." },
  { title: "Scoring Configuration", desc: "Choose static or dynamic scoring curves, decay formulas, and bonus settings." },
  { title: "Moderation & Anti-Cheat", desc: "Monitor suspicious activity, flag sharing, brute-force attempts, and rule violations." },
  { title: "Announcements & Updates", desc: "Broadcast real-time notices to participants during live events." },
  { title: "Results & Certificates", desc: "Finalize scoreboards, verify winners, and export competition reports." },
  { title: "Infrastructure & Uptime", desc: "Best practices for scalable challenge hosting and smooth event execution." },
];

const FAQS: FaqItem[] = [
  {
    id: "gen-1",
    category: "General",
    categoryBadge: "CTF",
    question: "What is ExoQuest Competitions?",
    answer: [
      "ExoQuest Competitions is a turnkey CTF-as-a-Service tournament orchestration engine.",
      "Operators can compete solo or in teams across Web, Pwn, Reverse Engineering, Cryptography, Forensics, Cloud, and OSINT with real-time decay scoreboards and anti-cheat telemetry.",
    ],
  },
  {
    id: "gen-2",
    category: "General",
    categoryBadge: "CTF",
    question: "Who can join competitions on ExoQuest?",
    answer: [
      "Anyone with a verified ExoQuest account can join public open tournaments.",
      "Private collegiate or corporate competitions may require a verified domain, captain invite code, or organizer approval.",
    ],
  },
  {
    id: "gen-3",
    category: "General",
    categoryBadge: "CTF",
    question: "Are competitions free to join?",
    answer: [
      "Most community open events and seasonal qualifiers are completely free to enter.",
      "Sponsored collegiate tournaments or proprietary enterprise hackathons may define custom eligibility rules.",
    ],
  },
  {
    id: "gen-4",
    category: "General",
    categoryBadge: "CTF",
    question: "What happens after a competition ends?",
    answer: [
      "Final standings freeze, first-blood badges are permanently minted to user profiles, and official scoreboards remain archived for historical benchmarking.",
      "Community writeups can be published once the event concludes.",
    ],
  },
  {
    id: "ply-1",
    category: "Players",
    categoryBadge: "PLAYERS",
    question: "How do I register for a competition?",
    answer: [
      "1. Browse upcoming tournaments from the Competitions lobby.",
      "2. Click 'Register' or 'Join Competition'.",
      "3. If the tournament requires a squad, create a team or enter your captain's invite code.",
    ],
  },
  {
    id: "ply-2",
    category: "Players",
    categoryBadge: "PLAYERS",
    question: "How do team creation and invites work?",
    answer: [
      "Inside the competition lobby, click 'Create Team' to register your roster name and generate a private invite code.",
      "Teammates click 'Join Team' and enter your code. Team caps are defined per competition rules.",
    ],
  },
  {
    id: "ply-3",
    category: "Players",
    categoryBadge: "PLAYERS",
    question: "Can I switch teams after the event begins?",
    answer: [
      "No. To preserve competitive integrity and prevent score manipulation, team rosters lock automatically upon your first flag solve or event kickoff.",
    ],
  },
  {
    id: "ply-4",
    category: "Players",
    categoryBadge: "PLAYERS",
    question: "Why was my submitted flag rejected?",
    answer: [
      "Common validation issues:",
      "• Flag formatting mismatch (ensure exact EXOQ{...} prefix and brackets).",
      "• Case sensitivity mismatch.",
      "• Submitting to the wrong challenge or using an expired container token.",
      "• Rate limits (standard 5 attempts per 30s threshold).",
    ],
  },
  {
    id: "ply-5",
    category: "Players",
    categoryBadge: "PLAYERS",
    question: "What if a challenge instance is down during a live match?",
    answer: [
      "Attempt to click 'Reset Instance' in your challenge modal.",
      "If the issue persists across your squad, submit an urgent inquiry through the contact form below or check the live event announcements channel.",
    ],
  },
  {
    id: "org-1",
    category: "Organizers",
    categoryBadge: "ORGANIZERS",
    question: "How can our university or enterprise host a tournament?",
    answer: [
      "ExoQuest provides turnkey tournament hosting with automated cloud autoscaling, dynamic scoreboards, and anti-cheat monitoring.",
      "Contact us through the form below or email support@exoquest.dev to configure custom parameters.",
    ],
  },
  {
    id: "org-2",
    category: "Organizers",
    categoryBadge: "ORGANIZERS",
    question: "What scoring modes are supported?",
    answer: [
      "• Dynamic Decay Scoring: Point values scale down automatically as solve counts increase.",
      "• Static Scoring: Fixed difficulty points.",
      "• First-Blood Scoring: Bonus telemetry and permanent XP for the fastest solvers.",
    ],
  },
  {
    id: "org-3",
    category: "Organizers",
    categoryBadge: "ORGANIZERS",
    question: "How are cheating and flag sharing detected?",
    answer: [
      "ExoQuest monitors concurrent session origins, container anomaly logs, flag sharing signatures, and automated brute-force attempts.",
      "Organizers can disqualify collusion offenders with one click.",
    ],
  },
  {
    id: "org-4",
    category: "Organizers",
    categoryBadge: "ORGANIZERS",
    question: "Can organizers broadcast live announcements?",
    answer: [
      "Yes. The organizer console includes a real-time announcement feed that pushes live push alerts to all active competitor scoreboards instantly.",
    ],
  },
];

const CHECKLIST = [
  "Your ExoQuest username & team name",
  "Competition title or event URL",
  "Challenge name & port (if live instance)",
  "Scoreboard timestamp or error log",
  "Steps to reproduce the anomaly",
];

const CATEGORY_META: { id: FaqCategory; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "All", label: "All Questions", icon: HelpCircle },
  { id: "General", label: "General CTF", icon: ShieldCheck },
  { id: "Players", label: "Player & Team Ops", icon: Trophy },
  { id: "Organizers", label: "Organizer Tools", icon: Users },
];

export default function CompetitionsSupportPage() {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<FaqCategory>("All");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({ "gen-1": true, "ply-1": true });

  // Contact Form State
  const [formUsername, setFormUsername] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPlatformIssue, setFormPlatformIssue] = useState("teams");
  const [formIssueType, setFormIssueType] = useState("bug");
  const [formMessage, setFormMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isProd = process.env.NODE_ENV === "production";
  const landingUrl = (process.env.NEXT_PUBLIC_MAIN_URL || (isProd ? "https://exoquest.dev" : "http://localhost:3000")).replace(/\/$/, "");
  const practicesUrl = (process.env.NEXT_PUBLIC_PRACTICES_URL || (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")).replace(/\/$/, "");
  const writeupsUrl = (process.env.NEXT_PUBLIC_WRITEUPS_URL || (isProd ? "https://writeups.exoquest.dev" : "http://localhost:3003")).replace(/\/$/, "");
  const competitionsUrl = (process.env.NEXT_PUBLIC_COMPETITIONS_URL || (isProd ? "https://competitions.exoquest.dev" : "http://localhost:3002")).replace(/\/$/, "");

  // Smooth scroll to #contact on hash
  useEffect(() => {
    const handleHash = () => {
      if (typeof window === "undefined") return;
      const hash = window.location.hash.replace("#", "");
      if (hash === "contact" || hash === "faq-section") {
        setTimeout(() => {
          const el = document.getElementById(hash);
          if (el) el.scrollIntoView({ behavior: "smooth" });
        }, 80);
      }
    };
    handleHash();
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FAQS.filter((item) => {
      const catMatch = activeCategory === "All" || item.category === activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.some((line) => line.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [search, activeCategory]);

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    filteredFaqs.forEach((f) => {
      all[f.id] = true;
    });
    setOpenIds(all);
  };

  const collapseAll = () => {
    setOpenIds({});
  };

  const handleCategoryCardClick = (title: string) => {
    const t = title.toLowerCase();
    if (t.includes("host") || t.includes("organizer") || t.includes("scoring") || t.includes("anti-cheat") || t.includes("infrastructure")) {
      setActiveCategory("Organizers");
    } else if (t.includes("team") || t.includes("flag") || t.includes("player")) {
      setActiveCategory("Players");
    } else {
      setActiveCategory("General");
    }
    setSearch("");
    document.getElementById("faq-section")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleDispatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formUsername.trim() || !formEmail.trim() || !formMessage.trim()) return;

    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      setFormUsername("");
      setFormEmail("");
      setFormMessage("");
      toast.success("Competitions support inquiry submitted successfully!");
    }, 850);
  };

  return (
    <CyberBackground withGrid={true} withScanlines={true} withVolumetric={true} className="selection:bg-cyan-500/30 selection:text-cyan-200">
      <Navbar />

      <main className="flex-1 pb-20">
        {/* ================================================================= */}
        {/* HERO SECTION WITH ECOSYSTEM TEXT NAV & SEARCH                    */}
        {/* ================================================================= */}
        <section className="relative overflow-hidden border-b border-white/10 pt-20 pb-14 sm:pt-24 sm:pb-20">

          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 text-center">
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white mb-4">
              Competitions &amp; Tournament <span className="text-[#22d3ee]">Support</span>
            </h1>

            <p className="mt-3 mx-auto max-w-2xl text-sm sm:text-base text-gray-400 leading-relaxed mb-8">
              Tournament operations, dynamic decay curves, team invitations, anti-cheat monitoring, and organizer hosting tools.
            </p>

            {/* Search Bar */}
            <div className="mx-auto w-full max-w-2xl">
              <div className="relative flex items-center rounded-xl border border-white/15 bg-white/[0.04] backdrop-blur-md shadow-2xl focus-within:border-cyan-500 transition-all">
                <div className="pl-4 pr-2 text-cyan-400 shrink-0 flex items-center">
                  <Search className="h-5 w-5" />
                </div>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search team invites, live CTF rules, decay scoring, containers, or organizer hosting..."
                  className="w-full bg-transparent py-4 text-sm text-white placeholder:text-gray-500 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="mr-3 rounded-full p-1 text-gray-400 hover:text-white hover:bg-white/10 transition shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="mt-3 flex items-center justify-end px-2 text-xs font-mono text-gray-400">
                <a
                  href="#contact"
                  className="hover:text-cyan-400 transition-colors underline underline-offset-4"
                >
                  Need organizer support? Contact us ↓
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* POPULAR TOPICS: PLAYERS & ORGANIZERS                             */}
        {/* ================================================================= */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 border-b border-white/10">
          <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <p className="text-xs font-mono uppercase tracking-widest text-cyan-400">
                Tournament Hub
              </p>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
                Player &amp; Organizer Topics
              </h2>
            </div>
            <p className="text-xs text-gray-400 font-mono">
              Click any topic to filter tournament questions
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[...PLAYER_TOPICS.slice(0, 4), ...ORGANIZER_TOPICS.slice(0, 4)].map((topic) => (
              <button
                key={topic.title}
                type="button"
                onClick={() => handleCategoryCardClick(topic.title)}
                className="group rounded-xl border border-white/10 bg-white/[0.02] p-4 text-left hover:border-cyan-500/40 hover:bg-cyan-500/[0.05] transition-all"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-white group-hover:text-cyan-300 transition">
                  <span>{topic.title}</span>
                  <ExternalLink className="h-3.5 w-3.5 text-gray-500 group-hover:text-cyan-400 transition" />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-gray-400 line-clamp-2">
                  {topic.desc}
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* ================================================================= */}
        {/* FAQ ACCORDION SECTION                                            */}
        {/* ================================================================= */}
        <section id="faq-section" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-14 border-b border-white/10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 mb-8 border-b border-white/10">
            <div>
              <p className="text-xs font-mono uppercase tracking-widest text-cyan-400">
                Knowledge Base
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-1">
                Frequently Asked <span className="text-[#22d3ee]">Questions</span>
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-gray-400">
                Answers regarding team registration, dynamic decay points, anti-cheat, and tournament hosting.
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center">
              <button
                type="button"
                onClick={expandAll}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-mono text-gray-400 hover:text-white hover:border-cyan-500/40 transition"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-mono text-gray-400 hover:text-white hover:border-cyan-500/40 transition"
              >
                Collapse All
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Category Filter Sidebar */}
            <div className="lg:col-span-4 space-y-2 lg:sticky lg:top-24">
              <div className="px-1 pb-2 text-xs font-mono text-gray-400 flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                <span>FILTER AUDIENCE</span>
              </div>

              <div className="space-y-1.5">
                {CATEGORY_META.map((cat) => {
                  const Icon = cat.icon;
                  const active = activeCategory === cat.id;
                  const count =
                    cat.id === "All"
                      ? FAQS.length
                      : FAQS.filter((f) => f.category === cat.id).length;

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      className={`w-full flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium transition-all ${
                        active
                          ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/40"
                          : "text-gray-400 hover:bg-white/[0.04] hover:text-white border border-transparent"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className={`h-4 w-4 ${active ? "text-cyan-400" : "text-gray-500"}`} />
                        <span>{cat.label}</span>
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded-full border border-white/10 bg-white/[0.02]">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(search || activeCategory !== "All") && (
                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setActiveCategory("All");
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-lg border border-white/10 py-2 text-xs font-mono text-gray-400 hover:text-white hover:border-cyan-500/40 transition"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset all filters
                  </button>
                </div>
              )}
            </div>

            {/* Accordion FAQ List */}
            <div className="lg:col-span-8 space-y-3">
              {filteredFaqs.length === 0 ? (
                /* Smart No-Results State with Recommendations */
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center backdrop-blur-md">
                  <AlertCircle className="mx-auto h-8 w-8 text-cyan-400 mb-3" />
                  <p className="text-base font-semibold text-white">
                    No results found for &ldquo;{search}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-gray-400 max-w-sm mx-auto">
                    We couldn&apos;t find an exact match in competition FAQs. Try clearing your search or explore these recommended topics below:
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setActiveCategory("All");
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-mono text-white hover:border-cyan-500/50 transition"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Search
                  </button>

                  {/* Recommended Questions Section */}
                  <div className="mt-8 text-left border-t border-white/10 pt-5">
                    <p className="text-xs font-mono uppercase tracking-wider text-cyan-400 mb-3 flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5" />
                      Recommended Tournament FAQs
                    </p>
                    <div className="space-y-2">
                      {FAQS.slice(0, 3).map((rec) => (
                        <div
                          key={`rec-${rec.id}`}
                          onClick={() => {
                            setSearch("");
                            setActiveCategory("All");
                            setOpenIds((prev) => ({ ...prev, [rec.id]: true }));
                          }}
                          className="p-3 rounded-xl border border-white/10 bg-white/[0.02] hover:border-cyan-500/40 cursor-pointer transition text-xs flex items-center justify-between"
                        >
                          <span className="font-medium text-white">{rec.question}</span>
                          <span className="text-[10px] font-mono text-cyan-400 ml-2">View Answer →</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                filteredFaqs.map((item) => {
                  const isOpen = !!openIds[item.id];
                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border transition-all duration-200 backdrop-blur-md ${
                        isOpen
                          ? "border-cyan-500/40 bg-cyan-500/[0.05]"
                          : "border-white/10 bg-white/[0.02] hover:border-white/20"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleItem(item.id)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                      >
                        <div className="flex items-center gap-3">
                          <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-mono font-semibold tracking-wider text-cyan-300">
                            {item.categoryBadge}
                          </span>
                          <span className="text-sm sm:text-base font-medium text-white leading-snug">
                            {item.question}
                          </span>
                        </div>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 ${
                            isOpen ? "rotate-180 text-cyan-400" : ""
                          }`}
                        />
                      </button>

                      {isOpen && (
                        <div className="px-5 pb-5 pt-1 text-xs sm:text-sm text-gray-300 space-y-2.5 border-t border-white/5 leading-relaxed font-sans">
                          {item.answer.map((line, idx) => (
                            <p key={idx}>
                              {line.includes("EXOQ{...}") || line.includes("ExoQuest{...}") ? (
                                <>
                                  {line.split("EXOQ{...}")[0]}
                                  <code className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-cyan-300 text-xs">
                                    EXOQ&#123;...&#125;
                                  </code>
                                  {line.split("EXOQ{...}")[1]}
                                </>
                              ) : (
                                line
                              )}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* UNIFIED SUPPORT DISPATCH / CONTACT SECTION (#contact)            */}
        {/* ================================================================= */}
        <section id="contact" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-14">
          <div className="text-center mb-8">
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Contact <span className="text-[#22d3ee]">Us</span>
            </h2>
            <p className="mt-2 text-sm text-gray-400 max-w-xl mx-auto">
              Need organizer access, assistance with dynamic scoring, or urgent tournament adjudication? Submit an inquiry directly to our operations room.
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] backdrop-blur-md overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            {/* Left Column: Direct Info & 3 Socials */}
            <div className="lg:col-span-5 p-7 sm:p-8 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col justify-between">
              <div>
                <h3 className="text-lg font-bold text-white mb-2">Tournament Ops Control</h3>
                <p className="text-xs text-gray-400 mb-6">
                  Our competition marshals and infrastructure engineers monitor active matches in real time.
                </p>

                <div className="space-y-4">
                  <div className="flex items-center gap-3 text-sm text-gray-300">
                    <Mail className="h-5 w-5 text-cyan-400 shrink-0" />
                    <a href="mailto:support@exoquest.dev" className="hover:text-cyan-300 transition">
                      support@exoquest.dev
                    </a>
                  </div>
                  <div className="flex items-center gap-3 text-sm text-gray-300">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-cyan-400 shrink-0"
                    >
                      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span>HQ: Chennai, India</span>
                  </div>
                </div>

                {/* Incident Checklist */}
                <div className="mt-8 pt-6 border-t border-white/10">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-cyan-400 mb-3">
                    Tournament Checklist
                  </h4>
                  <ul className="space-y-2 text-xs text-gray-400">
                    {CHECKLIST.map((item, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Three Social Media Links */}
              <div className="mt-8 pt-6 border-t border-white/10">
                <p className="text-xs font-mono uppercase tracking-wider text-gray-500 mb-3">
                  Connect With Tournament Staff
                </p>
                <div className="flex items-center gap-3">
                  {/* 1. Discord */}
                  <a
                    href="https://discord.com/invite/5SxnhdTUtr"
                    className="p-2.5 rounded-xl border border-white/10 bg-white/[0.03] text-gray-400 hover:text-white hover:border-cyan-500/50 hover:bg-cyan-500/10 transition"
                    aria-label="Discord"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                    </svg>
                  </a>
                  {/* 2. LinkedIn */}
                  <a
                    href="https://www.linkedin.com/company/exo.quest/home/"
                    className="p-2.5 rounded-xl border border-white/10 bg-white/[0.03] text-gray-400 hover:text-white hover:border-cyan-500/50 hover:bg-cyan-500/10 transition"
                    aria-label="LinkedIn"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                      <rect width="4" height="12" x="2" y="9" />
                      <circle cx="4" cy="4" r="2" />
                    </svg>
                  </a>
                  {/* 3. Instagram */}
                  <a
                    href="https://www.instagram.com/exo.quest/"
                    className="p-2.5 rounded-xl border border-white/10 bg-white/[0.03] text-gray-400 hover:text-white hover:border-cyan-500/50 hover:bg-cyan-500/10 transition"
                    aria-label="Instagram"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                    </svg>
                  </a>
                </div>
              </div>
            </div>

            {/* Right Column: Required 5-Field Contact Form */}
            <form onSubmit={handleDispatchSubmit} className="lg:col-span-7 p-7 sm:p-8 space-y-4">
              <div>
                <label htmlFor="c-username" className="block text-xs font-mono text-gray-400 mb-1">
                  1. Your Username or Handle
                </label>
                <input
                  type="text"
                  id="c-username"
                  required
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  placeholder="e.g. Neo or Captain Hunter"
                  className="w-full rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500 focus:outline-none transition"
                />
              </div>

              <div>
                <label htmlFor="c-email" className="block text-xs font-mono text-gray-400 mb-1">
                  2. Registered Email Address
                </label>
                <input
                  type="email"
                  id="c-email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="operator@domain.com"
                  className="w-full rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500 focus:outline-none transition"
                />
              </div>

              <div>
                <label htmlFor="c-platform-issue" className="block text-xs font-mono text-gray-400 mb-1">
                  3. Issue in Present Platform (Competitions)
                </label>
                <select
                  id="c-platform-issue"
                  value={formPlatformIssue}
                  onChange={(e) => setFormPlatformIssue(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0a0e14] px-4 py-3 text-sm text-white focus:border-cyan-500 focus:outline-none transition cursor-pointer"
                >
                  <option value="teams">Team Registration &amp; Invite Codes</option>
                  <option value="scoring">Live Scoreboard &amp; Dynamic Decay Calculation</option>
                  <option value="containers">Challenge Instance &amp; Port Connectivity</option>
                  <option value="anticheat">Anti-Cheat Anomaly / False Positive Disqualification</option>
                  <option value="organizer">Organizer Console &amp; Tournament Setup</option>
                  <option value="other">Other Competition Issue</option>
                </select>
              </div>

              <div>
                <label htmlFor="c-issue-type" className="block text-xs font-mono text-gray-400 mb-1">
                  4. Type of Issue
                </label>
                <select
                  id="c-issue-type"
                  value={formIssueType}
                  onChange={(e) => setFormIssueType(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0a0e14] px-4 py-3 text-sm text-white focus:border-cyan-500 focus:outline-none transition cursor-pointer"
                >
                  <option value="bug">Bug / Technical Anomaly</option>
                  <option value="team">Team / Account Restriction</option>
                  <option value="organizer-request">Enterprise / Collegiate Tournament Request</option>
                  <option value="fairplay">Fair Play / Collusion Report</option>
                  <option value="general">General Tournament Assistance</option>
                </select>
              </div>

              <div>
                <label htmlFor="c-message" className="block text-xs font-mono text-gray-400 mb-1">
                  5. Message Box
                </label>
                <textarea
                  id="c-message"
                  required
                  rows={4}
                  value={formMessage}
                  onChange={(e) => setFormMessage(e.target.value)}
                  placeholder="Detail the issue, event code, team roster, or steps to reproduce..."
                  className="w-full rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 text-sm text-white placeholder:text-gray-500 focus:border-cyan-500 focus:outline-none transition"
                />
              </div>

              {/* Submit button with Flying Send Icon Animation & No Shining Glare */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-fit flex items-center justify-center gap-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 px-6 py-3 text-sm font-semibold text-black disabled:opacity-60 transition-all overflow-hidden relative"
              >
                <motion.span
                  animate={
                    isSubmitting
                      ? {
                          x: [0, -4, 45],
                          y: [0, 3, -45],
                          rotate: [0, -15, 45],
                          opacity: [1, 1, 0],
                          scale: [1, 1.1, 0.4],
                        }
                      : { x: 0, y: 0, rotate: 0, opacity: 1, scale: 1 }
                  }
                  transition={{
                    duration: 0.65,
                    ease: [0.25, 1, 0.5, 1],
                  }}
                  className="inline-flex items-center justify-center shrink-0"
                >
                  <Send className="h-4 w-4" />
                </motion.span>
                <span>{isSubmitting ? "Submitting..." : "Submit"}</span>
              </button>
            </form>
          </div>
        </section>
      </main>

      <Footer />
    </CyberBackground>
  );
}
