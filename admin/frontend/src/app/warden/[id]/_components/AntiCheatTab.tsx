"use client";

import { Lock, ShieldCheck } from "lucide-react";
import { Button } from "@/shared/components/ui/Button";
import { EmptyState, SectionHeader } from "@/shared/components/ui/States";
import { Table, TBody, THead, Td, Th, Tr } from "@/shared/components/ui/Table";

interface AntiCheatTabProps {
  locked: boolean;
  cheatLogs: any[];
  onUpgrade: () => void;
}

export function AntiCheatTab({ locked, cheatLogs, onUpgrade }: AntiCheatTabProps) {
  if (locked) {
    return (
      <div className="space-y-4">
        <SectionHeader title="Anti-cheat" />
        <EmptyState
          icon={<Lock size={20} aria-hidden="true" />}
          title="Anti-cheat is included in Pro and Enterprise"
          body="Flag-sharing detection, submission-rate anomalies, duplicate IP tracking and suspicious-solve alerts."
          action={<Button onClick={onUpgrade}>See what Pro includes</Button>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHeader title="Anti-cheat" description="Suspicious submissions: shared flags, duplicate attempts and unusual submission rates." />

      {cheatLogs.length === 0 ? (
        <EmptyState icon={<ShieldCheck size={20} aria-hidden="true" />} title="Nothing suspicious so far" body="Alerts appear here as soon as a submission looks unusual." />
      ) : (
        <Table>
          <caption className="sr-only">Anti-cheat alerts</caption>
          <THead>
            <tr>
              <Th>Time</Th>
              <Th>User or team</Th>
              <Th>Challenge</Th>
              <Th>Reason</Th>
              <Th>Submitted flag</Th>
            </tr>
          </THead>
          <TBody>
            {cheatLogs.map((log) => (
              <Tr key={log._id || log.id}>
                <Td primary className="whitespace-nowrap font-mono text-label tabular-nums text-fg">
                  {new Date(log.createdAt).toLocaleTimeString()}
                </Td>
                <Td label="User or team" className="font-mono text-label">
                  {log.userId || log.teamId}
                </Td>
                <Td label="Challenge" className="font-mono text-label">
                  {log.challengeId}
                </Td>
                <Td label="Reason" className="text-fg">
                  {log.reason || "Duplicate flag pattern"}
                </Td>
                <Td label="Submitted flag" className="max-w-[16rem] truncate font-mono text-xs">
                  {log.flag || "—"}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
