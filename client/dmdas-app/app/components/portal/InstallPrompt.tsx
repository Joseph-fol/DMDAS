"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, MoreVertical, PlusSquare, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallNavigator = Navigator & {
  standalone?: boolean;
  install?: () => Promise<void>;
};

type InstallWindow = Window & {
  __deferredInstallPrompt?: BeforeInstallPromptEvent | null;
};

const DISMISSED_TIMESTAMP_KEY = "dmdas_pwa_dismissed_at";
const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
const SLIDE_OUT_MS = 300;

function isWithinDismissCooldown(): boolean {
  try {
    const raw = localStorage.getItem(DISMISSED_TIMESTAMP_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
    return Date.now() - dismissedAt < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [supportsWebInstall, setSupportsWebInstall] = useState(false);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const closeTimeoutRef = useRef<number | null>(null);

  const slideOutAndDismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISSED_TIMESTAMP_KEY, String(Date.now()));
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }

    setIsVisible(false);

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (closeTimeoutRef.current !== null) {
      window.clearTimeout(closeTimeoutRef.current);
    }

    if (prefersReducedMotion) {
      setIsDismissed(true);
      return;
    }

    closeTimeoutRef.current = window.setTimeout(() => {
      setIsDismissed(true);
      closeTimeoutRef.current = null;
    }, SLIDE_OUT_MS);
  }, []);

  useEffect(() => {
    const win = window as InstallWindow;
    const nav = window.navigator as InstallNavigator;
    const userAgent = nav.userAgent.toLowerCase();
    const isAndroidDevice = /android/i.test(userAgent);
    const isIosDevice =
      /iphone|ipad|ipod/i.test(userAgent) ||
      (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      nav.standalone === true;

    if (isStandalone || isWithinDismissCooldown()) {
      const dismissTimer = window.setTimeout(() => {
        setIsDismissed(true);
      }, 0);
      return () => {
        window.clearTimeout(dismissTimer);
      };
    }

    const canUseWebInstall = typeof nav.install === "function";
    const earlyCapturedPrompt = win.__deferredInstallPrompt || null;

    const initTimer = window.setTimeout(() => {
      if (earlyCapturedPrompt) {
        setDeferredPrompt(earlyCapturedPrompt);
        setIsInstallable(true);
      } else if (canUseWebInstall) {
        setSupportsWebInstall(true);
        setIsInstallable(true);
      }

      if (isAndroidDevice) {
        setIsAndroid(true);
      }
      if (isIosDevice && !earlyCapturedPrompt) {
        setIsIos(true);
      }
    }, 0);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      win.__deferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
      setIsInstallable(true);
      setShowManualSteps(false);
    };

    const handleEarlyCapturedEvent = () => {
      const captured = win.__deferredInstallPrompt;
      if (captured) {
        setDeferredPrompt(captured);
        setIsInstallable(true);
        setShowManualSteps(false);
      }
    };

    const handleAppInstalled = () => {
      win.__deferredInstallPrompt = null;
      setDeferredPrompt(null);
      setIsInstallable(false);
      setIsAndroid(false);
      setIsIos(false);
      setIsVisible(false);
      setIsDismissed(true);
    };

    const displayModeQuery = window.matchMedia("(display-mode: standalone)");
    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        handleAppInstalled();
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("dmdas:beforeinstallprompt", handleEarlyCapturedEvent);
    window.addEventListener("appinstalled", handleAppInstalled);
    displayModeQuery.addEventListener("change", handleDisplayModeChange);

    return () => {
      window.clearTimeout(initTimer);
      if (closeTimeoutRef.current !== null) {
        window.clearTimeout(closeTimeoutRef.current);
      }
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener(
        "dmdas:beforeinstallprompt",
        handleEarlyCapturedEvent,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
      displayModeQuery.removeEventListener("change", handleDisplayModeChange);
    };
  }, []);

  const shouldRender = !isDismissed && (isInstallable || isAndroid || isIos);

  useEffect(() => {
    if (!shouldRender) return;

    const frameId = window.requestAnimationFrame(() => {
      setIsVisible(true);
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [shouldRender]);

  const handleInstallClick = async () => {
    if (isInstalling) return;
    setIsInstalling(true);
    setStatusMessage("");

    try {
      const win = window as InstallWindow;
      const nav = window.navigator as InstallNavigator;
      if (supportsWebInstall && typeof nav.install === "function") {
        await nav.install();
        setStatusMessage("DMDAS app installed.");
        setIsVisible(false);
        setIsInstallable(false);
        setIsDismissed(true);
        return;
      }

      const promptEvent = deferredPrompt || win.__deferredInstallPrompt;
      if (promptEvent) {
        win.__deferredInstallPrompt = null;
        setDeferredPrompt(null);
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;

        if (outcome === "accepted") {
          setStatusMessage("DMDAS app installed.");
          setIsVisible(false);
          setIsInstallable(false);
          setIsDismissed(true);
        } else {
          setStatusMessage("Installation cancelled.");
          slideOutAndDismiss();
        }
        return;
      }

      // If browser hasn't provided a native prompt handle (iOS Safari or Android browser fallback),
      // reveal clear step-by-step browser instructions rather than failing silently.
      setShowManualSteps(true);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setStatusMessage("Installation cancelled.");
      } else {
        setShowManualSteps(true);
        console.error("App installation error:", error);
      }
    } finally {
      setIsInstalling(false);
    }
  };

  if (!shouldRender) return null;

  const hasNativePrompt = Boolean(deferredPrompt) || supportsWebInstall;

  return (
    <aside
      role="region"
      aria-label="Install DMDAS app"
      className={`fixed inset-x-3 bottom-3 sm:inset-x-auto sm:bottom-4 sm:right-4 z-50 sm:w-[calc(100vw-2rem)] sm:max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl transition-all duration-300 ease-out motion-reduce:transition-none ${isVisible
          ? "translate-y-0 opacity-100"
          : "pointer-events-none translate-y-6 opacity-0"
        }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E]">
          <Download className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Install DMDAS App
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Install DMDAS App — Faster access to manuals, QR receipts &amp; alerts.
              </p>
            </div>

            <button
              type="button"
              onClick={slideOutAndDismiss}
              aria-label="Dismiss install banner"
              className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {(showManualSteps || (!hasNativePrompt && (isIos || isAndroid))) && (
            <div className="mt-2.5 rounded-xl border border-rose-100 bg-[#FFF8FA] p-2.5 text-[11px] leading-relaxed text-slate-700 space-y-1.5">
              {isIos ? (
                <>
                  <p className="font-semibold text-slate-900">
                    To install on iPhone / iPad (Safari):
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Share className="h-3.5 w-3.5 shrink-0 text-[#E1193E]" aria-hidden="true" />
                    <span>
                      1. Tap Safari&apos;s <strong>Share</strong> icon on your browser toolbar (not inside this card).
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <PlusSquare className="h-3.5 w-3.5 shrink-0 text-[#E1193E]" aria-hidden="true" />
                    <span>
                      2. Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
                    </span>
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-900">
                    To install on Android:
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MoreVertical className="h-3.5 w-3.5 shrink-0 text-[#E1193E]" aria-hidden="true" />
                    <span>
                      Tap your browser&apos;s <strong>⋮ menu</strong> at top-right, then select{" "}
                      <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                  </p>
                </>
              )}
            </div>
          )}

          {statusMessage && (
            <p role="status" className="mt-2 text-[11px] font-medium text-slate-500">
              {statusMessage}
            </p>
          )}

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={slideOutAndDismiss}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
            >
              Not now
            </button>

            <button
              type="button"
              aria-disabled={isInstalling}
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#C20E30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E] aria-disabled:cursor-wait aria-disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isInstalling
                  ? "Installing..."
                  : hasNativePrompt
                    ? "Install App"
                    : "How to Install"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
