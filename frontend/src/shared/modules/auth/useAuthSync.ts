"use client";

import { useEffect, useRef } from "react";
import { useAuthStore, AUTH_CHANNEL_NAME, AuthChannelEvent } from "./authStore";

/**
 * useAuthSync
 *
 * Competition-product scoped auth sync:
 *  - Rehydrates the session on mount by calling GET /api/auth/me on the
 *    Competition backend (port 5002). The browser sends the Competition
 *    cookies automatically because requests use credentials: "include".
 *  - Keeps same-origin tabs in sync through a BroadcastChannel.
 *  - Periodically re-validates the session while the tab is open.
 */

const REFRESH_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes

export function useAuthSync() {
  const refreshAccessToken = useAuthStore((s) => s.refreshAccessToken);
  const setAuth = useAuthStore((s) => s.setAuth);
  const logout = useAuthStore((s) => s.logout);
  const hasRefreshed = useRef(false);

  // 1. Session rehydration on first mount
  useEffect(() => {
    if (hasRefreshed.current) return;
    hasRefreshed.current = true;

    const { isAuthenticated } = useAuthStore.getState();
    if (isAuthenticated) {
      useAuthStore.setState({ isAuthInitialized: true });
      return;
    }

    void refreshAccessToken().finally(() => {
      useAuthStore.setState({ isAuthInitialized: true });
    });
  }, [refreshAccessToken]);

  // 2. Cross-tab BroadcastChannel sync
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);

    channel.onmessage = (event: MessageEvent<AuthChannelEvent>) => {
      const msg = event.data;
      if (!msg?.type) return;

      if (msg.type === "AUTH_LOGIN") {
        useAuthStore.setState({
          user: msg.user,
          isAuthenticated: true,
          isAuthInitialized: true,
        });
      } else if (msg.type === "AUTH_LOGOUT") {
        useAuthStore.setState({
          user: null,
          isAuthenticated: false,
          isAuthInitialized: true,
        });
      } else if (msg.type === "AUTH_REFRESH") {
        // Another tab refreshed - shared cookies already carry the session.
      }
    };

    return () => {
      channel.close();
    };
  }, [setAuth, logout]);

  // 3. Periodic silent session re-validation
  useEffect(() => {
    const interval = setInterval(() => {
      const { isAuthenticated } = useAuthStore.getState();
      if (isAuthenticated) {
        void refreshAccessToken();
      }
    }, REFRESH_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [refreshAccessToken]);
}
