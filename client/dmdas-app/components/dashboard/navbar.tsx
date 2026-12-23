"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import ThemeToggle from "../portal/ThemeToggle";
import { useNotificationFeed } from "@/app/hooks/useNotificationFeed";

type StudentProfile = {
  firstName: string;
  role: string;
};

type DashboardNavbarProps = {
  isSidebarOpen: boolean;
  setIsSidebarOpen: (isOpen: boolean) => void;
  sidebarCollapsed?: boolean;
  hasSidebar?: boolean;
};

function getStoredProfile(): StudentProfile {
  try {
    const userDetails = sessionStorage.getItem("Student");
    if (!userDetails) return { firstName: "Student", role: "STUDENT" };

    const parsedData = JSON.parse(userDetails);
    const source = parsedData?.user || parsedData?.student || parsedData;
    const fullName = (source?.fullName || source?.name || "").trim();
    const firstName = fullName ? fullName.split(/\s+/)[0] : "Student";
    const role = source?.role || source?.userRole || "STUDENT";

    return { firstName, role: String(role).toUpperCase() };
  } catch {
    return { firstName: "Student", role: "STUDENT" };
  }
}

export default function DashboardNavbar({
  isSidebarOpen,
  setIsSidebarOpen,
  sidebarCollapsed = false,
  hasSidebar = false,
}: DashboardNavbarProps) {
  const pathname = usePathname();
  const router = useRouter();

  let title = "Dashboard";
  if (!pathname) title = "Dashboard";
  else if (pathname.includes("available-manuals")) title = "My Manuals";
  else if (pathname.includes("transaction-history")) title = "Payments";
  else if (pathname.includes("purchase-manual")) title = "Purchase Manual";
  else if (pathname.includes("my-profile-settings")) title = "Profile";
  else title = "Dashboard";

  const [profile] = useState<StudentProfile>(() => getStoredProfile());
  const { notifications, unreadCount, refreshNotifications } =
    useNotificationFeed();
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  // Derive initials for avatar
  const initials = (profile.firstName || "").split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase() || "ST";
  const sidebarOffset = hasSidebar
    ? sidebarCollapsed
      ? "lg:left-20"
      : "lg:left-64"
    : "";
  return (
    <header className={`fixed inset-x-0 top-0 z-20 h-[57px] border-b border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur transition-[left] duration-300 dark:border-neutral-800 dark:bg-neutral-950/95 sm:px-6 lg:px-8 ${sidebarOffset}`}>
      <div className="flex w-full items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Open navigation menu"
            data-tour="nav-mobile-menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-transparent bg-white text-slate-600 transition hover:border-slate-200 hover:bg-slate-50 dark:bg-neutral-900 dark:text-zinc-300 dark:hover:border-neutral-700 dark:hover:bg-neutral-800 lg:hidden"
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true"><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h10" /></svg>
          </button>

          <h2 className="text-sm font-semibold text-slate-800 dark:text-white sm:text-base">{title}</h2>
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <ThemeToggle compact />

          <div className="relative">
            <button
              type="button"
              aria-label="Notifications"
              data-tour="nav-notification-bell"
              aria-expanded={isNotificationsOpen}
              onClick={() => {
                const nextIsOpen = !isNotificationsOpen;
                setIsNotificationsOpen(nextIsOpen);
                if (nextIsOpen) void refreshNotifications();
              }}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-300 dark:hover:bg-neutral-800"
            >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
              <path d="M15 17h5l-1.4-1.4a2 2 0 0 1-.6-1.4V11a6 6 0 0 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
              <path d="M10 17a2 2 0 0 0 4 0" />
            </svg>
              {unreadCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-rose-500 px-0.5 text-[9px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {isNotificationsOpen && (
              <div className="fixed inset-x-2 top-[4.5rem] z-30 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-neutral-800 dark:bg-neutral-950 sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96 sm:max-w-[calc(100vw-2rem)]">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
                  <span className="text-xs text-slate-400">{unreadCount} unread</span>
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-8 text-center text-sm text-slate-500">
                      No notifications
                    </p>
                  ) : (
                    notifications.slice(0, 3).map((notification) => (
                      <div key={notification.id} className="border-b border-slate-100 px-4 py-3">
                        <p className="break-words text-sm font-semibold text-slate-800">{notification.title}</p>
                        <p className="mt-1 break-words text-xs text-slate-500">{notification.message}</p>
                        <p className="mt-1 text-[11px] text-slate-400">{notification.createdAt}</p>
                      </div>
                    ))
                  )}
                </div>
                <Link
                  href="/my-profile-settings?tab=notifications"
                  onClick={() => setIsNotificationsOpen(false)}
                  className="block px-4 py-3 text-center text-sm font-semibold text-rose-600 hover:bg-rose-50"
                >
                  View all
                </Link>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsProfileOpen((open) => !open)}
              className="flex items-center gap-2 rounded-xl p-1 transition hover:bg-slate-50 dark:hover:bg-neutral-900"
              aria-haspopup="menu"
              aria-expanded={isProfileOpen}
              data-tour="nav-profile-menu"
            >
              <div suppressHydrationWarning className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-rose-600 text-xs font-semibold text-white">
                {initials}
              </div>
              <div className="min-w-0 hidden flex-col leading-tight sm:flex">
                <span suppressHydrationWarning className="text-sm font-semibold dark:text-white">{profile.firstName}</span>
                <span suppressHydrationWarning className="text-xs text-slate-500 dark:text-zinc-400">{profile.role}</span>
              </div>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="hidden h-3.5 w-3.5 text-slate-400 sm:block" aria-hidden="true">
                <path d="m7 10 5 5 5-5" />
              </svg>
            </button>

            {isProfileOpen && (
              <div role="menu" className="absolute right-0 top-full mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-950">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProfileOpen(false);
                    window.dispatchEvent(new Event("dmdas:start-tour"));
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-[#E1193E] transition hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  Take Tour
                </button>
                <Link
                  role="menuitem"
                  href="/my-profile-settings"
                  onClick={() => setIsProfileOpen(false)}
                  className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-neutral-900"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
                    <circle cx="12" cy="8" r="3" />
                    <path d="M5.5 19a6.5 6.5 0 0 1 13 0" />
                  </svg>
                  Settings
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    sessionStorage.removeItem("token");
                    sessionStorage.removeItem("Student");
                    router.replace("/signin");
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
                    <path d="M10 17l5-5-5-5" />
                    <path d="M15 12H4" />
                    <path d="M20 4v16" />
                  </svg>
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}