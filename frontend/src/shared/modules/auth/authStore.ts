import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import apiClient from "@/shared/lib/apiClient";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  avatarUrl?: string;
  avatar?: string;
  level: number;
  xp: number;
  role: string;
  competitionId?: string;
}

interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isAuthInitialized: boolean;

  setAuth: (user: AuthUser) => void;
  clearAuth: () => void;
  logout: () => Promise<void>;
  refreshAccessToken: () => Promise<boolean>;

  // Logout-confirm modal
  isLogoutConfirmOpen: boolean;
  logoutConfirmTitle: string;
  logoutConfirmMessage: string;
  logoutConfirmCallback: (() => void) | null;
  openLogoutConfirm: (options: { title?: string; message?: string; onConfirm: () => void }) => void;
  closeLogoutConfirm: () => void;
}

// Competition-product scoped auth storage. These names never overlap with the
// Accounts platform cookies/storage or the Competitions admin-console cookies.
export const COMP_ACCESS_COOKIE = "exq_comp_access_token";
export const COMP_ORGANIZER_COOKIE = "exq_comp_organizer_token";
export const COMP_ACCESS_STORAGE = "exq_comp_access_token";
export const COMP_ORGANIZER_STORAGE = "exq_comp_organizer_token";
export const COMP_AUTH_STORAGE_KEY = "exq-comp-auth-storage";
export const AUTH_CHANNEL_NAME = "exq-comp-auth-channel";

export type AuthChannelEvent =
  | { type: "AUTH_LOGIN"; user: AuthUser }
  | { type: "AUTH_LOGOUT" }
  | { type: "AUTH_REFRESH" };

function isOrganizerRole(role?: string): boolean {
  return ["organizer", "warden", "moderator", "staff", "admin", "superadmin"].includes(
    (role || "").toLowerCase()
  );
}

function clearLegacyAuthTokenStorage() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(COMP_ACCESS_STORAGE);
  localStorage.removeItem(COMP_ORGANIZER_STORAGE);
}

let authEpoch = 0;

function broadcastAuthEvent(event: AuthChannelEvent) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
    ch.postMessage(event);
    ch.close();
  } catch {
    // BroadcastChannel not supported - silently skip
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function getStoredToken(): string {
  if (typeof window === "undefined") return "";
  const token =
    readCookie(COMP_ORGANIZER_COOKIE) ||
    readCookie(COMP_ACCESS_COOKIE) ||
    localStorage.getItem(COMP_ORGANIZER_STORAGE) ||
    localStorage.getItem(COMP_ACCESS_STORAGE);
  return token || "";
}

/** Persist a Competition product session token (optionally as an organizer/staff token). */
export function storeAuthToken(token: string, options?: { organizer?: boolean }) {
  if (typeof window === "undefined" || !token) return;
  document.cookie = `${COMP_ACCESS_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
  localStorage.setItem(COMP_ACCESS_STORAGE, token);
  if (options?.organizer) {
    document.cookie = `${COMP_ORGANIZER_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
    localStorage.setItem(COMP_ORGANIZER_STORAGE, token);
  } else {
    document.cookie = `${COMP_ORGANIZER_COOKIE}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    localStorage.removeItem(COMP_ORGANIZER_STORAGE);
  }
}

export function clearStoredAuth() {
  if (typeof window === "undefined") return;
  for (const name of [COMP_ACCESS_COOKIE, COMP_ORGANIZER_COOKIE]) {
    document.cookie = `${name}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
  localStorage.removeItem(COMP_ACCESS_STORAGE);
  localStorage.removeItem(COMP_ORGANIZER_STORAGE);
  localStorage.removeItem(COMP_AUTH_STORAGE_KEY);
}

function mapSessionUser(raw: any): AuthUser | null {
  if (!raw || !raw.id) return null;
  return {
    id: String(raw.id),
    username: raw.username || "",
    email: raw.email || "",
    avatarUrl: raw.avatarUrl || raw.avatar,
    avatar: raw.avatar,
    level: raw.level ?? 1,
    xp: raw.xp ?? 0,
    role: raw.role || "user",
    competitionId: raw.competitionId || undefined,
  };
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isAuthInitialized: false,

      isLogoutConfirmOpen: false,
      logoutConfirmTitle: "Confirm Logout",
      logoutConfirmMessage: "Are you sure you want to log out of your session?",
      logoutConfirmCallback: null,

      openLogoutConfirm: (options) =>
        set({
          isLogoutConfirmOpen: true,
          logoutConfirmTitle: options.title ?? "Confirm Logout",
          logoutConfirmMessage: options.message ?? "Are you sure you want to log out of your session?",
          logoutConfirmCallback: options.onConfirm,
        }),

      closeLogoutConfirm: () =>
        set({
          isLogoutConfirmOpen: false,
          logoutConfirmCallback: null,
        }),

      setAuth: (user) => {
        authEpoch += 1;
        if (!isOrganizerRole(user.role)) {
          clearLegacyAuthTokenStorage();
        }
        set({ user, isAuthenticated: true, isAuthInitialized: true });
        broadcastAuthEvent({ type: "AUTH_LOGIN", user });
      },

      clearAuth: () => {
        authEpoch += 1;
        clearStoredAuth();
        set({ user: null, isAuthenticated: false, isAuthInitialized: true });
        broadcastAuthEvent({ type: "AUTH_LOGOUT" });
      },

      logout: async () => {
        const role = get().user?.role;
        try {
          if (isOrganizerRole(role)) {
            await apiClient.post("/api/competitions/organizer/logout");
          } else {
            await apiClient.post("/api/auth/logout");
          }
        } catch {
          // Server unreachable - clear local state anyway.
        }

        get().clearAuth();
      },

      refreshAccessToken: async () => {
        const epoch = authEpoch;
        try {
          const res = await apiClient.get("/api/auth/me");
          if (authEpoch !== epoch) {
            set({ isAuthInitialized: true });
            return get().isAuthenticated;
          }
          const user = mapSessionUser(res.data?.user);
          if (!user) {
            get().clearAuth();
            return false;
          }
          if (!isOrganizerRole(user.role)) {
            clearLegacyAuthTokenStorage();
          }
          const previous = get().user;
          authEpoch += 1;
          set({ user, isAuthenticated: true, isAuthInitialized: true });
          if (!previous || previous.id !== user.id) {
            broadcastAuthEvent({ type: "AUTH_LOGIN", user });
          }
          return true;
        } catch (err: any) {
          if (authEpoch !== epoch) {
            set({ isAuthInitialized: true });
            return get().isAuthenticated;
          }
          const status = err?.response?.status;
          if (status === 401 || status === 403 || err?.message === "Session expired. Please log in again.") {
            try {
              const refreshRes = await apiClient.post("/api/auth/refresh");
              if (authEpoch !== epoch) {
                set({ isAuthInitialized: true });
                return get().isAuthenticated;
              }
              const user = mapSessionUser(refreshRes.data?.user);
              if (!user) {
                get().clearAuth();
                return false;
              }
              if (!isOrganizerRole(user.role)) {
                clearLegacyAuthTokenStorage();
              }
              const previous = get().user;
              authEpoch += 1;
              set({ user, isAuthenticated: true, isAuthInitialized: true });
              if (!previous || previous.id !== user.id) {
                broadcastAuthEvent({ type: "AUTH_LOGIN", user });
              }
              return true;
            } catch (refreshErr: any) {
              if (authEpoch !== epoch) {
                set({ isAuthInitialized: true });
                return get().isAuthenticated;
              }
              const refreshStatus = refreshErr?.response?.status;
              if (!refreshStatus) {
                set({ isAuthInitialized: true });
                return false;
              }
              get().clearAuth();
              return false;
            }
          }
          set({ isAuthInitialized: true });
          return false;
        }
      },
    }),
    {
      name: COMP_AUTH_STORAGE_KEY,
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
            // storage unavailable - keep in-memory state only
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
