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

export async function getUnreadNotificationCount(
  token: string | null,
): Promise<number> {
  const response = await axios.get<{
    success: boolean;
    unreadCount: number;
  }>(
    apiUrl("/api/notifications/unread-count"),
    studentRequestConfig(token),
  );

  if (
    response.data.success !== true ||
    typeof response.data.unreadCount !== "number" ||
    !Number.isInteger(response.data.unreadCount) ||
    response.data.unreadCount < 0
  ) {
    throw new Error("The unread notification count response was invalid.");
  }

  return response.data.unreadCount;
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
