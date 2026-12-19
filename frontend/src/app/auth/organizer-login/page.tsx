"use client";

import { useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { Shield, ArrowRight } from "lucide-react";

function OrganizerLoginRedirectContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const configUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";
  const targetUrl = token
    ? `${configUrl}/auth/organizer-login?token=${encodeURIComponent(token)}`
    : `${configUrl}/auth/organizer-login`;

  useEffect(() => {
    window.location.href = targetUrl;
  }, [targetUrl]);

  return (
    <CyberBackground withGrid={true} withScanlines={true} withVolumetric={true}>
      <main className="flex-1 relative z-10 pt-36 pb-24 px-4 max-w-md mx-auto w-full font-sans flex items-center justify-center min-h-[60vh]">
        <div className="bg-[#0c101c] border border-cyan-500/30 rounded-2xl p-8 text-center space-y-4 shadow-2xl">
          <Shield size={36} className="text-cyan-400 mx-auto animate-pulse" />
          <h2 className="text-xl font-bold text-white tracking-tight">Redirecting to Tournament Console...</h2>
          <p className="text-xs text-slate-400">
            Staff and organizer credentials authenticate on the isolated Tournament Configuration Console at <code>{configUrl}</code>.
          </p>
          <a
            href={targetUrl}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-semibold text-xs transition-colors"
          >
            <span>Proceed to Organizer Console</span>
            <ArrowRight size={14} />
          </a>
        </div>
      </main>
    </CyberBackground>
  );
}

export default function OrganizerLoginRedirectPage() {
  return (
    <Suspense fallback={null}>
      <OrganizerLoginRedirectContent />
    </Suspense>
  );
}
