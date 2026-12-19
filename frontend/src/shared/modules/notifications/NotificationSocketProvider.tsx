"use client";

import { useNotificationSocket } from "./useNotificationSocket";

/** Mounts the notification socket once for the whole app (survives page/navbar remounts). */
export function NotificationSocketProvider() {
  useNotificationSocket();
  return null;
}
