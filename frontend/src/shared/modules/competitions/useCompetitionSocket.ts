"use client";

import { useEffect, useRef } from 'react';
import { useAuthStore } from "@/shared/modules/auth/authStore";
import type { RegisteredUser, RegisteredTeam, ScoreboardEntry } from "@/shared/components/competitions/types";
import { SOCKET_URL } from "@/shared/lib/apiClient";

export interface CompetitionSolveEvent {
  challengeId: string;
  challengeTitle: string;
  userId: string;
  username: string;
  teamId?: string;
  teamName?: string;
  points: number;
  solvedAt: string;
}

export type CompetitionScoreboardEntry = ScoreboardEntry;

export type CompetitionRegisteredUser = RegisteredUser;
export type CompetitionRegisteredTeam = RegisteredTeam;

export interface CompetitionChallengeUpdate {
  challengeId: string;
  points?: number;
  solveCount?: number;
  _created?: boolean;
  _deleted?: boolean;
  [key: string]: unknown;
}

export interface CompetitionParticipants {
  registeredUsers: CompetitionRegisteredUser[];
  registeredTeams: CompetitionRegisteredTeam[];
}

export interface CompetitionAnnouncementEvent {
  id: string;
  title?: string;
  body?: string;
  createdAt?: string;
  createdBy?: string;
  _deleted?: boolean;
}

export interface CompetitionUpdateEvent {
  status?: string;
  title?: string;
  endTime?: string;
  [key: string]: unknown;
}

export interface CompetitionFirstBloodEvent {
  challengeId: string;
  challengeTitle: string;
  userId: string;
  username: string;
  teamId?: string;
  teamName?: string;
  points: number;
  timestamp: string;
}

export interface CompetitionChallengeSolvesEvent {
  challengeId: string;
  solves: Array<{
    userId: string;
    username: string;
    teamId?: string;
    teamName?: string;
    solvedAt: string;
    points: number;
  }>;
}

export interface CompetitionTeamBreakdownEvent {
  teamId: string;
  teamName: string;
  totalScore: number;
  totalSolves: number;
  rank?: number;
  members: Array<{
    userId: string;
    username: string;
    score: number;
    solves: number;
    solvedChallenges: Array<{
      challengeId: string;
      title: string;
      points: number;
      solvedAt: string;
    }>;
  }>;
}

export interface CompetitionWavePublishedEvent {
  waveId: string;
  name: string;
  publishedAt: string;
  manual: boolean;
  challengeIds: string[];
}

export interface UseCompetitionSocketHandlers {
  onSolve?: (e: CompetitionSolveEvent) => void;
  onScoreboard?: (entries: CompetitionScoreboardEntry[]) => void;
  onChallengeUpdate?: (e: CompetitionChallengeUpdate) => void;
  onChallengeSolves?: (e: CompetitionChallengeSolvesEvent) => void;
  onParticipants?: (e: CompetitionParticipants) => void;
  onTeamBreakdown?: (e: CompetitionTeamBreakdownEvent) => void;
  onAnnouncement?: (e: CompetitionAnnouncementEvent) => void;
  onUpdate?: (e: CompetitionUpdateEvent) => void;
  onFirstBlood?: (e: CompetitionFirstBloodEvent) => void;
  onWavePublished?: (e: CompetitionWavePublishedEvent) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

/**
 * Subscribes to a single competition's real-time room and dispatches events
 * to the provided handlers. Joins on connect, leaves on unmount.
 */
export function useCompetitionSocket(
  competitionId: string | null | undefined,
  handlers: UseCompetitionSocketHandlers = {}
) {
  const socketRef = useRef<WebSocket | null>(null);
  const handlersRef = useRef(handlers);

  const { isAuthenticated } = useAuthStore();

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!competitionId) return;

    // Anonymous users shouldn't connect to competition sockets
    // as it might cause 401 connection errors if the backend requires auth
    if (!isAuthenticated) return;

    let disposed = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (disposed) return;

      const wsUrl = new URL('/ws', SOCKET_URL);
      wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';

      const socket = new WebSocket(wsUrl.toString());
      socketRef.current = socket;

      socket.onopen = () => {
        attempts = 0;
        // (Re)join the competition room on every successful connect
        socket.send(JSON.stringify({ event: 'competition:join', data: competitionId }));
        handlersRef.current.onConnect?.();
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          const { event: eventName, data } = payload;

          switch (eventName) {
            case 'competition:solve':
              handlersRef.current.onSolve?.(data as CompetitionSolveEvent);
              break;
            case 'competition:scoreboard':
              handlersRef.current.onScoreboard?.(data as CompetitionScoreboardEntry[]);
              break;
            case 'competition:challenge-update':
              handlersRef.current.onChallengeUpdate?.(data as CompetitionChallengeUpdate);
              break;
            case 'competition:challenge-solves':
              handlersRef.current.onChallengeSolves?.(data as CompetitionChallengeSolvesEvent);
              break;
            case 'competition:participants':
              handlersRef.current.onParticipants?.(data as CompetitionParticipants);
              break;
            case 'competition:announcement':
              handlersRef.current.onAnnouncement?.(data as CompetitionAnnouncementEvent);
              break;
            case 'competition:team-breakdown':
              handlersRef.current.onTeamBreakdown?.(data as CompetitionTeamBreakdownEvent);
              break;
            case 'competition:update':
              handlersRef.current.onUpdate?.(data as CompetitionUpdateEvent);
              break;
            case 'competition:first-blood':
              handlersRef.current.onFirstBlood?.(data as CompetitionFirstBloodEvent);
              break;
            case 'competition:wave-published':
              handlersRef.current.onWavePublished?.(data as CompetitionWavePublishedEvent);
              break;
          }
        } catch (err) {
          console.error('[CompetitionSocket] Message parsing error:', err);
        }
      };

      socket.onerror = (error) => {
        console.warn('[CompetitionSocket] Connection error:', error);
      };

      socket.onclose = () => {
        if (socketRef.current === socket) socketRef.current = null;
        handlersRef.current.onDisconnect?.();
        if (disposed) return;
        // Exponential backoff with jitter, capped at 30s
        const delay = Math.min(1000 * 2 ** attempts, 30000) * (0.5 + Math.random() * 0.5);
        attempts += 1;
        timer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      const socket = socketRef.current;
      if (socket) {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ event: 'competition:leave', data: competitionId }));
        }
        socket.close();
        socketRef.current = null;
      }
    };
  }, [competitionId, isAuthenticated]);
}
