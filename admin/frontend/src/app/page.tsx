"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { PageFrame } from "@/shared/components/layout/PageFrame";
import { getStoredAdminToken, useAuthStore } from "@/shared/modules/auth/authStore";
import { Container } from "@/shared/components/layout/Container";
import { buttonClasses } from "@/shared/components/ui/Button";
import { Badge, humanize, toneFor } from "@/shared/components/ui/Badge";
import { EmptyState, InlineAlert, PageHeader, Skeleton } from "@/shared/components/ui/States";
import { Table, TBody, THead, Td, Th, Tr } from "@/shared/components/ui/Table";
import { IS_PLATFORM_ADMIN_SURFACE } from "@/shared/lib/consoleSurface";
import { PlatformAdminDashboard } from "@/app/platform-admin/PlatformAdminDashboard";

export default function ConsoleHomePage() {
  return IS_PLATFORM_ADMIN_SURFACE ? <PlatformAdminDashboard /> : <WardenDashboard />;
}

function WardenDashboard() {
  const router = useRouter();
  const { isAuthenticated, isAuthInitialized } = useAuthStore();
  const [competitions, setCompetitions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const arenaUrl =
    process.env.NEXT_PUBLIC_COMPETITION_ARENA_URL || "http://localhost:3002";

  useEffect(() => {
    if (!isAuthInitialized) return;
    if (!isAuthenticated) {
      const hasToken =
        typeof window !== "undefined" && Boolean(getStoredAdminToken());
      if (!hasToken) {
        router.push("/auth/organizer-login?returnTo=%2F");
      }
      return;
    }

    let cancelled = false;
    async function loadMyCompetitions() {
      try {
        setLoading(true);
        setError(null);
        const res = await apiClient.get("/api/warden/my-competitions");
        if (!cancelled) {
          setCompetitions(res.data || []);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err.message || "Failed to load managed competitions");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    loadMyCompetitions();
    return () => {
      cancelled = true;
    };
  }, [isAuthInitialized, isAuthenticated, router]);

  const formatDate = (iso?: string) =>
    iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

  return (
    <PageFrame>
      <Navbar />

      <main className="flex-1 py-8 sm:py-10">
        <Container className="space-y-6">
          <PageHeader
            title="Competitions"
            description="Competitions you organize or help run as staff. Open one to manage its challenges, waves, staff and settings."
            actions={
              <a href={`${arenaUrl}/host`} className={buttonClasses("primary")}>
                <Plus size={16} aria-hidden="true" />
                Host a competition
              </a>
            }
          />

          {loading ? (
            <div aria-busy="true" aria-label="Loading competitions" className="overflow-hidden rounded-lg border border-line bg-surface">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-6 border-t border-line px-4 py-4 first:border-t-0">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-56 max-w-full" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                  <Skeleton className="hidden h-5 w-16 md:block" />
                  <Skeleton className="hidden h-4 w-24 md:block" />
                  <Skeleton className="h-8 w-28" />
                </div>
              ))}
            </div>
          ) : error ? (
            <InlineAlert
              tone="bad"
              live
              title="Couldn’t load your competitions"
              action={
                <button type="button" onClick={() => window.location.reload()} className={buttonClasses("secondary", "sm")}>
                  Try again
                </button>
              }
            >
              {error}
            </InlineAlert>
          ) : competitions.length === 0 ? (
            <EmptyState
              title="No competitions yet"
              body="Request a competition to get started. Competitions where you’re assigned as staff also appear here."
              action={
                <a href={`${arenaUrl}/host`} className={buttonClasses("primary")}>
                  Host a competition
                </a>
              }
            />
          ) : (
            <Table>
              <caption className="sr-only">Your competitions</caption>
              <THead>
                <tr>
                  <Th>Competition</Th>
                  <Th>Status</Th>
                  <Th className="md:max-lg:hidden">Plan</Th>
                  <Th className="md:max-xl:hidden">Starts</Th>
                  <Th align="right">Challenges</Th>
                  <Th align="right">Teams</Th>
                  <Th align="right">Waves</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </THead>
              <TBody>
                {competitions.map((comp) => {
                  const compId = comp.id || comp._id;
                  return (
                    <Tr key={compId}>
                      <Td primary className="max-w-[22rem] md:max-lg:max-w-[15rem]">
                        <Link href={`/warden/${compId}`} className="-my-2 block truncate py-2 font-medium text-fg hover:text-signal" title={comp.title}>
                          {comp.title}
                        </Link>
                        <span className="mt-0.5 block truncate font-mono text-xs text-fg-3">{comp.slug || compId}</span>
                      </Td>
                      <Td label="Status">
                        <Badge tone={toneFor(comp.status || "upcoming")} dot={comp.status === "active"}>
                          {humanize(comp.status || "upcoming")}
                        </Badge>
                      </Td>
                      <Td label="Plan" className="capitalize md:max-lg:hidden">
                        {comp.plan || "standard"}
                      </Td>
                      <Td label="Starts" className="md:max-xl:hidden whitespace-nowrap font-mono text-label tabular-nums">
                        {formatDate(comp.startTime)}
                      </Td>
                      <Td label="Challenges" align="right" className="font-mono tabular-nums text-fg">
                        {comp.challengesCount || 0}
                      </Td>
                      <Td label="Teams" align="right" className="font-mono tabular-nums text-fg">
                        {comp.teamsCount || 0}
                      </Td>
                      <Td label="Waves" align="right" className="font-mono tabular-nums text-fg">
                        {comp.wavesCount || 1}
                      </Td>
                      <Td align="right" className="max-md:mt-2 max-md:justify-end">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/warden/${compId}`} className={buttonClasses("secondary", "sm")}>
                            Open console
                          </Link>
                          <a
                            href={`${arenaUrl}/competitions/${compId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`View ${comp.title} in the public arena (opens in a new tab)`}
                            title="View in public arena"
                            className={buttonClasses("ghost", "icon-sm")}
                          >
                            <ExternalLink size={14} aria-hidden="true" />
                          </a>
                        </div>
                      </Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          )}
        </Container>
      </main>

      <Footer />
    </PageFrame>
  );
}
