"use client";

import { ReactNode, useEffect } from "react";
import { useParams } from "next/navigation";

/** Marks <body> while a competition page is mounted so portals (dialogs, toasts) share the scope, and applies competition favicon. */
export function ArenaScope({ children }: { children: ReactNode }) {
  const params = useParams();
  const compId = typeof params?.id === "string" ? params.id : Array.isArray(params?.id) ? params.id[0] : "";

  useEffect(() => {
    document.body.setAttribute("data-arena", "");
    return () => document.body.removeAttribute("data-arena");
  }, []);

  useEffect(() => {
    if (!compId) return;
    let cancelled = false;
    const backendUrl = process.env.NEXT_PUBLIC_COMPETITIONS_API_URL || "http://localhost:5002";
    const configApiUrl = process.env.NEXT_PUBLIC_CONFIG_API_URL || "http://localhost:5006";

    fetch(`${backendUrl}/api/competitions/${encodeURIComponent(compId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const rawFav = data.faviconUrl || data.competition?.faviconUrl;
        if (!rawFav) return;
        const resolved = rawFav.startsWith("/api/") ? `${configApiUrl}${rawFav}` : rawFav;
        let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
        if (!link) {
          link = document.createElement("link");
          link.rel = "icon";
          document.head.appendChild(link);
        }
        link.href = resolved;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [compId]);

  return <div data-arena="" className="min-h-screen">{children}</div>;
}
