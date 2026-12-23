"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import PwaInstallAction from "@/app/components/portal/PwaInstallAction";

const navigationItems = [
  {
    label: "Dashboard",
    href: "/dashboard",
    tourId: "nav-overview",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <rect x="4" y="4" width="6" height="6" rx="1.5" />
        <rect x="14" y="4" width="6" height="6" rx="1.5" />
        <rect x="4" y="14" width="6" height="6" rx="1.5" />
        <rect x="14" y="14" width="6" height="6" rx="1.5" />
      </svg>
    ),
  },
  {
    label: "My Manuals",
    href: "/available-manuals",
    tourId: "nav-manuals",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path d="M4 19a2 2 0 0 1 2-2h13" />
        <path d="M6 5h14v14H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" />
      </svg>
    ),
  },

  {
    label: "Purchase Manual",
    href: "/purchase-manual",
    tourId: "nav-purchase",
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="1em"
        height="1em"
        viewBox="0 0 24 24"
      >
        <path d="M0 0h24v24H0z" fill="none" />
        <g
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
        >
          <path
            fill="currentColor"
            d="M19.5 22a1.5 1.5 0 1 0 0-3a1.5 1.5 0 0 0 0 3m-10 0a1.5 1.5 0 1 0 0-3a1.5 1.5 0 0 0 0 3"
          />
          <path d="M5 4h17l-2 11H7zm0 0c-.167-.667-1-2-3-2m18 13H5.23c-1.784 0-2.73.781-2.73 2s.946 2 2.73 2H19.5" />
        </g>
      </svg>
    ),
  },

  {
    label: "Payments",
    href: "/transaction-history",
    tourId: "nav-receipts",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path d="M12 8v5l3 2" />
        <circle cx="12" cy="12" r="8" />
      </svg>
    ),
  },
  {
    label: "FAQ & Feedback",
    href: "/help",
    tourId: "nav-help",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5" />
        <line x1="12" y1="16.5" x2="12.01" y2="16.5" />
      </svg>
    ),
  },
  {
    label: "Settings",
    href: "/my-profile-settings",
    tourId: "nav-settings",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-2.6V20a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L7.6 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 6.4 14H6v-2.6h.4A1.7 1.7 0 0 0 8 10.4a1.7 1.7 0 0 0-.3-1.9L7.6 8.4l1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 12.4 5v-.2H15V5a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2V15H21a1.7 1.7 0 0 0-1.6 0Z" />
      </svg>
    ),
  },
];

type DashboardSidebarProps = {
  isSidebarOpen: boolean;
  setIsSidebarOpen: (isOpen: boolean) => void;
  collapsed: boolean;
  setCollapsed: (isCollapsed: boolean) => void;
};

export default function DashboardSidebar({
  setIsSidebarOpen,
  collapsed,
  setCollapsed,
}: DashboardSidebarProps) {
  const pathname = usePathname();

  const logout = () => {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("Student");
    setIsSidebarOpen(false);
    window.location.href = "/signin";
  };

  return (
    <aside
      className={`flex h-screen flex-col justify-between border-r border-slate-100 bg-white dark:border-neutral-800 dark:bg-neutral-950 transition-all duration-300 ${collapsed ? "w-20" : "w-64"
        }`}
    >
      <div className="p-4">
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard"
            onClick={() => setIsSidebarOpen(false)}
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
                <span className="text-md font-bold leading-none tracking-tight text-slate-800">DMDAS</span>
                <span className="mt-1 text-[10px] font-medium leading-none text-slate-400">STUDENT PORTAL</span>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Toggle sidebar collapse"
            className="hidden h-6 w-6 items-center justify-center rounded-lg bg-slate-50 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:bg-neutral-900 dark:text-zinc-400 dark:hover:bg-neutral-800 dark:hover:text-white md:flex"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
        </div>

        <nav className="mt-6 space-y-1">
          {navigationItems.map((item) => {
            const isActive =
              item.href === "/dashboard"
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                data-tour={item.tourId}
                title={collapsed ? item.label : undefined}
                onClick={() => setIsSidebarOpen(false)}
                aria-current={isActive ? "page" : undefined}
                className={`group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${isActive
                    ? "bg-[#FFF0F3] font-semibold text-[#E1193E] dark:bg-[#E1193E]/15 dark:text-[#ff4d6d]"
                    : "text-[#64748B] hover:bg-slate-50 hover:text-[#1E293B] dark:text-zinc-400 dark:hover:bg-neutral-900 dark:hover:text-white"
                  }`}
              >
                <span className={`h-4 w-4 shrink-0 ${isActive ? "text-[#E1193E] dark:text-[#ff4d6d]" : "text-[#64748B] group-hover:text-[#1E293B] dark:text-zinc-400 dark:group-hover:text-white"}`}>
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 p-4">
        <PwaInstallAction collapsed={collapsed} />

        {!collapsed && (
          <div className="rounded-2xl border border-slate-100 bg-[#F8FAFC] p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
            <h4 className="text-xs font-semibold text-slate-800 dark:text-white">Need Help?</h4>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-zinc-400">
              Contact support for assistance
            </p>
            <Link
              href="/help"
              className="mt-2 inline-flex items-center text-[11px] font-semibold text-[#E1193E] hover:underline"
            >
              FAQ &amp; Feedback &rarr;
            </Link>
          </div>
        )}

        <button
          type="button"
          onClick={logout}
          title={collapsed ? "Logout" : undefined}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-rose-500 transition-colors hover:bg-rose-50"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4 shrink-0" aria-hidden="true">
            <path d="M10 17l5-5-5-5" />
            <path d="M15 12H4" />
            <path d="M20 4v16" />
          </svg>
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  );
}
