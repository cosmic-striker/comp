"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function KeyboardShortcuts() {
  const router = useRouter();

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // Ctrl+K or Cmd+K → focus search
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        const searchInput = document.querySelector('input[placeholder*="Search"]') as HTMLInputElement;
        if (searchInput) searchInput.focus();
      }
      // Ctrl+T or Cmd+T → go to terminal (only if not in an input)
      if ((e.ctrlKey || e.metaKey) && e.key === "t" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        const isProd = process.env.NODE_ENV === "production";
        const practicesUrl = (
          process.env.NEXT_PUBLIC_PRACTICES_URL ||
          process.env.NEXT_PUBLIC_MAIN_URL ||
          (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
        ).replace(/\/$/, "");
        window.location.href = `${practicesUrl}/dashboard/terminal`;
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [router]);

  return null;
}
