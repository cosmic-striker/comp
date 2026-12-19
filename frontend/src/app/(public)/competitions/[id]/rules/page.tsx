"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Check, X } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { Footer } from "@/shared/components/layout/Footer";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { CompetitionNav } from "@/shared/components/competitions/public/CompetitionNav";
import { MarkdownView } from "@/shared/components/ui/MarkdownView";
import { useCompetitionSocket } from "@/shared/modules/competitions/useCompetitionSocket";
import type { CompetitionDetail } from "@/shared/components/competitions/types";

export default function CompetitionRulesPage() {
  const params = useParams() as { id: string };
  const id = params?.id;
  const [comp, setComp] = useState<CompetitionDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      const { data } = await apiClient.get<CompetitionDetail>(`/api/competitions/${id}`);
      setComp(data);
    } catch {
      console.error("Failed to fetch competition");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Live-update rules/title if an admin edits while a player is viewing
  useCompetitionSocket(id || null, {
    onUpdate: (u) => {
      setComp((prev) => (prev ? ({ ...prev, ...u } as CompetitionDetail) : prev));
    },
  });

  if (loading) {
    return (
      <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
        <div className="mx-auto w-full max-w-4xl flex-1 space-y-4 px-4 pt-10" role="status" aria-label="Loading rules">
          <div className="h-8 w-48 animate-pulse rounded-md bg-white/5" />
          <div className="h-40 animate-pulse rounded-lg bg-white/[0.04]" />
        </div>
      </CyberBackground>
    );
  }

  if (!comp) {
    return (
      <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center" role="alert">
          <p className="text-base font-semibold text-white">Competition not found</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setLoading(true); void fetchData(); }} className="h-10 cursor-pointer rounded-md border border-white/10 px-4 text-sm font-medium text-slate-200 hover:border-white/25">Try again</button>
            <Link href="/competitions" className="flex h-10 items-center rounded-md bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500">All competitions</Link>
          </div>
        </div>
      </CyberBackground>
    );
  }

  const hasRules = comp.rules && comp.rules.trim().length > 0;
  const permitted = [
    "Exploit the designated challenge targets and endpoints",
    "Collaborate inside your registered team",
    "Run automated scanners against challenge instances only",
  ];
  const prohibited = [
    "Attack the platform infrastructure or competition services",
    "Share flags, solutions or clues between teams",
    "Run denial-of-service attacks against instance ports",
  ];

  return (
    <CyberBackground className="flex min-h-screen flex-col bg-[#07080b] text-white">
      <CompetitionNav
        competitionId={comp.id}
        competitionTitle={comp.title}
        teamBased={comp.teamBased}
        type={comp.competitionType || (comp.teamBased ? "team" : "individual")}
      />

      <div className="relative z-10 mx-auto w-full max-w-4xl flex-1 space-y-10 px-4 pb-24 pt-8 sm:px-6">
        <header className="border-b border-white/[0.08] pb-6">
          <h1 className="text-2xl font-semibold text-white sm:text-3xl">Rules</h1>
          <p className="mt-1 text-sm text-slate-400">Read these before you start. Breaking them can get you disqualified.</p>
        </header>

        <section aria-label="General conduct" className="grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2">
          <div>
            <h2 className="mb-3 text-sm font-semibold text-white">Allowed</h2>
            <ul className="space-y-2.5 text-sm text-slate-300">
              {permitted.map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <Check size={15} className="mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-semibold text-white">Not allowed</h2>
            <ul className="space-y-2.5 text-sm text-slate-300">
              {prohibited.map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <X size={15} className="mt-0.5 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-label="Organizer rules">
          <h2 className="mb-3 text-lg font-semibold text-white">Rules from the organizer</h2>
          {hasRules ? (
            <div className="prose prose-invert max-w-[72ch] text-[15px] leading-relaxed text-slate-300 prose-headings:font-semibold prose-headings:text-white prose-a:text-blue-400">
              <MarkdownView source={comp.rules || ""} />
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              The organizer has not added extra rules. The general conduct rules above apply.
            </p>
          )}
        </section>
      </div>

      <Footer />
    </CyberBackground>
  );
}
