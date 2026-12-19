import { create } from 'zustand';
import apiClient from "@/shared/lib/apiClient";
import { Notification, PaginatedResponse } from './types';

interface NotificationState {
  notifications: Notification[];
  unreadCount: number;
  isPanelOpen: boolean;
  isLoading: boolean;
  hasMore: boolean;
  cursor: string | null;

  addNotification: (n: Notification) => void;
  fetchNotifications: (reset?: boolean) => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  fetchUnreadCount: () => Promise<void>;
  togglePanel: () => void;
  closePanel: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  isPanelOpen: false,
  isLoading: false,
  hasMore: false,
  cursor: null,

  addNotification: (n: Notification) => {
    set((state) => ({
      notifications: [n, ...state.notifications],
      unreadCount: state.unreadCount + 1,
    }));
  },

  fetchNotifications: async (reset = false) => {
    const { cursor, notifications, isLoading } = get();
    if (isLoading) return;

    set({ isLoading: true });

    try {
      const params: Record<string, string> = { limit: '20' };
      if (!reset && cursor) {
        params.cursor = cursor;
      }

      const { data } = await apiClient.get<PaginatedResponse>('/api/notifications', { params });

      set({
        notifications: reset ? data.notifications : [...notifications, ...data.notifications],
        hasMore: data.hasMore,
        cursor: data.cursor,
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
    }
  },

  markAsRead: async (id: string) => {
    try {
      await apiClient.patch(`/api/notifications/${id}/read`);

      set((state) => ({
        notifications: state.notifications.map((n) =>
          n.id === id ? { ...n, read: true } : n
        ),
        unreadCount: Math.max(0, state.unreadCount - 1),
      }));
    } catch (err) {
      console.error('[Notifications] markAsRead failed:', err);
    }
  },

  markAllAsRead: async () => {
    try {
      await apiClient.patch('/api/notifications/read-all');

      set({
        notifications: get().notifications.map((n) => ({ ...n, read: true })),
        unreadCount: 0,
      });
    } catch (err) {
      console.error('[Notifications] markAllAsRead failed:', err);
    }
  },

  fetchUnreadCount: async () => {
    try {
      const { data } = await apiClient.get<{ count: number }>('/api/notifications/unread-count');
      set({ unreadCount: data.count });
    } catch {
      // silently fail
    }
  },

  togglePanel: () => {
    const { isPanelOpen, fetchNotifications } = get();
    if (!isPanelOpen) {
      fetchNotifications(true);
    }
    set({ isPanelOpen: !isPanelOpen });
  },

  closePanel: () => set({ isPanelOpen: false }),
}));
