export interface TeamListEntry {
  id: string;
  teamId: string;
  name: string;
  teamName: string;
  status: string;
  memberCount: number;
  members: Array<{ userId?: string; username?: string; role?: string }>;
}

export function normalizeTeamList(input: unknown): TeamListEntry[] {
  const raw = Array.isArray(input)
    ? input
    : input && typeof input === "object" && Array.isArray((input as { teams?: unknown }).teams)
      ? (input as { teams: unknown[] }).teams
      : [];

  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((team) => {
      const members = Array.isArray(team.members)
        ? (team.members as Array<{ userId?: string; username?: string; role?: string }>)
        : [];
      const id = String(team.id ?? team.teamId ?? "");
      const name = String(team.name ?? team.teamName ?? "");
      const memberCount = typeof team.memberCount === "number" ? team.memberCount : members.length;
      return {
        id,
        teamId: id,
        name,
        teamName: name,
        status: String(team.status ?? "active"),
        memberCount,
        members,
      };
    });
}

export function shouldShowTeamEmptyState(input: unknown): boolean {
  return normalizeTeamList(input).length === 0;
}
