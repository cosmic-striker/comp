"use client";

import { FormEvent } from "react";
import { Send } from "lucide-react";
import { Button } from "@/shared/components/ui/Button";
import { Badge } from "@/shared/components/ui/Badge";
import { Panel, PanelHeader } from "@/shared/components/ui/Card";
import { Field } from "@/shared/components/ui/Field";
import { Input, Textarea } from "@/shared/components/ui/Input";
import { SectionHeader } from "@/shared/components/ui/States";
import { cn } from "@/shared/lib/cn";

type AnnType = "toast" | "alert" | "background";

interface AnnouncementsTabProps {
  annTitle: string;
  setAnnTitle: (v: string) => void;
  annMessage: string;
  setAnnMessage: (v: string) => void;
  annType: AnnType;
  setAnnType: (v: AnnType) => void;
  onSubmit: (e: FormEvent) => void;
  announcements: any[];
  canManage?: boolean;
}

const STYLES: Array<{ id: AnnType; label: string; desc: string }> = [
  { id: "toast", label: "Toast", desc: "Short pop-up in the corner" },
  { id: "alert", label: "Alert", desc: "Urgent dialog players must dismiss" },
  { id: "background", label: "Background", desc: "Quiet entry in the news feed" },
];

export function AnnouncementsTab({ annTitle, setAnnTitle, annMessage, setAnnMessage, annType, setAnnType, onSubmit, announcements, canManage = true }: AnnouncementsTabProps) {
  return (
    <div className="space-y-4">
      <SectionHeader title="Announcements" description="Send a message to every player in the competition." />

      <div className={canManage ? "grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : "grid grid-cols-[minmax(0,1fr)] gap-6"}>
        {canManage && (
        <Panel>
          <PanelHeader title="New announcement" />
          <form onSubmit={onSubmit} className="space-y-4 px-4 py-4 sm:px-5">
            <Field label="Title" required>
              <Input type="text" required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="e.g. Hint 1 Released for Binary Exploitation" />
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-label font-medium text-fg">How players see it</legend>
              <div role="radiogroup" aria-label="Announcement style" className="grid gap-2 sm:grid-cols-3">
                {STYLES.map((s) => {
                  const selected = annType === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setAnnType(s.id)}
                      className={cn(
                        "flex flex-col items-start rounded-md border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                        selected ? "border-signal bg-signal/[0.06]" : "border-line-strong bg-canvas hover:border-fg-3/60"
                      )}
                    >
                      <span className="text-sm font-medium text-fg">{s.label}</span>
                      <span className="mt-0.5 text-xs leading-snug text-fg-2">{s.desc}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <Field label="Message" required>
              <Textarea rows={4} required value={annMessage} onChange={(e) => setAnnMessage(e.target.value)} placeholder="Type broadcast message..." />
            </Field>

            <div className="flex justify-end">
              <Button type="submit" leftIcon={<Send size={14} aria-hidden="true" />}>
                Send announcement
              </Button>
            </div>
          </form>
        </Panel>
        )}

        <Panel>
          <PanelHeader title="Sent" description={announcements.length ? `${announcements.length} so far` : undefined} />
          {announcements.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-fg-3">Nothing sent yet.</p>
          ) : (
            <ul className="max-h-[520px] divide-y divide-line overflow-y-auto">
              {announcements.map((a, idx) => (
                <li key={idx} className="px-4 py-3.5 sm:px-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-fg">{a.title}</span>
                      <Badge tone={a.type === "alert" ? "warn" : "neutral"}>{a.type === "alert" ? "Alert" : a.type === "background" ? "Background" : "Toast"}</Badge>
                    </div>
                    <time className="shrink-0 font-mono text-xs tabular-nums text-fg-3">{new Date(a.createdAt).toLocaleTimeString()}</time>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-fg-2">{a.message || a.content}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
