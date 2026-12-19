"use client";

import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Target, AlertTriangle, Info, Wrench, Users } from 'lucide-react';
import { Notification, NotificationCategory } from './types';
import { useNotificationStore } from './notificationStore';
import { useHydrated } from "@/shared/hooks/useHydrated";

const categoryIcons: Record<NotificationCategory, React.ComponentType<{ size?: number; className?: string }>> = {
  challenge: Target,
  alert: AlertTriangle,
  update: Info,
  maintenance: Wrench,
  team: Users,
};

function getRelativeTime(dateStr: string): string {
  const now = Date.now();
  const date = new Date(dateStr).getTime();
  const diff = now - date;

  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return 'just now';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return new Date(dateStr).toLocaleDateString();
}

interface NotificationItemProps {
  notification: Notification;
  onMarkAsRead: (id: string) => void;
}

export function NotificationItem({ notification, onMarkAsRead }: NotificationItemProps) {
  const Icon = categoryIcons[notification.category] || Info;
  const router = useRouter();
  const { closePanel } = useNotificationStore();
  const hydrated = useHydrated();

  const handleClick = () => {
    if (!notification.read) {
      onMarkAsRead(notification.id);
    }
    closePanel();
    const isProd = process.env.NODE_ENV === "production";
    const practicesUrl = (
      process.env.NEXT_PUBLIC_PRACTICES_URL ||
      process.env.NEXT_PUBLIC_MAIN_URL ||
      (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
    ).replace(/\/$/, "");
    window.location.href = `${practicesUrl}/notifications`;
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      onClick={handleClick}
      className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
        notification.read
          ? 'bg-transparent hover:bg-white/5'
          : 'border-l-2 border-purple-500 bg-purple-500/5 hover:bg-purple-500/10'
      }`}
    >
      <div className={`mt-0.5 flex-shrink-0 ${notification.read ? 'text-gray-600' : 'text-purple-400'}`}>
        <Icon size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium truncate ${notification.read ? 'text-gray-400' : 'text-white'}`}>
          {notification.title}
        </p>
        <p className={`text-xs mt-0.5 line-clamp-2 ${notification.read ? 'text-gray-600' : 'text-gray-400'}`}>
          {notification.message}
        </p>
        <p className="text-[10px] text-gray-500 mt-1">
          {hydrated ? getRelativeTime(notification.createdAt) : new Date(notification.createdAt).toLocaleDateString()}
        </p>
      </div>
      {!notification.read && (
        <div className="mt-2 h-2 w-2 flex-shrink-0 rounded-full bg-purple-500" />
      )}
    </motion.div>
  );
}
