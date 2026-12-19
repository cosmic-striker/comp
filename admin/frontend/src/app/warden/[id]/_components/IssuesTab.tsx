"use client";

import { CheckCircle2, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/Button";
import { Badge, BadgeTone, humanize } from "@/shared/components/ui/Badge";
import { Input, Select } from "@/shared/components/ui/Input";
import { SegmentedControl } from "@/shared/components/ui/Tabs";
import { EmptyState, SectionHeader } from "@/shared/components/ui/States";
import { cn } from "@/shared/lib/cn";

interface IssuesTabProps {
  /** Issues already filtered by the page. */
  filteredIssues: any[];
  issueStatusFilter: string;
  setIssueStatusFilter: (v: string) => void;
  issueCategoryFilter: string;
  setIssueCategoryFilter: (v: string) => void;
  issuesLoading: boolean;
  onRefresh: () => void;
  onReport: () => void;
  resolvingIssueId: string | null;
  onStartResolve: (issueId: string) => void;
  onCancelResolve: () => void;
  resolutionText: string;
  setResolutionText: (v: string) => void;
  onUpdateStatus: (issueId: string, status: string, resolution?: string) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  challenge_glitch: "Challenge bug",
  suspected_cheating: "Suspected cheating",
  platform_error: "Platform error",
  dispute: "Scoreboard or flag dispute",
  other: "Other",
};

const severityTone = (s?: string): BadgeTone => (s === "critical" || s === "high" ? "bad" : s === "medium" ? "warn" : "neutral");
const statusTone = (s?: string): BadgeTone => (s === "resolved" ? "ok" : s === "investigating" ? "signal" : "warn");

export function IssuesTab(props: IssuesTabProps) {
  const {
    filteredIssues,
    issueStatusFilter,
    setIssueStatusFilter,
    issueCategoryFilter,
    setIssueCategoryFilter,
    issuesLoading,
    onRefresh,
    onReport,
    resolvingIssueId,
    onStartResolve,
    onCancelResolve,
    resolutionText,
    setResolutionText,
    onUpdateStatus,
  } = props;
  const filtersActive = issueStatusFilter !== "all" || issueCategoryFilter !== "all";

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Issues"
        description="Challenge bugs, suspected cheating and disputes reported by staff."
        actions={
          <>
            <Button variant="ghost" onClick={onRefresh} disabled={issuesLoading} leftIcon={<RefreshCw size={14} aria-hidden="true" className={issuesLoading ? "animate-spin" : ""} />}>
              Refresh
            </Button>
            <Button onClick={onReport} leftIcon={<Plus size={16} aria-hidden="true" />}>
              Report issue
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl
          ariaLabel="Filter by status"
          value={issueStatusFilter}
          onChange={(v) => setIssueStatusFilter(v)}
          options={["all", "open", "investigating", "resolved"].map((s) => ({ value: s, label: s === "all" ? "All" : humanize(s) }))}
        />
        <div className="w-full sm:w-60">
          <Select aria-label="Filter by category" value={issueCategoryFilter} onChange={(e) => setIssueCategoryFilter(e.target.value)}>
            {["all", "challenge_glitch", "suspected_cheating", "platform_error", "dispute", "other"].map((c) => (
              <option key={c} value={c}>
                {c === "all" ? "All categories" : CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {filteredIssues.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 size={20} aria-hidden="true" />}
          title={filtersActive ? "No issues match these filters" : "No open issues"}
          body={filtersActive ? "Change the status or category filter to see more." : "Reports from staff appear here."}
        />
      ) : (
        <ul className="overflow-hidden rounded-lg border border-line bg-surface">
          {filteredIssues.map((iss) => {
            const id = iss.id || iss._id;
            const isResolved = iss.status === "resolved";
            const isInvestigating = iss.status === "investigating";
            const isCritical = iss.severity === "critical";
            return (
              <li key={id} className={cn("border-t border-line px-4 py-4 first:border-t-0 sm:px-5", isCritical && !isResolved && "bg-bad/[0.04]")}>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={statusTone(iss.status)}>{humanize(iss.status || "open")}</Badge>
                      <Badge tone={severityTone(iss.severity)}>{humanize(iss.severity || "medium")}</Badge>
                      <span className="text-xs text-fg-3">{CATEGORY_LABELS[iss.category] || humanize(iss.category) || "Incident"}</span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-fg">{iss.title}</h3>
                  </div>
                  <time className="shrink-0 font-mono text-xs tabular-nums text-fg-3">{new Date(iss.createdAt || Date.now()).toLocaleString()}</time>
                </div>

                <p className="mt-1.5 max-w-[72ch] text-sm leading-relaxed text-fg-2">{iss.description}</p>

                {iss.resolution && (
                  <div className="mt-3 rounded-md border border-ok/25 bg-ok/[0.05] px-3 py-2 text-sm">
                    <p className="text-xs text-fg-3">Resolution by @{iss.resolvedBy || "staff"}</p>
                    <p className="mt-0.5 text-fg-2">{iss.resolution}</p>
                  </div>
                )}

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-fg-3">
                    Reported by <span className="font-mono text-fg-2">@{iss.reportedBy || "moderator"}</span> · {humanize(iss.role || "moderator")}
                  </p>

                  {!isResolved && (
                    <div className="flex flex-wrap items-center gap-2">
                      {resolvingIssueId === id ? (
                        <>
                          <Input
                            type="text"
                            aria-label={`Resolution notes for ${iss.title}`}
                            placeholder="Resolution notes..."
                            value={resolutionText}
                            onChange={(e) => setResolutionText(e.target.value)}
                            className="sm:w-64"
                            autoFocus
                          />
                          <Button size="sm" onClick={() => onUpdateStatus(id, "resolved", resolutionText)}>
                            Mark resolved
                          </Button>
                          <Button size="sm" variant="ghost" onClick={onCancelResolve}>
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          {!isInvestigating && (
                            <Button size="sm" variant="ghost" onClick={() => onUpdateStatus(id, "investigating")}>
                              Mark investigating
                            </Button>
                          )}
                          <Button size="sm" variant="secondary" onClick={() => onStartResolve(id)}>
                            Resolve
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
