"use client";

import React, { useCallback, useState } from 'react';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import PortalSidebar from './PortalSidebar';
import PortalHeader from './PortalHeader';
import RepVerificationBanner from '../RepVerificationBanner';
import { ToastProvider } from '@/context/ToastContext';
import DashboardTour from '@/components/DashboardTour';
import { useAuth } from '@/app/context/AuthContext';

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const router = useRouter();
  const { user } = useAuth();
  const openMobileMenu = useCallback(() => setMobileMenuOpen(true), []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  useEffect(() => {
    const token = sessionStorage.getItem("token");
    const storedUser = sessionStorage.getItem("Student");
    if (!token) {
      router.replace("/signin");
      return;
    }
    try {
      const user = JSON.parse(storedUser || "{}") as { role?: string };
      if (user.role === "super_rep") {
        router.replace("/super-rep/dashboard");
        return;
      }
      if (
        user.role !== "rep" &&
        user.role !== "superRep" &&
        user.role !== "admin"
      ) {
        router.replace("/dashboard");
      }
    } catch {
      router.replace("/signin");
    }
  }, [router]);

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-black flex text-slate-800 dark:text-white font-sans antialiased selection:bg-red-100 selection:text-[#E1193E]">
        {user?.role === "rep" && user._id && (
          <DashboardTour
            role="rep"
            userId={user._id}
            hasCompletedInDb={Boolean(user.completedTours?.rep)}
            onOpenMobileMenu={openMobileMenu}
            onCloseMobileMenu={closeMobileMenu}
          />
        )}
        {/* Desktop Sidebar */}
        <div className="hidden md:block shrink-0">
          <PortalSidebar
            collapsed={sidebarCollapsed}
            setCollapsed={setSidebarCollapsed}
          />
        </div>

        {/* Mobile Sidebar Overlay & Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-slate-900/50 dark:bg-black/75 backdrop-blur-xs transition-opacity"
              onClick={() => setMobileMenuOpen(false)}
            />
            {/* Sidebar content */}
            <div className="relative z-10 w-72 max-w-xs h-full bg-white dark:bg-neutral-950 shadow-2xl flex flex-col">
              <PortalSidebar
                onCloseMobile={() => setMobileMenuOpen(false)}
                collapsed={sidebarCollapsed}
                setCollapsed={setSidebarCollapsed}
              />
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto min-h-screen">
          <PortalHeader
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            sidebarCollapsed={sidebarCollapsed}
          />
          <div aria-hidden="true" className="h-[69px] shrink-0" />
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            <RepVerificationBanner />
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
