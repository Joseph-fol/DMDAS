"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  HelpCircle,
  LogOut,
  Menu,
  Users,
} from "lucide-react";
import ThemeToggle from "@/components/portal/ThemeToggle";
import { useAuth } from "@/app/context/AuthContext";

interface SuperRepHeaderProps {
  pendingRepsCount?: number;
  openDisputesCount?: number;
  onOpenMobileMenu?: () => void;
  sidebarCollapsed: boolean;
}

const pageTitles: Record<string, string> = {
  "/super-rep/dashboard": "Department Oversight Overview",
  "/super-rep/reps": "Course Rep Management",
  "/super-rep/manuals": "Departmental Manuals Oversight",
  "/super-rep/audit": "Handover Audit & Class List",
  "/super-rep/disputes": "Disputes & Alerts",
  "/super-rep/buy-manuals": "Buy Course Manuals",
  "/super-rep/my-receipts": "My Receipts & Keycodes",
  "/super-rep/my-manuals": "My Listed Manuals",
  "/super-rep/handover-scanner": "Handover Scanner",
  "/super-rep/settlement": "Settlement & Payout",
};

export default function SuperRepHeader({
  pendingRepsCount = 0,
  openDisputesCount = 0,
  onOpenMobileMenu,
  sidebarCollapsed,
}: SuperRepHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clearAuthSession } = useAuth();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const fullName = user?.fullName || user?.name || "Super Rep";
  const firstName = fullName.trim().split(/\s+/)[0] || "Super Rep";
  const initials = firstName.charAt(0).toUpperCase();
  const department = user?.department?.trim() || "Assigned department";
  const rawLevel = user?.level?.trim() || "";
  const levelNumber = rawLevel.match(/\d+/)?.[0] || "";
  const scopeLabel = `${department} • ${
    levelNumber ? `${levelNumber} Level` : "Assigned level"
  } Oversight`;
  const totalAlerts = pendingRepsCount + openDisputesCount;

  const pageTitle = pageTitles[pathname] || "Super Rep Portal";

  const handleLogout = () => {
    clearAuthSession();
    router.replace("/signin");
  };

  return (
    <header className={`fixed inset-x-0 top-0 z-20 h-20 flex items-center justify-between gap-3 border-b border-slate-100 bg-white/95 px-4 py-3.5 backdrop-blur-sm transition-[left] duration-300 dark:border-neutral-800 dark:bg-neutral-950/95 sm:px-6 ${sidebarCollapsed ? "md:left-20" : "md:left-64"}`}>
      <div className="flex items-center gap-3 min-w-0">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            data-tour="nav-mobile-menu"
            aria-label="Open navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-zinc-300 dark:hover:bg-neutral-900 dark:hover:text-white md:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold tracking-tight text-slate-800 dark:text-white sm:text-lg">
            {pageTitle}
          </h1>
          <span
            title={scopeLabel}
            className="mt-1 inline-flex max-w-full items-center truncate rounded-full border border-[#E1193E]/15 bg-[#FFF0F3] px-2.5 py-0.5 text-[10px] font-semibold text-[#C20E30] dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
          >
            {scopeLabel}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <ThemeToggle compact />

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowNotifications((open) => !open);
              setShowProfileMenu(false);
            }}
            data-tour="nav-notification-bell"
            aria-label="View departmental alerts"
            aria-expanded={showNotifications}
            className="relative rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:text-zinc-300 dark:hover:bg-neutral-900 dark:hover:text-white"
          >
            <Bell className="h-5 w-5" />
            {totalAlerts > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#E1193E] ring-2 ring-white dark:ring-neutral-950" />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-100 bg-white py-3 shadow-xl dark:border-neutral-800 dark:bg-neutral-950">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 pb-2 dark:border-neutral-800">
                <span className="text-xs font-bold text-slate-800 dark:text-white">
                  Oversight Alerts
                </span>
                <span className="text-[11px] font-semibold text-[#E1193E]">
                  {totalAlerts} pending
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-neutral-800">
                <Link
                  href="/super-rep/reps"
                  onClick={() => setShowNotifications(false)}
                  className="flex items-center justify-between px-4 py-3 text-xs transition hover:bg-slate-50 dark:hover:bg-neutral-900"
                >
                  <div className="flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-amber-500" />
                    <span className="font-medium text-slate-700 dark:text-zinc-200">
                      Course Rep Approvals
                    </span>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    {pendingRepsCount}
                  </span>
                </Link>

                <Link
                  href="/super-rep/disputes"
                  onClick={() => setShowNotifications(false)}
                  className="flex items-center justify-between px-4 py-3 text-xs transition hover:bg-slate-50 dark:hover:bg-neutral-900"
                >
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-[#E1193E]" />
                    <span className="font-medium text-slate-700 dark:text-zinc-200">
                      Open Disputes
                    </span>
                  </div>
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-[#E1193E] dark:bg-rose-950/60 dark:text-rose-300">
                    {openDisputesCount}
                  </span>
                </Link>
              </div>
            </div>
          )}
        </div>

        <div className="relative border-l border-slate-100 pl-2 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => {
              setShowProfileMenu((open) => !open);
              setShowNotifications(false);
            }}
            aria-haspopup="menu"
            aria-expanded={showProfileMenu}
            data-tour="nav-profile-menu"
            className="flex items-center gap-2.5 rounded-xl p-1 transition-colors hover:bg-slate-50 dark:hover:bg-neutral-900"
          >
            <div
              suppressHydrationWarning
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E1193E] text-xs font-bold text-white shadow-xs"
            >
              {initials}
            </div>
            <div className="hidden flex-col text-left sm:flex">
              <span
                suppressHydrationWarning
                className="text-xs font-bold leading-tight text-slate-800 dark:text-white"
              >
                {firstName}
              </span>
              <span
                suppressHydrationWarning
                className="text-[10px] font-medium leading-none text-slate-400 dark:text-zinc-400"
              >
                Super Rep
              </span>
            </div>
            <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
          </button>

          {showProfileMenu && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-neutral-800 dark:bg-neutral-950"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowProfileMenu(false);
                  window.dispatchEvent(new Event("dmdas:start-tour"));
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-[#E1193E] transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                Take Tour
              </button>
              <Link
                role="menuitem"
                href="/help"
                onClick={() => setShowProfileMenu(false)}
                className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-neutral-900"
              >
                <HelpCircle className="h-4 w-4" />
                FAQ &amp; Feedback
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
