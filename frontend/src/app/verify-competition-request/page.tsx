"use client";

import { useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";

function VerifyRedirectContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  useEffect(() => {
    const configUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || "http://localhost:3006";
    const dest = token
      ? `${configUrl}/verify-competition-request?token=${encodeURIComponent(token)}`
      : `${configUrl}/verify-competition-request`;
    window.location.href = dest;
  }, [token]);

  return (
    <div className="min-h-screen bg-[#08090d] flex items-center justify-center text-slate-400 font-mono text-xs">
      Redirecting to Tournament Verification on Port 3006...
    </div>
  );
}

export default function VerifyCompetitionRequestRedirect() {
  return (
    <Suspense fallback={null}>
      <VerifyRedirectContent />
    </Suspense>
  );
}
