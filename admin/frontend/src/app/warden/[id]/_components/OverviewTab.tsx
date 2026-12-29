"use client";

import { ChevronRight, Flag, Layers, Radio, Settings } from "lucide-react";
import { Panel, PanelBody, PanelHeader } from "@/shared/components/ui/Card";
import { Badge, humanize, toneFor } from "@/shared/components/ui/Badge";
import { KeyValue, StatStrip } from "@/shared/components/ui/States";

interface OverviewTabProps {
  comp: any;
  stats: {
    totalChallenges: number;
    totalSolves: number;
    totalWaves: number;
    totalTeams: number;
    totalParticipants: number;
    antiCheatAlerts: number;
  };
  onCreateChallenge: () => void;
  onScheduleWave: () => void;
  onOpenAnnouncements: () => void;
  onOpenSettings: () => void;
  canManage?: boolean;
}

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString() : "—");

export function OverviewTab({ comp, stats, onCreateChallenge, onScheduleWave, onOpenAnnouncements, onOpenSettings, canManage = true }: OverviewTabProps) {
  const actions = [
    { label: "Create a challenge", hint: "Flag, points, hints and files", icon: Flag, onClick: onCreateChallenge },
    { label: "Schedule a wave", hint: "Release challenges in timed batches", icon: Layers, onClick: onScheduleWave },
    { label: "Send an announcement", hint: "Message every player", icon: Radio, onClick: onOpenAnnouncements },
    { label: "Edit settings", hint: "Schedule, scoring and visibility", icon: Settings, onClick: onOpenSettings },
  ];

  return (
    <div className="space-y-6">
      <StatStrip
        items={[
          { label: "Challenges", value: stats.totalChallenges },
          { label: "Solves", value: stats.totalSolves },
          { label: "Teams", value: stats.totalTeams },
          { label: "Players", value: stats.totalParticipants },
          { label: "Waves", value: stats.totalWaves },
          { label: "Cheat alerts", value: stats.antiCheatAlerts, tone: stats.antiCheatAlerts > 0 ? "bad" : undefined },
        ]}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Schedule" />
          <PanelBody>
            <KeyValue
              items={[
                { label: "Starts", value: fmt(comp.startTime), mono: true },
                { label: "Ends", value: fmt(comp.endTime), mono: true },
                {
                  label: "Scoreboard",
                  value: comp.scoreboardFrozen ? <Badge tone="warn">Frozen</Badge> : <span className="text-fg-2">Live</span>,
                },
                {
                  label: "Publishing",
                  value: <Badge tone={toneFor(comp.publishedStatus || "draft")}>{humanize(comp.publishedStatus || "draft")}</Badge>,
                },
              ]}
            />
          </PanelBody>
        </Panel>

        {canManage && (
        <Panel>
          <PanelHeader title="Common tasks" />
          <ul className="divide-y divide-line">
            {actions.map((a) => {
              const Icon = a.icon;
              return (
                <li key={a.label}>
                  <button
                    type="button"
                    onClick={a.onClick}
                    className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal"
                  >
                    <Icon size={16} aria-hidden="true" className="shrink-0 text-fg-3 group-hover:text-signal" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-fg">{a.label}</span>
                      <span className="block text-xs text-fg-3">{a.hint}</span>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-fg-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
        )}
      </div>
    </div>
  );
}
