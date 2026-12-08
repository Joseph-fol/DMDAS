"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getNotifications,
  getUnreadNotificationCount,
  markNotificationsRead,
} from "@/app/lib/notifications";
import type { NotificationItem } from "@/app/lib/notifications";

export function useNotificationFeed() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const unreadCountRef = useRef(0);
  const listRequestRef = useRef<Promise<void> | null>(null);
  const countRequestRef = useRef<Promise<void> | null>(null);

  const refreshNotifications = useCallback((): Promise<void> => {
    if (listRequestRef.current) return listRequestRef.current;

    const request = getNotifications(sessionStorage.getItem("token"))
      .then((result) => {
        unreadCountRef.current = result.unreadCount;
        setNotifications(result.notifications);
        setUnreadCount(result.unreadCount);
      })
      .catch((error: unknown) => {
        console.error("Unable to load notifications:", error);
      })
      .finally(() => {
        listRequestRef.current = null;
      });

    listRequestRef.current = request;
    return request;
  }, []);

  const checkUnreadCount = useCallback((): Promise<void> => {
    if (
      document.visibilityState === "hidden" ||
      countRequestRef.current
    ) {
      return countRequestRef.current ?? Promise.resolve();
    }

    const request = getUnreadNotificationCount(
      sessionStorage.getItem("token"),
    )
      .then((nextUnreadCount) => {
        const increased = nextUnreadCount > unreadCountRef.current;
        unreadCountRef.current = nextUnreadCount;
        setUnreadCount(nextUnreadCount);

        if (increased) return refreshNotifications();
      })
      .catch((error: unknown) => {
        console.error("Unable to check unread notifications:", error);
      })
      .finally(() => {
        countRequestRef.current = null;
      });

    countRequestRef.current = request;
    return request;
  }, [refreshNotifications]);

  const markAllRead = useCallback(async (): Promise<void> => {
    try {
      await markNotificationsRead(sessionStorage.getItem("token"));
      unreadCountRef.current = 0;
      setNotifications((previous) =>
        previous.map((notification) => ({ ...notification, read: true })),
      );
      setUnreadCount(0);
    } catch (error) {
      console.error("Unable to mark notifications as read:", error);
    }
  }, []);

  useEffect(() => {
    let intervalId: number | null = null;
    let refreshTimeoutId: number | null = null;

    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startPolling = () => {
      if (document.visibilityState === "hidden" || intervalId !== null) return;
      intervalId = window.setInterval(() => {
        void checkUnreadCount();
      }, 60000);
    };

    const scheduleCheck = () => {
      if (
        document.visibilityState === "hidden" ||
        refreshTimeoutId !== null
      ) {
        return;
      }

      refreshTimeoutId = window.setTimeout(() => {
        refreshTimeoutId = null;
        void checkUnreadCount();
      }, 100);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stopPolling();
        if (refreshTimeoutId !== null) {
          window.clearTimeout(refreshTimeoutId);
          refreshTimeoutId = null;
        }
        return;
      }

      startPolling();
      scheduleCheck();
    };

    startPolling();
    void checkUnreadCount();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", scheduleCheck);

    return () => {
      stopPolling();
      if (refreshTimeoutId !== null) {
        window.clearTimeout(refreshTimeoutId);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", scheduleCheck);
    };
  }, [checkUnreadCount]);

  return { notifications, unreadCount, refreshNotifications, markAllRead };
}
