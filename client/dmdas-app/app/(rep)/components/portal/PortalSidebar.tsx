"use client";

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  BookOpen,
  Users,
  Package,
  MessageSquare,
  CreditCard,
  Clock,
  BarChart2,
  ShoppingCart,
  Receipt,
  ChevronLeft,
  ChevronRight,
  Settings,
  HelpCircle,
} from 'lucide-react';
import Image from 'next/image';
import PwaInstallAction from '@/app/components/portal/PwaInstallAction';

interface PortalSidebarProps {
  onCloseMobile?: () => void;
  collapsed: boolean;
  setCollapsed: (isCollapsed: boolean) => void;
}

const navItems = [
  { name: 'Dashboard', href: '/dashboard-rep', icon: Home, tourId: 'nav-overview' },
  { name: 'Manuals', href: '/manuals', icon: BookOpen, tourId: 'nav-manuals' },
  { name: 'Buy Manuals', href: '/buy-manuals', icon: ShoppingCart },
  { name: 'My Receipts', href: '/my-receipts', icon: Receipt },
  { name: 'Students', href: '/students', icon: Users, tourId: 'nav-sales' },
  { name: 'Keycode Verification', href: '/keycode-verification', icon: Package, tourId: 'nav-scan' },
  { name: 'Messages', href: '/messages', icon: MessageSquare, badge: 2 },
  { name: 'Settlement & Payout', href: '/settlement', icon: CreditCard, tourId: 'nav-payouts' },
  { name: 'History', href: '/history', icon: Clock },
  { name: 'Reports', href: '/reports', icon: BarChart2, tourId: 'nav-reports' },
  { name: 'FAQ & Feedback', href: '/help', icon: HelpCircle },
  { name: 'Settings', href: '/settings', icon: Settings },
];

export default function PortalSidebar({
  onCloseMobile,
  collapsed,
  setCollapsed,
}: PortalSidebarProps) {
  const pathname = usePathname();
  const toggleCollapsed = () => setCollapsed(!collapsed);

  return (
    <aside
      className={`bg-white dark:bg-neutral-950 border-r border-slate-100 dark:border-neutral-800 flex flex-col justify-between transition-all duration-300 h-screen sticky top-0 z-30 ${
        collapsed ? 'w-20' : 'w-64'
      }`}
    >
      {/* Top Header / Logo */}
      <div className="p-4">
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard-rep"
            onClick={onCloseMobile}
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <div className="w-9 h-9 flex items-center justify-center shrink-0">
              <Image
                src="/dmdas-logo.png"
                alt="DMDAS logo"
                width={36}
                height={36}
                className="h-9 w-9 object-contain"
              />
            </div>

            {!collapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-slate-800 dark:text-white text-md tracking-tight leading-none">
                  DMDAS
                </span>
                <span className="text-[10px] text-slate-400 dark:text-zinc-400 font-medium leading-none mt-1">
                  REP PORTAL
                </span>
              </div>
            )}
          </Link>

          <button
            onClick={toggleCollapsed}
            aria-label="Toggle sidebar collapse"
            className="hidden md:flex w-6 h-6 items-center justify-center rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-400 hover:text-slate-600 dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:text-zinc-400 dark:hover:text-white transition-colors"
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Navigation links */}
        <nav className="mt-6 space-y-1">
          {navItems.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href !== '/dashboard-rep' && pathname?.startsWith(item.href));

            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                href={item.href}
                data-tour={item.tourId}
                onClick={onCloseMobile}
                title={collapsed ? item.name : undefined}
                className={`group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[#FFF0F3] text-[#E1193E] font-semibold dark:bg-[#E1193E]/15 dark:text-[#ff4d6d]'
                    : 'text-[#64748B] hover:text-[#1E293B] hover:bg-slate-50 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-neutral-900'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive ? 'text-[#E1193E] dark:text-[#ff4d6d]' : 'text-[#64748B] group-hover:text-[#1E293B] dark:text-zinc-400 dark:group-hover:text-white'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.name}</span>}
                </div>

                {!collapsed && item.badge !== undefined && (
                  <span className="w-5 h-5 rounded-full bg-[#E1193E] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Section */}
      <div className="p-4 space-y-4">
        <PwaInstallAction collapsed={collapsed} />

        {/* Need Help Card */}
        {!collapsed && (
          <div className="bg-[#F8FAFC] border border-slate-100 dark:bg-neutral-900 dark:border-neutral-800 rounded-2xl p-3.5">
            <h4 className="text-xs font-semibold text-slate-800 dark:text-white">Need Help?</h4>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
              Contact support for assistance
            </p>
            <a
              href="mailto:support@dmdas.com.ng"
              className="text-[11px] font-semibold text-[#E1193E] hover:underline mt-2 inline-flex items-center gap-1"
            >
              Get Support &rarr;
            </a>
          </div>
        )}

      </div>
    </aside>
  );
}
