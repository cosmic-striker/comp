export interface RegisteredUser {
  userId: string;
  username: string;
  registeredAt: string;
  teamId?: string;
}

export interface RegisteredTeam {
  teamId: string;
  teamName: string;
  registeredAt: string;
  members: string[];
}

export interface CompetitionSummary {
  id: string;
  slug?: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  status: "upcoming" | "active" | "ended";
  challengeIds: string[];
  teamBased: boolean;
  dynamicScoring: boolean;
  maxTeamSize?: number;
  maxParticipants?: number;
  registeredUsers: RegisteredUser[];
  registeredTeams?: RegisteredTeam[];
  banner?: string;
  rules?: string;
  scoreboardFrozen?: boolean;
  scoreboardVisibility?: "public" | "competitors" | "hidden";
  competitionType?: "individual" | "team";
  scoringMode?: "dynamic" | "static";
  visibility?: "public" | "private" | "invite_only";
  publishedStatus?: "draft" | "published";
  isPremium?: boolean;
  participationType?: string;
  organizerId?: string;
  organizerName?: string;
  organizerEmail?: string;
  wardenId?: string;
  wardenEmail?: string;
}

export interface ChallengeInstance {
  id: string;
  challengeId: string;
  userId: string;
  url: string;
  connectionString?: string;
  containerId: string;
  host?: string;
  hostPort?: number;
  startedAt: string;
  expiresAt: string;
  status: "starting" | "running" | "stopped" | "expired" | "failed";
  errorMessage?: string;
  renewsLeft: number;
}

export interface ChallengeDockerPort {
  containerPort: number;
  protocol?: "tcp" | "udp";
}

export interface ChallengeDockerConfig {
  image: string;
  env?: Record<string, string>;
  ports?: ChallengeDockerPort[];
  command?: string[];
  memoryMb?: number;
  cpuShares?: number;
}

export interface ChallengeInfo {
  id: string;
  title: string;
  description: string;
  briefing?: string;
  category: string;
  difficulty: string;
  points: number;
  solveCount?: number;
  solved?: boolean;
  solvedBy?: string[];
  solvedByTeams?: string[];
  upvoteCount?: number;
  hasUpvoted?: boolean;
  hints?: { id: string; cost: number }[];
  hasInstance?: boolean;
  dockerImage?: string;
  type?: string;
  attachments?: { name: string; size?: string; url?: string }[];
  dockerConfig?: ChallengeDockerConfig;
  instanceTtlMinutes?: number;
  maxRenews?: number;
  author?: string;
  /** Wave this challenge is assigned to; null/undefined means "unscheduled" */
  waveId?: string;
}

export interface CompetitionWave {
  id: string;
  competitionId: string;
  name: string;
  publishAt: string;
  published: boolean;
  publishedAt?: string;
  /** True if the wave was published via the manual admin action (vs. the scheduler). */
  manual?: boolean;
  challengeIds: string[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ScoreboardEntry {
  userId: string;
  username: string;
  score: number;
  solves: number;
  rank?: number;
  lastSolve?: string;
  teamName?: string;
  teamId?: string;
}

export interface CompetitionAnnouncement {
  id: string;
  title: string;
  body: string;
  createdAt?: string;
  createdBy?: string;
}

export type CompetitionDetail = CompetitionSummary & {
  challenges: ChallengeInfo[];
  scoreboard?: ScoreboardEntry[];
  announcements?: CompetitionAnnouncement[];
};

export function isUserRegistered(
  comp: CompetitionSummary,
  userId: string | undefined,
  teamId: string | undefined,
): boolean {
  if (!userId) return false;
  if (comp.teamBased) {
    if (teamId) {
      return (
        comp.registeredTeams?.some((t) => t.teamId === teamId) ||
        comp.registeredUsers?.some((u) => u.userId === userId) ||
        false
      );
    }
    return comp.registeredUsers?.some((u) => u.userId === userId) || false;
  }
  return comp.registeredUsers?.some((u) => u.userId === userId) || false;
}
