"use client";

import type { CompetitionAnnouncement } from "@/shared/components/competitions/types";

export interface CompetitionAnnouncementsProps {
  announcements: CompetitionAnnouncement[];
}

function getRelativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Date.now() - t;
  if (diff < 0) return "just now";
  const s = Math.floor(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  if (h < 48) return "Yesterday";
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(t).toLocaleDateString();
}

export function CompetitionAnnouncements({
  announcements,
}: CompetitionAnnouncementsProps) {
  if (!announcements || announcements.length === 0) return null;

  return (
    <section aria-label="Announcements">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-white">
        Announcements
        <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-xs font-medium text-slate-400">{announcements.length}</span>
      </h2>
      <ol className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#0d1017]">
        {announcements.map((a) => (
          <li key={a.id} className="p-5">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-sm font-semibold text-white">{a.title}</h3>
              {a.createdAt && (
                <time dateTime={a.createdAt} title={new Date(a.createdAt).toLocaleString()} className="shrink-0 text-xs text-slate-500">
                  {getRelativeTime(a.createdAt)}
                </time>
              )}
            </div>
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{a.body}</p>
            {a.createdBy && <p className="mt-2 text-xs text-slate-500">Posted by {a.createdBy}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
