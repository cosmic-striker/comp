"use client";

import { ReactNode } from "react";
import { useAuthStore } from "@/shared/modules/auth/authStore";

interface RoleGuardProps {
  children: ReactNode;
  requireRole: string | string[];
  fallback?: ReactNode;
}

export function RoleGuard({ children, requireRole, fallback = null }: RoleGuardProps) {
  const { user } = useAuthStore();
  const roles = Array.isArray(requireRole) ? requireRole : [requireRole];

  if (!user || !roles.includes(user.role)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
