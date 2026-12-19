"use client";

import { useEffect, useState } from "react";
import { notFound, useParams, useRouter } from "next/navigation";
import { useHydrated } from "@/shared/hooks/useHydrated";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { toast } from "react-hot-toast";
import apiClient from "@/shared/lib/apiClient";
import { useFeatures } from "@/shared/lib/useFeatures";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { Loader2, Users } from "lucide-react";
import Link from "next/link";

export default function InviteJoinPage() {
  const { id, token } = useParams() as { id: string; token: string };
  const router = useRouter();
  const { user } = useAuthStore();
  const features = useFeatures();
  const invitesEnabled = features.team_invites === true;
  const hydrated = useHydrated();
  const authLoading = !hydrated;
  const [submitting, setSubmitting] = useState(false);
  
  useEffect(() => {
    if (!invitesEnabled) return;
    if (!authLoading && !user) {
      const isProd = process.env.NODE_ENV === "production";
      const practicesUrl = (
        process.env.NEXT_PUBLIC_PRACTICES_URL ||
        process.env.NEXT_PUBLIC_MAIN_URL ||
        (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
      ).replace(/\/$/, "");
      const returnTo = typeof window !== "undefined" ? window.location.href : `/competitions/${id}/arena/invite/${token}`;
      window.location.href = `${practicesUrl}/login?returnTo=${encodeURIComponent(returnTo)}`;
    }
  }, [user, authLoading, id, token, router, invitesEnabled]);

  const handleAcceptInvite = async () => {
    if (!invitesEnabled) return;
    setSubmitting(true);
    try {
      await apiClient.post(`/api/competitions/${id}/teams/join-invite`, { token });
      toast.success("You joined the team.");
      router.push(`/competitions/${id}/arena/dashboard`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Could not join with this invite link. It may have expired or the team may be full.");
      setSubmitting(false);
    }
  };

  if (!invitesEnabled) notFound();

  if (authLoading || !user) {
    return (
      <CyberBackground>
        <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Checking your session">
          <Loader2 className="animate-spin text-blue-400" size={28} aria-hidden="true" />
        </div>
      </CyberBackground>
    );
  }

  return (
    <CyberBackground>
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg border border-white/[0.08] bg-[#0d1017] p-8">
          <Users size={22} className="mb-4 text-slate-400" aria-hidden="true" />
          <h1 className="text-xl font-semibold text-white">You have been invited to join a team</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Accepting adds you to the team for this competition. You can leave it later from the team page.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
            <button
              type="button"
              onClick={handleAcceptInvite}
              disabled={submitting}
              className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md bg-blue-600 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
              Accept invitation
            </button>
            <Link
              href={`/competitions/${id}`}
              className="flex h-11 flex-1 items-center justify-center rounded-md border border-white/10 px-5 text-sm font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white"
            >
              Not now
            </Link>
          </div>
        </div>
      </main>
    </CyberBackground>
  );
}
