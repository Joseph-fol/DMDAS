"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type ConsentStatus = "accepted" | "declined";

type ConsentRecord = {
  status: ConsentStatus;
  essential: true;
  analytics: boolean;
  updatedAt: string;
};

const consentStorageKey = "dmdas_cookie_consent";
const consentCookieName = "dmdas_cookie_consent";
const consentMaxAge = 15552000;

export default function CookieConsentBanner() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    let storedChoice: string | null = null;

    try {
      storedChoice = window.localStorage.getItem(consentStorageKey);
    } catch {
      storedChoice = null;
    }

    const cookieExists = document.cookie
      .split(";")
      .some((cookie) => cookie.trim().startsWith(`${consentCookieName}=`));

    if (!storedChoice && !cookieExists) {
      frame = window.requestAnimationFrame(() => setIsVisible(true));
    }

    return () => window.cancelAnimationFrame(frame);
  }, []);

  function saveConsent(status: ConsentStatus) {
    const consent: ConsentRecord = {
      status,
      essential: true,
      analytics: status === "accepted",
      updatedAt: new Date().toISOString(),
    };

    try {
      window.localStorage.setItem(consentStorageKey, JSON.stringify(consent));
    } catch {
      // The first-party cookie still remembers the choice when local storage is unavailable.
    }

    document.cookie = `${consentCookieName}=${status}; SameSite=Lax; Path=/; Max-Age=${consentMaxAge}`;
    setIsVisible(false);
  }

  return (
    <aside
      aria-label="Cookie and storage consent"
      aria-hidden={!isVisible}
      className={`fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white shadow-[0_-8px_30px_rgba(15,23,42,0.12)] transition-transform duration-300 ease-out ${isVisible ? "translate-y-0" : "translate-y-full pointer-events-none"}`}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="max-w-3xl">
          <h2 className="text-base font-bold text-gray-900">Cookie &amp; storage preferences</h2>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            Essential browser storage keeps sign-in, sessions, and security working. Optional analytics cookies help us understand site usage and are disabled if you decline. Read our{" "}
            <Link href="/privacy" className="font-semibold text-[#E1193E] underline-offset-2 hover:underline">Privacy Policy</Link>{" "}
            and <Link href="/terms" className="font-semibold text-[#E1193E] underline-offset-2 hover:underline">Terms</Link>.
          </p>
        </div>
        <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={() => saveConsent("declined")}
            className="min-h-11 rounded-lg border border-gray-300 px-5 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E]"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => saveConsent("accepted")}
            className="min-h-11 rounded-lg bg-[#E1193E] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#C20E30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E]"
          >
            Accept All
          </button>
        </div>
      </div>
    </aside>
  );
}