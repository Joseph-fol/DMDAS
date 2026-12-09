"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { usePwaInstall } from "@/app/hooks/usePwaInstall";
import PwaInstallInstructionsModal from "./PwaInstallInstructionsModal";

const DISMISSED_TIMESTAMP_KEY = "dmdas_pwa_dismissed_at";
const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function isWithinDismissCooldown(): boolean {
  try {
    const dismissedAt = Number(
      window.localStorage.getItem(DISMISSED_TIMESTAMP_KEY),
    );
    return (
      Number.isFinite(dismissedAt) &&
      dismissedAt > 0 &&
      Date.now() - dismissedAt < DISMISS_COOLDOWN_MS
    );
  } catch {
    return false;
  }
}

function hasCookieConsent(): boolean {
  try {
    if (window.localStorage.getItem("dmdas_cookie_consent")) return true;
  } catch {
    // Continue with the cookie check when local storage is unavailable.
  }

  return document.cookie
    .split(";")
    .some((entry) => entry.trim().startsWith("dmdas_cookie_consent="));
}

export default function InstallPrompt() {
  const {
    isInstalled,
    isIos,
    isAndroid,
    canNativePrompt,
    triggerInstall,
    showInstructionsModal,
    setShowInstructionsModal,
    installError,
  } = usePwaInstall();
  const [delayElapsed, setDelayElapsed] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [cookieBannerActive, setCookieBannerActive] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    setCookieBannerActive(!hasCookieConsent());

    let delayId: number | null = null;
    if (isWithinDismissCooldown()) {
      setIsDismissed(true);
    } else {
      delayId = window.setTimeout(() => setDelayElapsed(true), 3000);
    }

    const handleCookieConsentUpdated = () => setCookieBannerActive(false);
    window.addEventListener(
      "dmdas:cookie-consent-updated",
      handleCookieConsentUpdated,
    );
    return () => {
      if (delayId !== null) window.clearTimeout(delayId);
      window.removeEventListener(
        "dmdas:cookie-consent-updated",
        handleCookieConsentUpdated,
      );
    };
  }, []);

  const dismiss = () => {
    try {
      window.localStorage.setItem(
        DISMISSED_TIMESTAMP_KEY,
        String(Date.now()),
      );
    } catch {
      // The banner still dismisses for this page view if storage is unavailable.
    }
    setIsDismissed(true);
  };

  const install = async () => {
    if (isInstalling) return;
    setIsInstalling(true);
    try {
      await triggerInstall();
    } finally {
      setIsInstalling(false);
    }
  };

  const shouldShow =
    delayElapsed &&
    !isDismissed &&
    !isInstalled &&
    (isAndroid || isIos || canNativePrompt);

  return (
    <>
      {shouldShow && (
        <aside
          role="region"
          aria-label="Install DMDAS app"
          className={`fixed inset-x-3 z-50 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl transition-all duration-300 ease-out dark:border-neutral-800 dark:bg-neutral-950 sm:right-4 sm:left-auto sm:w-[calc(100vw-2rem)] sm:max-w-sm ${
            cookieBannerActive
              ? "bottom-56 sm:bottom-44"
              : "bottom-44 sm:bottom-36"
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E] dark:bg-[#E1193E]/15">
              <Download className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Install DMDAS App
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    Install DMDAS for quick access to manuals, receipts, and
                    keycodes.
                  </p>
                  {installError && (
                    <p
                      role="status"
                      className="mt-2 text-xs leading-relaxed text-rose-700 dark:text-rose-300"
                    >
                      {installError}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Dismiss install banner"
                  className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-neutral-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={dismiss}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 dark:border-neutral-700 dark:text-zinc-300 dark:hover:bg-neutral-900"
                >
                  Not now
                </button>
                <button
                  type="button"
                  onClick={() => void install()}
                  disabled={isInstalling}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#C20E30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E] disabled:cursor-wait disabled:opacity-60"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isInstalling ? "Opening..." : "Install App"}</span>
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}
      <PwaInstallInstructionsModal
        isOpen={showInstructionsModal}
        isAndroid={isAndroid}
        isIos={isIos}
        onClose={() => setShowInstructionsModal(false)}
      />
    </>
  );
}
