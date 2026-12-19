"use client";

import { useEffect, useRef } from 'react';
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { useNotificationStore } from './notificationStore';
import { SOCKET_URL } from "@/shared/lib/apiClient";
import { playNotificationSound } from './notificationSound';
import { Notification } from './types';

interface NotificationPayload {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  // add real fields from your socket events
}

const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 30000;

export function useNotificationSocket() {
  const socketRef = useRef<WebSocket | null>(null);
  const { isAuthenticated } = useAuthStore();
  const { addNotification, fetchUnreadCount } = useNotificationStore();

  useEffect(() => {
    if (!isAuthenticated) {
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
      return;
    }

    let disposed = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (disposed) return;

      const wsUrl = new URL('/ws', SOCKET_URL);
      wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';

      const socket = new WebSocket(wsUrl.toString());
      socketRef.current = socket;

      socket.onopen = () => {
        attempts = 0;
        console.log('[WebSocket] Connected to notification server');
        fetchUnreadCount();
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === 'notification:new') {
            addNotification(data.data as Notification);
            if (document.hidden) {
              playNotificationSound();
            }
          } else if (data.event === 'level-up') {
            window.dispatchEvent(new CustomEvent('level-up', { detail: data.data as NotificationPayload }));
          } else if (data.event === 'features:updated') {
            window.dispatchEvent(new CustomEvent('features:updated', { detail: data.data as NotificationPayload }));
          }
        } catch (err) {
          console.error('[WebSocket] Message parsing error:', err);
        }
      };

      socket.onerror = (error) => {
        console.warn('[WebSocket] Connection error:', error);
      };

      socket.onclose = (event) => {
        console.log('[WebSocket] Disconnected:', event.reason);
        if (socketRef.current === socket) socketRef.current = null;
        if (disposed) return;
        if (!useAuthStore.getState().isAuthenticated) return;
        // Exponential backoff with jitter, capped
        const delay = Math.min(BASE_DELAY_MS * 2 ** attempts, MAX_DELAY_MS) * (0.5 + Math.random() * 0.5);
        attempts += 1;
        timer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
    };
  }, [isAuthenticated, addNotification, fetchUnreadCount]);
}
