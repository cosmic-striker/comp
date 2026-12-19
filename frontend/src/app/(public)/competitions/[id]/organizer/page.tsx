"use client";

import { useEffect, use } from "react";
import { getStoredToken } from "@/shared/modules/auth/authStore";

export default function CompetitionOrganizerRedirect({ params }: { params: Promise<{ id: string }> }) {
  const resolved = use(params);

  useEffect(() => {
    const configUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";
    const token = getStoredToken();
    const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
    window.location.href = `${configUrl}/organizer/${resolved.id}${tokenQuery}`;
  }, [resolved.id]);

  return (
    <div className="min-h-screen bg-[#08090d] flex items-center justify-center text-slate-400 font-mono text-xs">
      Redirecting to Organizer Console on Port 3006...
    </div>
  );
}
