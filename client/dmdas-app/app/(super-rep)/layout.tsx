"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ToastProvider } from "@/context/ToastContext";
import RepVerificationBanner from "@/app/(rep)/components/RepVerificationBanner";
import SuperRepSidebar from "./components/SuperRepSidebar";
import SuperRepHeader from "./components/SuperRepHeader";
import { fetchSuperRepOverview } from "./lib/superRepApi";
import type { AuthUser } from "@/app/(rep)/types/portal";
import { useAuth } from "@/app/context/AuthContext";
import DashboardTour from "@/components/DashboardTour";

export default function SuperRepRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [pendingRepsCount, setPendingRepsCount] = useState(0);
  const [openDisputesCount, setOpenDisputesCount] = useState(0);
  const openMobileMenu = useCallback(() => setMobileMenuOpen(true), []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);

  const loadBadgeCounts = useCallback(async () => {
    try {
      const overview = await fetchSuperRepOverview();
      setPendingRepsCount(overview.pendingRepsCount || 0);
      setOpenDisputesCount(overview.openDisputesCount || 0);
    } catch {
      // Non-blocking badge sync
    }
  }, []);

  useEffect(() => {
    let active = true;

    const validateAccess = async () => {
      const token =
        typeof window !== "undefined" ? sessionStorage.getItem("token") : null;
      const rawUser =
        typeof window !== "undefined" ? sessionStorage.getItem("Student") : null;

      if (!token) {
        router.replace("/signin");
        return;
      }

      try {
        const parsed = JSON.parse(rawUser || "{}") as Partial<AuthUser>;
        if (parsed.role === "rep") {
          router.replace("/dashboard-rep");
          return;
        }
        if (
          parsed.role !== "super_rep" &&
          parsed.role !== "superRep" &&
          parsed.role !== "admin"
        ) {
          router.replace("/dashboard");
          return;
        }
      } catch {
        router.replace("/signin");
        return;
      }

      if (active) {
        setAuthorized(true);
        void loadBadgeCounts();
      }
    };

    void validateAccess();

    const handleRefresh = () => {
      void loadBadgeCounts();
    };
    window.addEventListener("dmdas:super-rep-refresh", handleRefresh);

    return () => {
      active = false;
      window.removeEventListener("dmdas:super-rep-refresh", handleRefresh);
    };
  }, [loadBadgeCounts, router]);

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-slate-600 dark:bg-black dark:text-zinc-400">
        <div className="text-center">
          <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-[#E1193E] border-t-transparent" />
          <p className="text-xs font-medium">Loading Super Rep portal...</p>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-[#F8FAFC] font-sans text-slate-900 antialiased selection:bg-red-100 selection:text-[#E1193E] dark:bg-black dark:text-white">
        {user?._id && (
          <DashboardTour
            role="super_rep"
            userId={user._id}
            hasCompletedInDb={Boolean(user.completedTours?.super_rep)}
            onOpenMobileMenu={openMobileMenu}
            onCloseMobileMenu={closeMobileMenu}
          />
        )}
        <div className="hidden shrink-0 md:block">
          <SuperRepSidebar
            pendingRepsCount={pendingRepsCount}
            openDisputesCount={openDisputesCount}
            collapsed={sidebarCollapsed}
            setCollapsed={setSidebarCollapsed}
          />
        </div>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity dark:bg-black/75"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 flex h-full w-72 max-w-xs flex-col bg-white shadow-2xl dark:bg-neutral-950">
              <SuperRepSidebar
                pendingRepsCount={pendingRepsCount}
                openDisputesCount={openDisputesCount}
                onCloseMobile={() => setMobileMenuOpen(false)}
                collapsed={sidebarCollapsed}
                setCollapsed={setSidebarCollapsed}
              />
            </div>
          </div>
        )}

        <div className="flex min-h-screen min-w-0 flex-1 flex-col overflow-y-auto">
          <SuperRepHeader
            pendingRepsCount={pendingRepsCount}
            openDisputesCount={openDisputesCount}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            sidebarCollapsed={sidebarCollapsed}
          />
          <div aria-hidden="true" className="h-20 shrink-0" />
          <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
            <RepVerificationBanner />
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
