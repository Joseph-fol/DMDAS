"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Download,
  HelpCircle,
  LayoutDashboard,
  PlusSquare,
  QrCode,
  ReceiptText,
  Share,
  ShoppingBag,
  Users,
  X,
} from "lucide-react";
import { usePwaInstall } from "@/app/hooks/usePwaInstall";

interface SuperRepSidebarProps {
  pendingRepsCount?: number;
  openDisputesCount?: number;
  onCloseMobile?: () => void;
  collapsed: boolean;
  setCollapsed: (isCollapsed: boolean) => void;
}

export default function SuperRepSidebar({
  pendingRepsCount = 0,
  openDisputesCount = 0,
  onCloseMobile,
  collapsed,
  setCollapsed,
}: SuperRepSidebarProps) {
  const pathname = usePathname();

  const {
    isInstalled,
    isIos,
    canNativePrompt,
    triggerInstall,
    showInstructionsModal,
    setShowInstructionsModal,
    installError,
  } = usePwaInstall();

  const oversightItems = [
    {
      name: "Overview",
      href: "/super-rep/dashboard",
      tourId: "nav-overview",
      icon: LayoutDashboard,
      badge: 0,
    },
    {
      name: "Course Reps",
      href: "/super-rep/reps",
      tourId: "nav-reps",
      icon: Users,
      badge: pendingRepsCount,
    },
    {
      name: "Departmental Manuals",
      href: "/super-rep/manuals",
      tourId: "nav-manuals",
      icon: BookOpen,
      badge: 0,
    },
    {
      name: "Handover Audit",
      href: "/super-rep/audit",
      icon: ClipboardCheck,
      badge: 0,
    },
    {
      name: "Disputes & Alerts",
      href: "/super-rep/disputes",
      tourId: "nav-disputes",
      icon: AlertTriangle,
      badge: openDisputesCount,
    },
  ];

  const personalItems = [
    {
      name: "My Listed Manuals",
      href: "/super-rep/my-manuals",
      icon: BookOpen,
    },
    {
      name: "Handover Scanner",
      href: "/super-rep/handover-scanner",
      icon: QrCode,
    },
    {
      name: "Settlement & Payout",
      href: "/super-rep/settlement",
      icon: CreditCard,
    },
    {
      name: "Buy Manuals",
      href: "/super-rep/buy-manuals",
      icon: ShoppingBag,
    },
    {
      name: "My Receipts",
      href: "/super-rep/my-receipts",
      icon: ReceiptText,
    },
    {
      name: "FAQ & Feedback",
      href: "/help",
      icon: HelpCircle,
    },
  ];

  const renderLink = (item: {
    name: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    tourId?: string;
  }) => {
    const isActive =
      pathname === item.href ||
      (item.href !== "/super-rep/dashboard" && pathname?.startsWith(item.href));
    const Icon = item.icon;

    return (
      <Link
        key={item.href}
        href={item.href}
        data-tour={item.tourId}
        onClick={onCloseMobile}
        title={collapsed ? item.name : undefined}
        className={`group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
          isActive
            ? "bg-[#FFF0F3] font-semibold text-[#E1193E] dark:bg-[#E1193E]/15 dark:text-[#ff4d6d]"
            : "text-[#64748B] hover:bg-slate-50 hover:text-[#1E293B] dark:text-zinc-400 dark:hover:bg-neutral-900 dark:hover:text-white"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <Icon
            className={`h-4 w-4 shrink-0 transition-colors ${
              isActive
                ? "text-[#E1193E] dark:text-[#ff4d6d]"
                : "text-[#64748B] group-hover:text-[#1E293B] dark:text-zinc-400 dark:group-hover:text-white"
            }`}
          />
          {!collapsed && <span className="truncate">{item.name}</span>}
        </div>

        {!collapsed && item.badge && item.badge > 0 ? (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E1193E] px-1.5 text-[10px] font-bold text-white shrink-0">
            {item.badge}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <>
      <aside
        className={`sticky top-0 z-30 flex h-screen flex-col justify-between border-r border-slate-100 bg-white transition-all duration-300 dark:border-neutral-800 dark:bg-neutral-950 ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        <div className="flex-1 overflow-y-auto p-4">
          <div className="flex items-center justify-between">
            <Link
              href="/super-rep/dashboard"
              onClick={onCloseMobile}
              className="flex items-center gap-2.5 overflow-hidden"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                <Image
                  src="/dmdas-logo.png"
                  alt="DMDAS logo"
                  width={36}
                  height={36}
                  className="h-9 w-9 object-contain"
                />
              </div>
              {!collapsed && (
                <div className="flex min-w-0 flex-col">
                  <span className="text-md font-bold leading-none tracking-tight text-slate-800 dark:text-white">
                    DMDAS
                  </span>
                  <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider leading-none text-[#E1193E]">
                    SUPER REP
                  </span>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setCollapsed(!collapsed)}
              aria-label="Toggle sidebar collapse"
              className="hidden h-6 w-6 items-center justify-center rounded-lg bg-slate-50 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:bg-neutral-900 dark:text-zinc-400 dark:hover:bg-neutral-800 dark:hover:text-white md:flex"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronLeft className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <nav className="mt-6 space-y-1">
            {oversightItems.map((item) => renderLink(item))}
          </nav>

          <div className="my-4 border-t border-slate-100 pt-4 dark:border-neutral-800">
            {!collapsed && (
              <p className="mb-2 px-3.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                Personal Tools
              </p>
            )}
            <nav className="space-y-1">
              {personalItems.map((item) => renderLink(item))}
            </nav>
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 p-4 dark:border-neutral-800">
          {!isInstalled && (
            <button
              type="button"
              onClick={() => void triggerInstall()}
              title={collapsed ? "Download DMDAS App" : undefined}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E1193E]/25 bg-[#FFF0F3] px-3 py-2.5 text-xs font-bold text-[#E1193E] transition hover:bg-[#ffe3e9] dark:border-rose-900/50 dark:bg-[#E1193E]/15 dark:text-[#ff4d6d] dark:hover:bg-[#E1193E]/25"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!collapsed && (
                <span>
                  {canNativePrompt ? "Install DMDAS App" : "Download DMDAS App"}
                </span>
              )}
            </button>
          )}
        </div>
      </aside>

      {showInstructionsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install DMDAS App Instructions"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs dark:bg-black/75"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Install DMDAS App
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  Add DMDAS to your home screen for quick departmental oversight and offline receipts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructionsModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-neutral-900"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs text-slate-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-300">
              {isIos ? (
                <>
                  <p className="flex items-center gap-2">
                    <Share className="h-4 w-4 shrink-0 text-[#E1193E]" />
                    <span>
                      1. Tap the <strong>Share</strong> icon in Safari.
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <PlusSquare className="h-4 w-4 shrink-0 text-[#E1193E]" />
                    <span>
                      2. Select <strong>Add to Home Screen</strong>.
                    </span>
                  </p>
                </>
              ) : (
                <p>
                  Open your browser menu (&#8942;) and tap{" "}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
              )}
              {installError && (
                <p className="text-rose-500 font-medium">{installError}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
