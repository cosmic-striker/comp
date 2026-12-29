"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { Loader2 } from "lucide-react";
import { IS_PLATFORM_ADMIN_SURFACE } from "@/shared/lib/consoleSurface";

interface RoleGuardProps {
  children: React.ReactNode;
  allowedRoles?: string[];
  fallbackUrl?: string;
}

export function RoleGuard({
  children,
  allowedRoles = IS_PLATFORM_ADMIN_SURFACE
    ? ["admin", "superadmin"]
    : ["warden", "organizer", "moderator", "event_moderator"],
  fallbackUrl = IS_PLATFORM_ADMIN_SURFACE ? "/auth/admin-login" : "/auth/organizer-login",
}: RoleGuardProps) {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuthStore();

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        const currentPath = typeof window !== "undefined" ? window.location.pathname + window.location.search : "";
        const loginPath = IS_PLATFORM_ADMIN_SURFACE ? "/auth/admin-login" : "/auth/organizer-login";
        window.location.href = `${loginPath}?returnTo=${encodeURIComponent(currentPath)}`;
        return;
      }
      if (user && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        router.push(fallbackUrl);
      }
    }
  }, [user, isAuthenticated, isLoading, allowedRoles, fallbackUrl, router]);

  if (isLoading) {
    return (
      <div role="status" className="flex min-h-dvh items-center justify-center bg-canvas">
        <div className="flex items-center gap-2.5 text-sm text-fg-2">
          <Loader2 size={16} aria-hidden="true" className="animate-spin" />
          <span>Checking your access...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || (user && allowedRoles.length > 0 && !allowedRoles.includes(user.role))) {
    return null;
  }

  return <>{children}</>;
}
