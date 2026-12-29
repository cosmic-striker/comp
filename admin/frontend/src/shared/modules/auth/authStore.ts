import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import axios from "axios";
import { IS_PLATFORM_ADMIN_SURFACE } from "@/shared/lib/consoleSurface";

export interface User {
  id: string;
  username: string;
  email: string;
  role: string;
  avatarUrl?: string;
  avatar?: string;
  level?: number;
  competitionId?: string;
  mustChangePassword?: boolean;
}

interface LogoutConfirmOptions {
  title?: string;
  message?: string;
  onConfirm: () => void;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isAuthInitialized: boolean;
  isLogoutConfirmOpen: boolean;
  logoutConfirmTitle: string;
  logoutConfirmMessage: string;
  logoutConfirmCallback: (() => void) | null;
  setAuth: (user: User, token?: string) => void;
  clearAuth: () => void;
  logout: () => Promise<void>;
  openLogoutConfirm: (options?: LogoutConfirmOptions) => void;
  closeLogoutConfirm: () => void;
  checkAuth: () => Promise<boolean>;
  refreshAccessToken: () => Promise<boolean>;
}

// Competition admin-console scoped auth storage. These names never overlap with
// the arena cookies/storage or any other ExoQuest product.
export const ADMIN_ACCESS_COOKIE = "exq_comp_admin_access_token";
export const ADMIN_ORGANIZER_COOKIE = "exq_comp_admin_organizer_token";
export const ADMIN_ACCESS_STORAGE = "exq_comp_admin_access_token";
export const ADMIN_ORGANIZER_STORAGE = "exq_comp_admin_organizer_token";
export const ADMIN_AUTH_STORAGE_KEY = "exq-comp-admin-auth-storage";

const API_URL = (
  process.env.NEXT_PUBLIC_COMPETITION_CONFIG_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5006"
)
  .replace(/\/$/, "")
  .replace(/\/api$/, "");

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function getStoredAdminToken(): string {
  if (typeof window === "undefined") return "";
  const token =
    readCookie(ADMIN_ACCESS_COOKIE) ||
    readCookie(ADMIN_ORGANIZER_COOKIE) ||
    localStorage.getItem(ADMIN_ACCESS_STORAGE) ||
    localStorage.getItem(ADMIN_ORGANIZER_STORAGE);
  return token || "";
}

export function storeAdminToken(token: string) {
  if (typeof window === "undefined" || !token) return;
  for (const name of [ADMIN_ACCESS_COOKIE, ADMIN_ORGANIZER_COOKIE]) {
    document.cookie = `${name}=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
  }
  localStorage.setItem(ADMIN_ACCESS_STORAGE, token);
  localStorage.setItem(ADMIN_ORGANIZER_STORAGE, token);
}

export function clearAdminToken() {
  if (typeof window === "undefined") return;
  for (const name of [ADMIN_ACCESS_COOKIE, ADMIN_ORGANIZER_COOKIE]) {
    document.cookie = `${name}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
  localStorage.removeItem(ADMIN_ACCESS_STORAGE);
  localStorage.removeItem(ADMIN_ORGANIZER_STORAGE);
  localStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
}

export function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))
    );
    return payload && typeof payload === "object" ? payload : null;
  } catch {
    return null;
  }
}

function userFromOrganizer(org: any, fallbackRole = "organizer"): User {
  return {
    id: String(org?.id || ""),
    username: org?.username || "Organizer",
    email: org?.email || "",
    role: org?.role || fallbackRole,
    competitionId: org?.competitionId || undefined,
    mustChangePassword: Boolean(org?.mustChangePassword ?? org?.must_change_password),
  };
}

function userFromAdmin(admin: any): User {
  return {
    id: String(admin?.id || ""),
    username: admin?.username || "Administrator",
    email: admin?.email || "",
    role: admin?.role || "admin",
    mustChangePassword: false,
  };
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: true,
      isAuthInitialized: false,
      isLogoutConfirmOpen: false,
      logoutConfirmTitle: "Confirm Sign Out",
      logoutConfirmMessage: "Are you sure you want to end your session?",
      logoutConfirmCallback: null,

      setAuth: (user: User, token?: string) => {
        if (token) storeAdminToken(token);
        set({
          user,
          token: token || get().token || getStoredAdminToken() || null,
          isAuthenticated: true,
          isLoading: false,
          isAuthInitialized: true,
        });
      },

      clearAuth: () => {
        clearAdminToken();
        if (typeof window !== "undefined") {
          sessionStorage.removeItem("warden_logged_out");
        }
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isLoading: false,
          isAuthInitialized: true,
          isLogoutConfirmOpen: false,
          logoutConfirmCallback: null,
        });
      },

      openLogoutConfirm: (options) => {
        set({
          isLogoutConfirmOpen: true,
          logoutConfirmTitle: options?.title || "Confirm Sign Out",
          logoutConfirmMessage: options?.message || "Are you sure you want to end your session?",
          logoutConfirmCallback: options?.onConfirm || null,
        });
      },

      closeLogoutConfirm: () =>
        set({
          isLogoutConfirmOpen: false,
          logoutConfirmCallback: null,
        }),

      logout: async () => {
        const role = (get().user?.role || "").toLowerCase();
        const isPlatformAdmin = role === "admin" || role === "superadmin";
        try {
          await axios.post(
            `${API_URL}/api/${isPlatformAdmin ? "admin" : "competitions/organizer"}/logout`,
            {},
            { withCredentials: true }
          );
        } catch {
          // Clear the local session even if the backend is unreachable.
        }

        get().clearAuth();

        if (typeof window !== "undefined") {
          window.location.href = IS_PLATFORM_ADMIN_SURFACE ? "/auth/admin-login" : "/auth/organizer-login";
        }
      },

      checkAuth: async () => {
        const token = getStoredAdminToken();
        if (!token) {
          set({
            user: null,
            token: null,
            isAuthenticated: false,
            isLoading: false,
            isAuthInitialized: true,
          });
          return false;
        }

        const payload = decodeJwtPayload(token);
        const now = Math.floor(Date.now() / 1000);
        if (!payload || (payload.exp && payload.exp <= now)) {
          get().clearAuth();
          return false;
        }

        const role = String(payload.role || "").toLowerCase();
        const isPlatformAdmin = role === "admin" || role === "superadmin";
        if (isPlatformAdmin !== IS_PLATFORM_ADMIN_SURFACE) {
          get().clearAuth();
          return false;
        }

        try {
          if (isPlatformAdmin) {
            const res = await axios.get(`${API_URL}/api/admin/me`, {
              headers: { Authorization: `Bearer ${token}` },
              withCredentials: true,
            });
            const admin = res.data?.admin;
            if (!admin) throw new Error("Administrator profile unavailable");
            set({
              user: userFromAdmin(admin),
              token,
              isAuthenticated: true,
              isLoading: false,
              isAuthInitialized: true,
            });
          } else {
            const res = await axios.get(`${API_URL}/api/competitions/organizer/me`, {
              headers: { Authorization: `Bearer ${token}` },
              withCredentials: true,
            });
            const org = res.data?.organizer;
            if (!org) throw new Error("Organizer profile unavailable");
            set({
              user: userFromOrganizer(org, role || "organizer"),
              token,
              isAuthenticated: true,
              isLoading: false,
              isAuthInitialized: true,
            });
          }
          return true;
        } catch (err: any) {
          const status = err?.response?.status;
          if (status === 401 || status === 403 || status === 404) {
            get().clearAuth();
            return false;
          }

          // Network / server error: keep the signed-in session based on the
          // locally validated token instead of signing the user out.
          const fallbackUser: User = {
            id: String(payload.id || payload.userId || payload.sub || ""),
            username: payload.username || (isPlatformAdmin ? "Administrator" : "Organizer"),
            email: payload.email || "",
            role: payload.role || (isPlatformAdmin ? "admin" : "organizer"),
            competitionId: payload.competitionId || undefined,
            mustChangePassword: Boolean(payload.mustChangePassword ?? payload.must_change_password),
          };
          set({
            user: fallbackUser,
            token,
            isAuthenticated: true,
            isLoading: false,
            isAuthInitialized: true,
          });
          return true;
        }
      },

      refreshAccessToken: async () => {
        return get().checkAuth();
      },
    }),
    {
      name: ADMIN_AUTH_STORAGE_KEY,
      storage: createJSONStorage(() => ({
        getItem: (name: string): string | null => {
          if (typeof window === "undefined") return null;
          try {
            return localStorage.getItem(name);
          } catch {
            return null;
          }
        },
        setItem: (name: string, value: string): void => {
          if (typeof window === "undefined") return;
          try {
            localStorage.setItem(name, value);
          } catch {
            // ignore
          }
        },
        removeItem: (name: string): void => {
          if (typeof window === "undefined") return;
          try {
            localStorage.removeItem(name);
          } catch {
            // ignore
          }
        },
      })),
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
