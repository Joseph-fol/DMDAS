"use client";

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, Menu, Check, ChevronDown, Settings, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRepProfile } from '@/app/lib/repProfile';
import { getNotifications, markNotificationsRead, NotificationItem } from '@/app/lib/notifications';
import ThemeToggle from '@/components/portal/ThemeToggle';

interface PortalHeaderProps {
  onOpenMobileMenu?: () => void;
}

const pageTitles: Record<string, string> = {
  '/dashboard-rep': 'Dashboard',
  '/manuals': 'My Manuals',
  '/buy-manuals': 'Buy Manuals',
  '/my-receipts': 'My Receipts',
  '/students': 'Students',
  '/keycode-verification': 'Keycode Verification',
  '/settlement': 'Settlement & Payout',
  '/history': 'History',
  '/reports': 'Reports',
  '/messages': 'Messages',
  '/settings': 'Settings',
};

export default function PortalHeader({ onOpenMobileMenu }: PortalHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { firstName } = useRepProfile();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const pageTitle = pageTitles[pathname] || 'Dashboard';
  const initials = firstName.charAt(0).toUpperCase();

  useEffect(() => {
    let active = true;

    const loadNotifications = async () => {
      try {
        const result = await getNotifications(sessionStorage.getItem('token'));
        if (active) {
          setNotifications(result.notifications);
          setUnreadCount(result.unreadCount);
        }
      } catch (error) {
        console.error('Unable to load rep notifications:', error);
      }
    };

    void loadNotifications();
    const intervalId = window.setInterval(() => {
      void loadNotifications();
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const markAllRead = async () => {
    try {
      await markNotificationsRead(sessionStorage.getItem('token'));
      setNotifications((previous) =>
        previous.map((notification) => ({ ...notification, read: true })),
      );
      setUnreadCount(0);
    } catch (error) {
      console.error('Unable to mark rep notifications as read:', error);
    }
  };

  const logout = () => {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('Student');
    router.replace('/signin');
  };

  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-100 dark:bg-neutral-950/95 dark:border-neutral-800 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
      {/* Left Title / Mobile Hamburger */}
      <div className="flex items-center gap-3">
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            className="md:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-50 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-neutral-900 focus:outline-none"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <h1 className="text-base sm:text-lg font-semibold text-slate-800 dark:text-white tracking-tight">
          {pageTitle}
        </h1>
      </div>

      {/* Right User Actions */}
      <div className="flex items-center gap-2 sm:gap-3">
        <ThemeToggle compact />

        {/* Notification Bell */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-50 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-neutral-900 transition-colors"
            aria-label={`View notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-[#E1193E] px-0.5 text-[9px] font-bold text-white dark:border-neutral-950">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Notifications Dropdown */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-neutral-950 rounded-2xl shadow-xl border border-slate-100 dark:border-neutral-800 py-3 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
              <div className="flex items-center justify-between px-4 pb-2 border-b border-slate-100">
                <span className="text-xs font-bold text-slate-800">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    onClick={() => void markAllRead()}
                    className="text-[11px] text-[#E1193E] hover:underline font-medium flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" /> Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-50">
                {notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-slate-500">
                    No notifications
                  </p>
                ) : notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 text-xs hover:bg-slate-50 transition-colors ${
                      !n.read ? 'bg-red-50/30' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">{n.title}</span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-500 mt-0.5">{n.message}</p>
                  </div>
                ))}
              </div>
              <div className="pt-2 px-4 border-t border-slate-100 text-center">
                <Link
                  href="/history"
                  onClick={() => setShowNotifications(false)}
                  className="text-xs font-semibold text-[#E1193E] hover:underline"
                >
                  View full activity history &rarr;
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* User Profile */}
        <div className="relative pl-2 border-l border-slate-100 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => setShowProfileMenu((open) => !open)}
            className="flex items-center gap-2.5 rounded-xl p-1 transition-colors hover:bg-slate-50 dark:hover:bg-neutral-900"
            aria-haspopup="menu"
            aria-expanded={showProfileMenu}
          >
            <div className="w-8 h-8 rounded-full bg-[#E1193E] text-white font-bold text-xs flex items-center justify-center shadow-xs">
              {initials}
            </div>
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-bold text-slate-800 dark:text-white leading-tight">
                {firstName}
              </span>
              <span className="text-[10px] text-slate-400 dark:text-zinc-400 font-medium leading-none">
                Course Rep
              </span>
            </div>
            <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-slate-400" />
          </button>

          {showProfileMenu && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-950"
            >
              <Link
                role="menuitem"
                href="/settings"
                onClick={() => setShowProfileMenu(false)}
                className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-neutral-900"
              >
                <Settings className="w-4 h-4" />
                Settings
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={logout}
                className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-rose-600 transition-colors hover:bg-rose-50"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
