"use client";

import { Layers, Lock, Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/Button";
import { Badge } from "@/shared/components/ui/Badge";
import { EmptyState, SectionHeader } from "@/shared/components/ui/States";

interface WavesTabProps {
  waves: any[];
  plan?: string;
  maxWaves: number;
  limitReached: boolean;
  isReleasingWave: string | null;
  onSchedule: () => void;
  onUpgrade: () => void;
  onRelease: (waveId: string, waveName: string) => void;
  onDelete: (waveId: string) => void;
  canManage?: boolean;
}

export function WavesTab({ waves, plan, maxWaves, limitReached, isReleasingWave, onSchedule, onUpgrade, onRelease, onDelete, canManage = true }: WavesTabProps) {
  const limitLabel = maxWaves === Infinity ? "no limit" : `${maxWaves} allowed`;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Waves"
        description={
          <>
            Release challenges in timed batches during the event.{" "}
            <span className={limitReached ? "text-bad" : "text-fg-3"}>
              <span className="font-mono tabular-nums">{waves.length}</span> scheduled · {limitLabel} on the {plan || "current"} plan
            </span>
          </>
        }
        actions={
          canManage ? (
            limitReached ? (
              <Button variant="secondary" onClick={onUpgrade} leftIcon={<Lock size={14} aria-hidden="true" />}>
                Wave limit reached
              </Button>
            ) : (
              <Button onClick={onSchedule} leftIcon={<Plus size={16} aria-hidden="true" />}>
                Schedule wave
              </Button>
            )
          ) : undefined
        }
      />

      {waves.length === 0 ? (
        <EmptyState
          icon={<Layers size={20} aria-hidden="true" />}
          title="No waves scheduled"
          body="Without waves, every published challenge opens when the competition starts."
        />
      ) : (
        <ol className="overflow-hidden rounded-lg border border-line bg-surface">
          {waves.map((w, i) => (
            <li key={w.id} className="flex flex-col gap-3 border-t border-line px-4 py-3.5 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 font-mono text-xs tabular-nums text-fg-3">{String(i + 1).padStart(2, "0")}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">{w.name}</p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-fg-2">{new Date(w.publishAt).toLocaleString()}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 pl-7 sm:pl-0">
                <Badge tone={w.published ? "ok" : "warn"}>{w.published ? "Released" : "Scheduled"}</Badge>
                {canManage && !w.published && (
                  <Button variant="secondary" size="sm" onClick={() => onRelease(w.id, w.name)} disabled={isReleasingWave === w.id} isLoading={isReleasingWave === w.id}>
                    {isReleasingWave === w.id ? "Releasing…" : "Release now"}
                  </Button>
                )}
                {canManage && (
                  <button
                    type="button"
                    onClick={() => onDelete(w.id)}
                    aria-label={`Delete wave ${w.name}`}
                    title="Delete wave"
                    className="inline-flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-bad/10 hover:text-bad"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
