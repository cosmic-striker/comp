# frontend/src/modules/notifications

This folder contains the notifications feature module.

## Purpose
- Provides notification UI, state management, and socket integration.
- Supports live notifications for the user dashboard.

## Files
- `NotificationItem.tsx` - Component for a single notification entry.
- `NotificationPanel.tsx` - Panel that displays a list of notifications.
- `notificationStore.ts` - State store for notification data.
- `useNotificationSocket.ts` - Hook for connecting to the notification socket.
- `types.ts` - Shared notification TypeScript types.
- `index.ts` - Public exports for notification features.

## Notes
This module is used by dashboard and user profile pages to show real-time notifications.
