"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Cookie, ShieldCheck } from "lucide-react";

const STORAGE_KEY = "dmdas_cookie_consent";
const COOKIE_NAME = "dmdas_cookie_consent";
const COOKIE_MAX_AGE_SECONDS = 15552000; // 180 days
const TRANSITION_MS = 300;

type ConsentChoice = "accepted" | "declined";

function hasExistingConsent(): boolean {
  if (typeof window === "undefined") return true;

  try {
    if (window.localStorage.getItem(STORAGE_KEY)) {
      return true;
    }
  } catch {
    // Ignore storage read errors in restricted modes
  }

  if (typeof document !== "undefined") {
    const cookieMatch = document.cookie
      .split(";")
      .some((entry) => entry.trim().startsWith(`${COOKIE_NAME}=`));
    if (cookieMatch) return true;
  }

  return false;
}

export default function CookieConsentBanner() {
  const [shouldMount, setShouldMount] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (hasExistingConsent()) return;

    const mountTimer = window.setTimeout(() => {
      setShouldMount(true);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
    }, 0);

    return () => {
      window.clearTimeout(mountTimer);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const persistConsent = useCallback((choice: ConsentChoice) => {
    const payload = {
      status: choice,
      essential: true,
      analytics: choice === "accepted",
      updatedAt: new Date().toISOString(),
    };

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage write errors in private/restricted browsing modes
    }

    if (typeof document !== "undefined") {
      document.cookie = `${COOKIE_NAME}=${choice}; SameSite=Lax; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}`;
    }

    window.dispatchEvent(
      new CustomEvent("dmdas:cookie-consent-updated", { detail: payload })
    );

    setIsVisible(false);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setShouldMount(false);
      closeTimerRef.current = null;
    }, TRANSITION_MS);
  }, []);

  if (!shouldMount) return null;

  return (
    <section
      role="region"
      aria-label="Cookie and storage consent"
      className={`fixed bottom-0 inset-x-0 z-50 px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-5 pointer-events-none transition-transform duration-300 ease-out motion-reduce:transition-none ${
        isVisible ? "translate-y-0" : "translate-y-full"
      }`}
    >
      <div className="pointer-events-auto mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-md p-4 sm:p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950/95">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E] dark:bg-[#E1193E]/15">
              <Cookie className="h-5 w-5" aria-hidden="true" />
            </div>

            <div className="space-y-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <span>Cookie &amp; Storage Preferences</span>
                <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              </div>
              <p>
                DMDAS uses essential session and PWA storage to keep you signed in and protect your pickup keycodes, plus optional analytics cookies to improve service reliability (NDPA compliant). Read our{" "}
                <Link
                  href="/privacy"
                  className="font-semibold text-[#E1193E] underline-offset-2 hover:underline"
                >
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link
                  href="/terms"
                  className="font-semibold text-[#E1193E] underline-offset-2 hover:underline"
                >
                  Terms &amp; Conditions
                </Link>
                .
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => persistConsent("declined")}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => persistConsent("accepted")}
              className="rounded-xl bg-[#E1193E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#C20E30]"
            >
              Accept All
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
