"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { useRouter } from "next/navigation";
import DashboardNavbar from "@/components/dashboard/navbar";
import DashboardSidebar from "@/components/dashboard/sidebar";
import DashboardTour from "@/components/DashboardTour";
import type { AuthUser } from "@/app/(rep)/types/portal";
import { resolvePostAuthRedirect, useAuth } from "@/app/context/AuthContext";
import { apiUrl } from "@/app/lib/apiUrl";

export default function StudentDashboardLayout({ children }: { children: ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const router = useRouter();
  const { user, setAuthSession, clearAuthSession } = useAuth();
  const openMobileMenu = useCallback(() => setIsSidebarOpen(true), []);
  const closeMobileMenu = useCallback(() => setIsSidebarOpen(false), []);

  useEffect(() => {
    if (
      user &&
      user.role === "student" &&
      (user.verificationStatus === "unverified" ||
        user.verificationStatus !== "verified" ||
        !user.faceCaptureUrl)
    ) {
      router.replace("/verify-account");
    }
  }, [router, user]);

  useEffect(() => {
    let active = true;

    const verifyAccess = async () => {
      const token = sessionStorage.getItem("token");
      if (!token) {
        router.replace("/signin");
        return;
      }

      const enforceUserRules = (candidate: Partial<AuthUser>): boolean => {
        if (candidate.role && candidate.role !== "student") {
          router.replace(resolvePostAuthRedirect(candidate));
          return false;
        }
        if (
          candidate.verificationStatus !== "verified" ||
          !candidate.faceCaptureUrl
        ) {
          router.replace("/verify-account");
          return false;
        }
        return true;
      };

      const rawUser = sessionStorage.getItem("Student");
      if (rawUser) {
        try {
          const parsedUser = JSON.parse(rawUser) as Partial<AuthUser>;
          if (!enforceUserRules(parsedUser)) {
            return;
          }
        } catch {
          clearAuthSession();
          router.replace("/signin");
          return;
        }
      }

      try {
        const res = await axios.get<AuthUser & { user?: Partial<AuthUser> }>(
          apiUrl("/api/student/profile"),
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!active) return;

        const freshUser: AuthUser = {
          ...(res.data as AuthUser),
          ...(res.data.user || {}),
          role: res.data.user?.role || res.data.role || "student",
        };
        setAuthSession(freshUser, token);

        if (enforceUserRules(freshUser)) {
          setIsAuthorized(true);
        }
      } catch (err) {
        if (!active) return;
        if (axios.isAxiosError(err) && err.response?.status === 401) {
          clearAuthSession();
          router.replace("/signin");
          return;
        }
        // Fallback to cached verified session only if server check is transiently offline
        if (rawUser) {
          try {
            const parsed = JSON.parse(rawUser) as Partial<AuthUser>;
            if (enforceUserRules(parsed)) {
              setIsAuthorized(true);
              return;
            }
          } catch {
            // Handled below
          }
        }
        router.replace("/verify-account");
      }
    };

    void verifyAccess();
    return () => {
      active = false;
    };
  }, [clearAuthSession, router, setAuthSession]);

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-slate-600 dark:bg-black dark:text-zinc-400">
        <div className="text-center">
          <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-[#EC003F] border-t-transparent" />
          <p className="text-xs font-medium">Verifying student access...</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-black dark:text-white lg:grid ${isSidebarCollapsed ? "lg:grid-cols-[5rem_minmax(0,1fr)]" : "lg:grid-cols-[16rem_minmax(0,1fr)]"} transition-[grid-template-columns] duration-300`}>
      {user?._id && (
        <DashboardTour
          role="student"
          userId={user._id}
          hasCompletedInDb={Boolean(user.completedTours?.student)}
          onOpenMobileMenu={openMobileMenu}
          onCloseMobileMenu={closeMobileMenu}
          mobileBreakpoint={1024}
        />
      )}
      <div className="hidden lg:block lg:sticky lg:top-0 lg:h-screen">
        <DashboardSidebar
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          collapsed={isSidebarCollapsed}
          setCollapsed={setIsSidebarCollapsed}
        />
      </div>

      <div className="flex min-w-0 flex-col">
        <DashboardNavbar
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          sidebarCollapsed={isSidebarCollapsed}
          hasSidebar
        />
        <div aria-hidden="true" className="h-[57px] shrink-0" />

        {/* Mobile sidebar */}
        <div className={`fixed inset-0 z-40 lg:hidden ${isSidebarOpen ? "block" : "hidden"}`}>
          {/* Overlay */}
          <div
            className="absolute inset-0 bg-slate-900/50 dark:bg-black/75 backdrop-blur-sm"
            onClick={() => setIsSidebarOpen(false)}
            aria-hidden="true"
          />
          {/* Sidebar */}
          <div
            className={`relative flex h-full w-72 max-w-[calc(100%-3rem)] flex-col transition-transform duration-300 ease-in-out ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"
              }`}
          >
            <DashboardSidebar
              isSidebarOpen={isSidebarOpen}
              setIsSidebarOpen={setIsSidebarOpen}
              collapsed={false}
              setCollapsed={setIsSidebarCollapsed}
            />
          </div>
        </div>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}