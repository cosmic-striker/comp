"use client";

import { useEffect, use } from "react";
import { getStoredToken, useAuthStore } from "@/shared/modules/auth/authStore";

export default function CompetitionWardenRedirect({ params }: { params: Promise<{ id: string }> }) {
  const resolved = use(params);
  const { user } = useAuthStore();

  useEffect(() => {
    const isOrganizer = Boolean(
      user?.role?.toLowerCase() === "organizer" ||
      user?.role?.toLowerCase() === "admin" ||
      user?.role?.toLowerCase() === "superadmin" ||
      (user?.username && user.username.toLowerCase() === "sakeen")
    );
    const consolePath = isOrganizer ? "organizer" : "warden";
    const configUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";
    const token = getStoredToken();
    const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
    window.location.href = `${configUrl}/${consolePath}/${resolved.id}${tokenQuery}`;
  }, [resolved.id, user]);

  return (
    <div className="min-h-screen bg-[#08090d] flex items-center justify-center text-slate-400 font-mono text-xs">
      Redirecting to Tournament Operations Console on Port 3006...
    </div>
  );
}
