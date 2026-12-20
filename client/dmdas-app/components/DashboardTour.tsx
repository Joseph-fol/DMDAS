"use client";

import { useEffect } from "react";
import axios from "axios";
import { driver, type DriveStep, type Driver } from "driver.js";
import { apiUrl } from "@/app/lib/apiUrl";

export type TourRole = "student" | "rep" | "super_rep";

const stepsByRole: Record<TourRole, DriveStep[]> = {
  student: [
    {
      element: '[data-tour="nav-overview"]',
      popover: {
        title: "Your overview",
        description: "See your student dashboard and keep track of your DMDAS activity.",
      },
    },
    {
      element: '[data-tour="nav-manuals"]',
      popover: {
        title: "Find your manuals",
        description: "Browse manuals available for your department and level.",
      },
    },
    {
      element: '[data-tour="nav-receipts"]',
      popover: {
        title: "Review payments",
        description: "Check your payment history and receipts here.",
      },
    },
  ],
  rep: [
    {
      element: '[data-tour="nav-overview"]',
      popover: {
        title: "Rep overview",
        description: "Review your course-rep activity from the dashboard.",
      },
    },
    {
      element: '[data-tour="nav-manuals"]',
      popover: {
        title: "Manage manuals",
        description: "Add and manage the manuals you distribute.",
      },
    },
    {
      element: '[data-tour="nav-scan"]',
      popover: {
        title: "Verify collections",
        description: "Use Keycode Verification to confirm a student's manual pickup.",
      },
    },
    {
      element: '[data-tour="nav-payouts"]',
      popover: {
        title: "View payouts",
        description: "Review your settlement details and payout history.",
      },
    },
  ],
  super_rep: [
    {
      element: '[data-tour="nav-overview"]',
      popover: {
        title: "Department overview",
        description: "Start here to review departmental activity and alerts.",
      },
    },
    {
      element: '[data-tour="nav-reps"]',
      popover: {
        title: "Manage course reps",
        description: "Review and oversee course representatives in your department.",
      },
    },
    {
      element: '[data-tour="nav-disputes"]',
      popover: {
        title: "Handle disputes",
        description: "Review disputes and important departmental alerts.",
      },
    },
  ],
};

interface DashboardTourProps {
  role: TourRole;
  userId: string;
  hasCompletedInDb?: boolean;
  onComplete?: (role: TourRole) => void;
}

export default function DashboardTour({
  role,
  userId,
  hasCompletedInDb = false,
  onComplete,
}: DashboardTourProps) {
  useEffect(() => {
    if (!userId || hasCompletedInDb) return;

    let disposed = false;
    let completionStarted = false;
    let driverObj: Driver | undefined;
    const storageKey = `dmdas_tour_${userId}_${role}`;

    const completeTour = async () => {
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

      try {
        onComplete?.(role);
      } finally {
        driverObj?.destroy();
      }
    };

    const startTour = async () => {
      try {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 500);
        });

        if (
          disposed ||
          window.localStorage.getItem(storageKey) === "done"
        ) {
          return;
        }

        const steps = stepsByRole[role].flatMap((step) => {
          if (typeof step.element !== "string") return [];

          const target = Array.from(
            document.querySelectorAll(step.element),
          ).find((element) => {
            const style = window.getComputedStyle(element);
            return (
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              element.getClientRects().length > 0
            );
          });

          return target ? [{ ...step, element: target }] : [];
        });

        if (disposed || steps.length === 0) return;

        driverObj = driver({
          steps,
          showProgress: true,
          allowClose: true,
          nextBtnText: "Next",
          prevBtnText: "Back",
          doneBtnText: "Got it",
          onDestroyStarted: () => {
            if (disposed || completionStarted) return;
            completionStarted = true;
            void completeTour();
          },
        });
        driverObj.drive();
      } catch (error) {
        console.error("Unable to start dashboard tour:", error);
      }
    };

    void startTour();

    return () => {
      disposed = true;
      if (driverObj?.isActive()) {
        driverObj.destroy();
      }
    };
  }, [hasCompletedInDb, onComplete, role, userId]);

  return null;
}
