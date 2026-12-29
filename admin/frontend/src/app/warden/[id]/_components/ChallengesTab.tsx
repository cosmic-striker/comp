"use client";

import { useState } from "react";
import { Edit3, Eye, EyeOff, Flag, Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/Button";
import { Badge } from "@/shared/components/ui/Badge";
import { EmptyState, SectionHeader } from "@/shared/components/ui/States";
import { Table, TBody, THead, Td, Th, Tr } from "@/shared/components/ui/Table";

interface ChallengesTabProps {
  challenges: any[];
  onAdd: () => void;
  onEdit: (challenge: any) => void;
  onDelete: (challengeId: string) => void;
  canManage?: boolean;
}

const difficultyTone = (d?: string) => {
  const v = String(d || "").toLowerCase();
  if (v === "easy") return "ok" as const;
  if (v === "medium") return "warn" as const;
  if (v === "hard" || v === "insane") return "bad" as const;
  return "neutral" as const;
};

export function ChallengesTab({ challenges, onAdd, onEdit, onDelete, canManage = true }: ChallengesTabProps) {
  // Display-only: flags are masked until a staff member chooses to reveal them.
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setRevealed((r) => ({ ...r, [id]: !r[id] }));

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Challenges"
        description="Create, edit and remove the challenges in this competition."
        actions={
          canManage ? (
            <Button onClick={onAdd} leftIcon={<Plus size={16} aria-hidden="true" />}>
              Add challenge
            </Button>
          ) : undefined
        }
      />

      {challenges.length === 0 ? (
        <EmptyState
          icon={<Flag size={20} aria-hidden="true" />}
          title="No challenges yet"
          body="Add the first challenge to make it available in the arena."
        />
      ) : (
        <Table>
          <caption className="sr-only">Challenges</caption>
          <THead>
            <tr>
              <Th>Challenge</Th>
              <Th>Category</Th>
              <Th>Difficulty</Th>
              <Th align="right">Points</Th>
              <Th align="right">Solves</Th>
              <Th>Flag</Th>
              {canManage && (
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              )}
            </tr>
          </THead>
          <TBody>
            {challenges.map((c) => {
              const shown = !!revealed[c.id];
              return (
                <Tr key={c.id}>
                  <Td primary className="max-w-[18rem]">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 md:max-w-[13rem] xl:max-w-[18rem]">
                      <span className="truncate font-medium text-fg" title={c.title}>
                        {c.title}
                      </span>
                      {c.hasInstance && <Badge tone="signal">Docker</Badge>}
                      {c.active === false && <Badge>Inactive</Badge>}
                    </div>
                    {c.author && <span className="mt-0.5 block truncate text-xs text-fg-3">by {c.author}</span>}
                  </Td>
                  <Td label="Category">{c.category}</Td>
                  <Td label="Difficulty">{c.difficulty ? <Badge tone={difficultyTone(c.difficulty)}>{c.difficulty}</Badge> : <span className="text-fg-3">—</span>}</Td>
                  <Td label="Points" align="right" className="font-mono tabular-nums text-fg">
                    {c.points}
                  </Td>
                  <Td label="Solves" align="right" className="font-mono tabular-nums">
                    {c.solvesCount || 0}
                  </Td>
                  <Td label="Flag" className="max-w-[16rem]">
                    <div className="flex min-w-0 items-center gap-1 max-md:justify-end md:max-w-[9rem] xl:max-w-[16rem]">
                      <code className="truncate font-mono text-xs text-fg-2" aria-label={shown ? undefined : "Flag hidden"}>
                        {shown ? c.flag : "••••••••••••"}
                      </code>
                      <button
                        type="button"
                        onClick={() => toggle(c.id)}
                        aria-label={shown ? `Hide flag for ${c.title}` : `Show flag for ${c.title}`}
                        aria-pressed={shown}
                        title={shown ? "Hide flag" : "Show flag"}
                        className="inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-highlight hover:text-fg"
                      >
                        {shown ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                      </button>
                    </div>
                  </Td>
                  {canManage && (
                    <Td align="right" className="max-md:mt-1 max-md:justify-end">
                      <div className="flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={() => onEdit(c)}
                          aria-label={`Edit ${c.title}`}
                          title="Edit challenge"
                          className="inline-flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-highlight hover:text-fg"
                        >
                          <Edit3 size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(c.id)}
                          aria-label={`Delete ${c.title}`}
                          title="Delete challenge"
                          className="inline-flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-bad/10 hover:text-bad"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </Td>
                  )}
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}
    </div>
  );
}
