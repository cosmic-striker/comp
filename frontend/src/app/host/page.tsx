"use client";

import { useEffect } from "react";
import { CyberBackground } from "@/shared/components/ui/CyberBackground";
import { Terminal, ArrowRight } from "lucide-react";

export default function HostRedirectPage() {
  const configHostUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL
    ? `${process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL}/host`
    : "http://localhost:3006/host";

  useEffect(() => {
    window.location.href = configHostUrl;
  }, [configHostUrl]);

  return (
    <CyberBackground withGrid={true} withScanlines={true} withVolumetric={true}>
      <main className="flex-1 relative z-10 pt-36 pb-24 px-4 max-w-xl mx-auto w-full font-sans flex items-center justify-center min-h-[60vh]">
        <div className="bg-[#0c101c] border border-cyan-500/30 rounded-2xl p-8 text-center space-y-4 shadow-2xl">
          <Terminal size={32} className="text-cyan-400 mx-auto animate-pulse" />
          <h2 className="text-xl font-bold text-white tracking-tight">Redirecting to Tournament Configuration Portal...</h2>
          <p className="text-xs text-slate-400">
            Tournament creation and management is hosted on the dedicated Organizer Console at <code>{configHostUrl}</code>.
          </p>
          <a
            href={configHostUrl}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-semibold text-xs transition-colors"
          >
            <span>Click here if not redirected automatically</span>
            <ArrowRight size={14} />
          </a>
        </div>
      </main>
    </CyberBackground>
  );
}
