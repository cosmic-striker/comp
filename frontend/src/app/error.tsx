"use client";

import { useEffect } from "react";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { ServerErrorContent } from "@/shared/components/ui/ServerErrorContent";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[ExoQuest Competitions] Error:", error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <ServerErrorContent
          error={error}
          reset={reset}
          backHref="/competitions"
          backLabel="Back to Competitions"
        />
      </main>
      <Footer />
    </div>
  );
}
