import axios from "axios";
import { apiUrl } from "./apiUrl";
import { studentRequestConfig } from "./studentApi";

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  type?: string;
  read: boolean;
};

export type NotificationList = {
  notifications: NotificationItem[];
  unreadCount: number;
};

export async function getNotifications(
  token: string | null,
): Promise<NotificationList> {
  const response = await axios.get<{
    notifications?: NotificationItem[];
    unreadCount?: number;
  }>(
    apiUrl("/api/notifications"),
    studentRequestConfig(token),
  );
  const notifications = response.data.notifications ?? [];
  return {
    notifications,
    unreadCount:
      typeof response.data.unreadCount === "number"
        ? response.data.unreadCount
        : notifications.filter((notification) => !notification.read).length,
  };
}

export async function markNotificationsRead(
  token: string | null,
): Promise<void> {
  await axios.patch(
    apiUrl("/api/notifications/read"),
    {},
    studentRequestConfig(token),
  );
}
