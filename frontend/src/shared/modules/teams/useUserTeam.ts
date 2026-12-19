"use client";
import { useCallback, useEffect, useState } from "react";
import apiClient from "@/shared/lib/apiClient";
import axios from "axios";
import { useAuthStore } from "@/shared/modules/auth/authStore";

export interface UserTeam {
  id: string;
  name: string;
  logo?: string;
  memberCount: number;
  role: "owner" | "member";
}

export function useUserTeam(competitionId?: string) {
  const { user } = useAuthStore();
  const [team, setTeam] = useState<UserTeam | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      const url = competitionId
        ? `/api/competitions/${competitionId}/teams/my`
        : "/api/teams/my";
      const res = await apiClient.get(url);
      if (res.data) {
        const currentUserId = user?.id;
        const ownerId = res.data.leaderId || res.data.ownerId;
        const myMember = (res.data.members || []).find(
          (m: { userId?: string }) => m.userId && m.userId === currentUserId,
        );
        const isOwner =
          (!!ownerId && !!currentUserId && ownerId === currentUserId) ||
          ["owner", "leader", "captain"].includes(String(myMember?.role || ""));
        setTeam({
          id: res.data.id,
          name: res.data.name,
          logo: res.data.logo,
          memberCount: res.data.members?.length || 0,
          role: isOwner ? "owner" : "member",
        });
      } else {
        setTeam(null);
      }
      setError(null);
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response?.status === 404) {
        setTeam(null);
      } else {
        setError(err instanceof Error ? err.message : "Failed to fetch team");
      }
    } finally {
      setLoading(false);
    }
  }, [competitionId, user?.id]);

  useEffect(() => {
     
    void refresh();
  }, [refresh]);

  return { team, loading, error, refresh };
}