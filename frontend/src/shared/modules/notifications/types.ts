export type NotificationCategory = 'challenge' | 'alert' | 'update' | 'maintenance' | 'team';

export type NotificationType =
  | 'challenge-solved'
  | 'rank-change'
  | 'new-challenge'
  | 'announcement'
  | 'competition-alert'
  | 'team-invite'
  | 'team-message'
  | 'team-join'
  | 'team-kick'
  | 'motivational-quote'
  | 'maintenance'
  | 'admin-fix'
  | 'custom';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface PaginatedResponse {
  notifications: Notification[];
  total: number;
  hasMore: boolean;
  cursor: string | null;
}
