"use client";

import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell } from 'lucide-react';
import { useNotificationStore } from './notificationStore';
import { NotificationItem } from './NotificationItem';

export const NotificationPanel = React.memo(function NotificationPanel() {
  const panelRef = useRef<HTMLDivElement>(null);
  
  // Use selectors to prevent unnecessary re-renders when other state changes
  const notifications = useNotificationStore(state => state.notifications);
  const isPanelOpen = useNotificationStore(state => state.isPanelOpen);
  const isLoading = useNotificationStore(state => state.isLoading);
  const hasMore = useNotificationStore(state => state.hasMore);
  const closePanel = useNotificationStore(state => state.closePanel);
  const fetchNotifications = useNotificationStore(state => state.fetchNotifications);
  const markAsRead = useNotificationStore(state => state.markAsRead);
  const markAllAsRead = useNotificationStore(state => state.markAllAsRead);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        closePanel();
      }
    }
    if (isPanelOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isPanelOpen, closePanel]);

  return (
    <AnimatePresence>
      {isPanelOpen && (
        <motion.div
          ref={panelRef}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="absolute right-0 top-full mt-2 w-80 max-h-[480px] overflow-hidden rounded-[var(--radius-xl)] border border-[var(--color-card-border)] bg-[var(--color-card)] shadow-[var(--shadow-elevation-2)] z-50 flex flex-col"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-card-border)]">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Notifications
            </h3>
            <div className="flex items-center gap-3">
              {notifications.length > 0 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    markAllAsRead();
                  }}
                  className="text-[10px] font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] uppercase tracking-wider transition-colors"
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {notifications.length === 0 && !isLoading ? (
              <div className="flex flex-col items-center justify-center py-12 px-4">
                <Bell size={32} className="text-[var(--color-muted)] mb-3" />
                <p className="text-sm text-[var(--color-muted)]">No notifications yet</p>
                <p className="text-xs text-[var(--color-muted)] opacity-70 mt-1 text-center">
                  You&apos;ll see updates here when something happens
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-[var(--color-card-border)]">
                  {notifications.map((notification) => (
                    <NotificationItem
                      key={notification.id}
                      notification={notification}
                      onMarkAsRead={markAsRead}
                    />
                  ))}
                </div>

                {hasMore && (
                  <div className="px-4 py-3 border-t border-[var(--color-card-border)]">
                    <button
                      onClick={() => fetchNotifications(false)}
                      disabled={isLoading}
                      className="w-full text-center text-xs font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] uppercase tracking-wider transition-colors disabled:opacity-50"
                    >
                      {isLoading ? 'Loading...' : 'Load more'}
                    </button>
                  </div>
                )}
              </>
            )}

            {isLoading && notifications.length === 0 && (
              <div className="flex items-center justify-center py-12">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--color-primary)] border-t-transparent" />
              </div>
            )}
          </div>

          <div className="border-t border-[var(--color-card-border)] px-4 py-2.5">
            <button
              onClick={() => {
                closePanel();
                const isProd = process.env.NODE_ENV === "production";
                const practicesUrl = (
                  process.env.NEXT_PUBLIC_PRACTICES_URL ||
                  process.env.NEXT_PUBLIC_MAIN_URL ||
                  (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
                ).replace(/\/$/, "");
                window.location.href = `${practicesUrl}/notifications`;
              }}
              className="w-full text-center text-[11px] font-bold uppercase tracking-wider text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] transition-colors"
            >
              View All Notifications
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
