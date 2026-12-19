"use client";

import { Lock, Plus } from "lucide-react";
import { Button } from "@/shared/components/ui/Button";
import { Badge } from "@/shared/components/ui/Badge";
import { SectionHeader } from "@/shared/components/ui/States";
import { Table, TBody, THead, Td, Th, Tr } from "@/shared/components/ui/Table";

interface StaffTabProps {
  ownerEmail: string;
  staffList: any[];
  isOrganizer: boolean;
  onAssign: () => void;
  onRemove: (memberId: string, memberEmail: string) => void;
}

export function StaffTab({ ownerEmail, staffList, isOrganizer, onAssign, onRemove }: StaffTabProps) {
  return (
    <div className="space-y-4">
      <SectionHeader
        title="Staff"
        description="People who can run this competition: wardens manage challenges, waves and announcements; moderators handle anti-cheat and support."
        actions={
          isOrganizer ? (
            <Button onClick={onAssign} leftIcon={<Plus size={16} aria-hidden="true" />}>
              Add staff member
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-sm text-fg-3">
              <Lock size={13} aria-hidden="true" /> Only the organizer can add staff
            </span>
          )
        }
      />

      <Table>
        <caption className="sr-only">Competition staff</caption>
        <THead>
          <tr>
            <Th>Member</Th>
            <Th>Role</Th>
            <Th>Added</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </THead>
        <TBody>
          <Tr>
            <Td primary>
              <span className="block truncate font-medium text-fg">{ownerEmail}</span>
              <span className="mt-0.5 block text-xs text-fg-3">Created this competition</span>
            </Td>
            <Td label="Role">
              <Badge tone="signal">Owner</Badge>
            </Td>
            <Td label="Added" className="text-fg-3">
              —
            </Td>
            <Td align="right" className="text-fg-3 max-md:hidden">
              <span className="sr-only">No actions</span>
            </Td>
          </Tr>
          {staffList.map((member) => (
            <Tr key={member.id}>
              <Td primary>
                <span className="block truncate font-medium text-fg">{member.email}</span>
                {member.username && <span className="mt-0.5 block truncate font-mono text-xs text-fg-3">@{member.username}</span>}
              </Td>
              <Td label="Role">
                <Badge>{member.role === "warden" ? "Warden" : "Event moderator"}</Badge>
              </Td>
              <Td label="Added" className="font-mono text-label tabular-nums">
                {new Date(member.assignedAt).toLocaleDateString()}
              </Td>
              <Td align="right" className="max-md:mt-1 max-md:justify-end">
                {isOrganizer ? (
                  <Button variant="ghost" size="sm" className="text-bad hover:bg-bad/10 hover:text-bad" onClick={() => onRemove(member.id, member.email)}>
                    Remove
                  </Button>
                ) : (
                  <span className="text-fg-3">—</span>
                )}
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>

      {staffList.length === 0 && (
        <p className="text-sm text-fg-3">No other staff yet. {isOrganizer ? "Add co-wardens or moderators by their platform email." : ""}</p>
      )}
    </div>
  );
}
