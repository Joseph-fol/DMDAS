"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { driver, type DriveStep, type Driver } from "driver.js";
import { apiUrl } from "@/app/lib/apiUrl";

export type TourRole = "student" | "rep" | "super_rep";

type TourSection = "navbar" | "main" | "sidebar";

type TourStep = {
  selector: string;
  section: TourSection;
  title: string;
  description: string;
  mobileOnly?: boolean;
};

const navbarSteps: TourStep[] = [
  {
    selector: '[data-tour="nav-notification-bell"]',
    section: "navbar",
    title: "Stay up to date",
    description:
      "Open notifications to see payment confirmations, disputes, freezes, and other important alerts.",
  },
  {
    selector: '[data-tour="nav-profile-menu"]',
    section: "navbar",
    title: "Your account menu",
    description:
      "Find your account details and role, sign out, or choose Take Tour whenever you want a refresher.",
  },
  {
    selector: '[data-tour="nav-mobile-menu"]',
    section: "navbar",
    title: "Open your dashboard menu",
    description:
      "On a phone, tap here to open the navigation drawer and move between dashboard sections.",
    mobileOnly: true,
  },
];

const stepsByRole: Record<TourRole, TourStep[]> = {
  student: [
    {
      selector: '[data-tour="section-student-stats"]',
      section: "main",
      title: "Your manual activity at a glance",
      description:
        "These cards show manuals available to you, confirmed purchases, active QR keycodes, and manuals you have collected.",
    },
    {
      selector: '[data-tour="section-quick-actions"]',
      section: "main",
      title: "Browse and get started",
      description:
        "Browse manuals here, then pay online to receive a receipt and a QR keycode for collection.",
    },
    {
      selector: '[data-tour="nav-overview"]',
      section: "sidebar",
      title: "Return to your overview",
      description:
        "Use Dashboard to come back to your activity summary at any time.",
    },
    {
      selector: '[data-tour="nav-manuals"]',
      section: "sidebar",
      title: "Browse your manuals",
      description:
        "Find available manuals, check your purchases, and open the QR keycode you need when collecting a manual.",
    },
    {
      selector: '[data-tour="nav-purchase"]',
      section: "sidebar",
      title: "Purchase a manual online",
      description:
        "Choose Purchase Manual to browse the catalogue and pay securely for a manual.",
    },
    {
      selector: '[data-tour="nav-receipts"]',
      section: "sidebar",
      title: "Check receipts and payments",
      description:
        "Open Payments to review online payment confirmations and find your transaction receipts.",
    },
    {
      selector: '[data-tour="nav-help"]',
      section: "sidebar",
      title: "Get help or report an issue",
      description:
        "Use FAQ & Feedback to find answers or tell the DMDAS team about a problem.",
    },
  ],
  rep: [
    {
      selector: '[data-tour="section-rep-stats"]',
      section: "main",
      title: "Track sales and handovers",
      description:
        "Review your sales revenue, confirmed orders, keycodes, and how many students are still waiting to collect manuals.",
    },
    {
      selector: '[data-tour="section-rep-quick-actions"]',
      section: "main",
      title: "Your most-used rep actions",
      description:
        "Create a manual listing, export sales as a CSV, or scan a student's QR keycode to verify a pickup.",
    },
    {
      selector: '[data-tour="nav-overview"]',
      section: "sidebar",
      title: "Start from your overview",
      description:
        "Return here to check sales totals, recent activity, and the progress of manual handovers.",
    },
    {
      selector: '[data-tour="nav-manuals"]',
      section: "sidebar",
      title: "Create and manage manuals",
      description:
        "Add course manuals, update listing details, and keep your department's materials current.",
    },
    {
      selector: '[data-tour="nav-sales"]',
      section: "sidebar",
      title: "Follow your student sales",
      description:
        "Open Students to review students and sales connected to your course manuals.",
    },
    {
      selector: '[data-tour="nav-scan"]',
      section: "sidebar",
      title: "Verify a manual pickup",
      description:
        "Scan or enter a student's QR keycode after confirming that you have handed over the manual.",
    },
    {
      selector: '[data-tour="nav-reports"]',
      section: "sidebar",
      title: "Export your sales",
      description:
        "Use Reports to review your sales and download a CSV export when you need a copy.",
    },
    {
      selector: '[data-tour="nav-payouts"]',
      section: "sidebar",
      title: "Review payouts",
      description:
        "Check your available balance, settlement details, and payout history here.",
    },
  ],
  super_rep: [
    {
      selector: '[data-tour="section-super-stats"]',
      section: "main",
      title: "See how your department is doing",
      description:
        "Review departmental sales and collection progress, active manuals, rep approvals, and open disputes.",
    },
    {
      selector: '[data-tour="section-super-alerts"]',
      section: "main",
      title: "Review items that need attention",
      description:
        "This queue brings pending Course Rep onboarding and open disputes together so you can follow up quickly.",
    },
    {
      selector: '[data-tour="nav-overview"]',
      section: "sidebar",
      title: "Your oversight overview",
      description:
        "Return here for department-wide sales, handover progress, and alerts.",
    },
    {
      selector: '[data-tour="nav-reps"]',
      section: "sidebar",
      title: "Onboard Course Reps",
      description:
        "Review Course Rep invitations and approvals, and check who is responsible for each course.",
    },
    {
      selector: '[data-tour="nav-manuals"]',
      section: "sidebar",
      title: "Oversee manual listings",
      description:
        "Review departmental manuals and pause or freeze a listing when it needs attention.",
    },
    {
      selector: '[data-tour="nav-disputes"]',
      section: "sidebar",
      title: "Handle disputes",
      description:
        "Open the dispute queue to investigate reports and follow up on issues across your department.",
    },
  ],
};

interface DashboardTourProps {
  role: TourRole;
  userId: string;
  hasCompletedInDb?: boolean;
  onComplete?: (role: TourRole) => void;
  onOpenMobileMenu?: () => void;
  onCloseMobileMenu?: () => void;
  mobileBreakpoint?: number;
}

function isElementVisible(selector: string): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).some((el) => {
    const rect = el.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      window.getComputedStyle(el).visibility !== "hidden"
    );
  });
}

function getVisibleElement(selector: string): Element | undefined {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(selector));
  return elements.find((el) => {
    const rect = el.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      window.getComputedStyle(el).visibility !== "hidden"
    );
  }) ?? elements[0];
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export default function DashboardTour({
  role,
  userId,
  hasCompletedInDb = false,
  onComplete,
  onOpenMobileMenu,
  onCloseMobileMenu,
  mobileBreakpoint = 768,
}: DashboardTourProps) {
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);

  useEffect(() => {
    if (!userId || hasCompletedInDb) return;

    const storageKey = `dmdas_tour_${userId}_${role}`;
    const snoozedKey = `dmdas_tour_snoozed_${userId}_${role}`;
    let showModal = false;
    try {
      showModal =
        window.localStorage.getItem(storageKey) !== "done" &&
        window.sessionStorage.getItem(snoozedKey) !== "true";
    } catch (error) {
      console.error("Unable to check dashboard tour preferences:", error);
      showModal = true;
    }

    if (!showModal) return;
    const timeoutId = window.setTimeout(() => setIsWelcomeOpen(true), 0);
    return () => window.clearTimeout(timeoutId);
  }, [hasCompletedInDb, role, userId]);

  useEffect(() => {
    if (!userId) return;

    let disposed = false;
    let completionStarted = false;
    let driverObj: Driver | undefined;
    const storageKey = `dmdas_tour_${userId}_${role}`;
    const isMobile = () => window.innerWidth < mobileBreakpoint;

    const closeDrawer = async () => {
      if (!isMobile() || !onCloseMobileMenu) return;
      onCloseMobileMenu();
      await wait(250);
    };

    const getAvailableSteps = (): TourStep[] => {
      const candidates = [...navbarSteps, ...stepsByRole[role]];
      return candidates.filter((step) => {
        if (!document.querySelector(step.selector)) return false;
        if (step.mobileOnly && !isElementVisible(step.selector)) return false;
        if (step.section !== "sidebar" && !isElementVisible(step.selector)) {
          return false;
        }
        return true;
      });
    };

    const completeTour = async () => {
      if (completionStarted) return;
      completionStarted = true;
      await closeDrawer();

      try {
        window.localStorage.setItem(storageKey, "done");
      } catch (error) {
        console.error("Unable to save completed tour locally:", error);
      }

      try {
        const token = window.sessionStorage.getItem("token");
        if (!token) {
          throw new Error("Missing session token while completing dashboard tour");
        }

        await axios.patch(
          apiUrl("/api/users/me/complete-tour"),
          { role },
          { headers: { Authorization: `Bearer ${token}` } },
        );
      } catch (error) {
        console.error("Unable to save completed tour to the server:", error);
      }

      onComplete?.(role);
      if (driverObj?.isActive()) driverObj.destroy();
    };

    const prepareNavigation = async (
      targetIndex: number,
      direction: "next" | "previous",
      currentIndex: number,
      availableSteps: TourStep[],
      activeDriver: Driver,
    ) => {
      if (disposed) return;
      const destination = availableSteps[targetIndex];
      const current = availableSteps[currentIndex];

      if (isMobile()) {
        if (destination?.section === "sidebar") {
          if (current?.section !== "sidebar") {
            onOpenMobileMenu?.();
            await wait(250);
          }
        } else if (current?.section === "sidebar") {
          await closeDrawer();
        } else {
          await closeDrawer();
        }
      }

      if (disposed) return;
      if (direction === "next") activeDriver.moveNext();
      else activeDriver.movePrevious();
    };

    const startTour = async () => {
      if (disposed || driverObj?.isActive()) return;
      await closeDrawer();
      if (disposed) return;

      const dashboardSection = {
        student: '[data-tour="section-student-stats"]',
        rep: '[data-tour="section-rep-stats"]',
        super_rep: '[data-tour="section-super-stats"]',
      }[role];
      const dashboardPath = {
        student: "/dashboard",
        rep: "/dashboard-rep",
        super_rep: "/super-rep/dashboard",
      }[role];
      if (window.location.pathname === dashboardPath) {
        for (let attempt = 0; attempt < 50; attempt += 1) {
          if (isElementVisible(dashboardSection) || disposed) break;
          await wait(100);
        }
      }

      if (disposed) return;
      const availableSteps = getAvailableSteps();
      const steps: DriveStep[] = availableSteps.map((step) => {
        const mobile = isMobile();
        const side =
          step.section === "sidebar"
            ? mobile
              ? "bottom"
              : "right"
            : mobile
              ? "bottom"
              : "top";

        return {
          element: () => getVisibleElement(step.selector) ?? document.body,
          popover: {
            title: step.title,
            description: step.description,
            side,
            align: "center",
          },
        };
      });

      if (disposed || steps.length === 0) return;

      driverObj = driver({
        steps,
        showProgress: true,
        progressText: "{{current}} of {{total}}",
        popoverClass: "dmdas-tour-popover",
        allowClose: true,
        nextBtnText: "Next",
        prevBtnText: "Back",
        doneBtnText: "Got it",
        onNextClick: (_element, _step, opts) => {
          const currentIndex = opts.index ?? 0;
          void prepareNavigation(
            currentIndex + 1,
            "next",
            currentIndex,
            availableSteps,
            opts.driver,
          );
        },
        onPrevClick: (_element, _step, opts) => {
          const currentIndex = opts.index ?? 0;
          void prepareNavigation(
            currentIndex - 1,
            "previous",
            currentIndex,
            availableSteps,
            opts.driver,
          );
        },
        onDoneClick: () => {
          void completeTour();
          driverObj?.destroy();
        },
        onDestroyStarted: (_element, _step, opts) => {
          if (opts.reason === "done") void completeTour();
          void closeDrawer();
          opts.driver.destroy();
        },
      });
      driverObj.drive();
    };

    const handleStartTour = () => {
      setIsWelcomeOpen(false);
      void startTour();
    };

    window.addEventListener("dmdas:start-tour", handleStartTour);
    return () => {
      disposed = true;
      window.removeEventListener("dmdas:start-tour", handleStartTour);
      if (driverObj?.isActive()) driverObj.destroy();
    };
  }, [
    hasCompletedInDb,
    mobileBreakpoint,
    onCloseMobileMenu,
    onOpenMobileMenu,
    onComplete,
    role,
    userId,
  ]);

  const handleNotNow = () => {
    try {
      window.sessionStorage.setItem(
        `dmdas_tour_snoozed_${userId}_${role}`,
        "true",
      );
    } catch (error) {
      console.error("Unable to snooze dashboard tour:", error);
    }
    setIsWelcomeOpen(false);
  };

  const handleDontShowAgain = async () => {
    const storageKey = `dmdas_tour_${userId}_${role}`;
    try {
      window.localStorage.setItem(storageKey, "done");
    } catch (error) {
      console.error("Unable to save completed tour locally:", error);
    }

    try {
      const token = window.sessionStorage.getItem("token");
      if (!token) {
        throw new Error("Missing session token while completing dashboard tour");
      }

      await axios.patch(
        apiUrl("/api/users/me/complete-tour"),
        { role },
        { headers: { Authorization: `Bearer ${token}` } },
      );
    } catch (error) {
      console.error("Unable to save completed tour to the server:", error);
    }

    onComplete?.(role);
    setIsWelcomeOpen(false);
  };

  const welcomeCopy: Record<TourRole, string> = {
    student:
      "Take a quick walkthrough of browsing manuals, paying online, viewing receipts and QR codes, and reporting an issue.",
    rep:
      "Take a quick walkthrough of creating manuals, tracking sales, scanning QR codes, exporting CSVs, and reviewing payouts.",
    super_rep:
      "Take a quick walkthrough of oversight stats, onboarding Course Reps, handling disputes, and freezing listings.",
  };

  if (!isWelcomeOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dashboard-tour-title"
      className="fixed inset-0 z-[1000000001] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 sm:p-7">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50 text-[#E1193E] dark:bg-rose-950/40 dark:text-rose-300">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-5 w-5"
            aria-hidden="true"
          >
            <path d="M12 3v2" />
            <path d="M12 19v2" />
            <path d="m4.93 4.93 1.42 1.42" />
            <path d="m17.65 17.65 1.42 1.42" />
            <path d="M3 12h2" />
            <path d="M19 12h2" />
            <path d="m4.93 19.07 1.42-1.42" />
            <path d="m17.65 6.35 1.42-1.42" />
            <circle cx="12" cy="12" r="4" />
          </svg>
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#E1193E]">
          Welcome to DMDAS
        </p>
        <h2
          id="dashboard-tour-title"
          className="mt-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white"
        >
          Take a quick dashboard tour?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
          {welcomeCopy[role]}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={handleNotNow}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-neutral-700 dark:text-zinc-300 dark:hover:bg-neutral-900"
          >
            Not Now
          </button>
          <button
            type="button"
            onClick={() => {
              setIsWelcomeOpen(false);
              window.setTimeout(() => {
                window.dispatchEvent(new Event("dmdas:start-tour"));
              }, 0);
            }}
            className="rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#C20E30]"
          >
            Continue with Tour
          </button>
        </div>
        <button
          type="button"
          onClick={() => void handleDontShowAgain()}
          className="mt-4 text-xs font-medium text-slate-500 underline decoration-slate-300 underline-offset-4 transition hover:text-[#E1193E] dark:text-zinc-400 dark:hover:text-rose-300"
        >
          Don&apos;t show again
        </button>
      </div>
    </div>
  );
}
