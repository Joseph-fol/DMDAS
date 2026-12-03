"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallNavigator = Navigator & {
  standalone?: boolean;
  install?: () => Promise<void>;
};

const DISMISSED_STORAGE_KEY = "dmdas_install_prompt_dismissed";
const SLIDE_OUT_MS = 300;

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [supportsWebInstall, setSupportsWebInstall] = useState(false);
  const [isInstallable, setIsInstallable] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const closeTimeoutRef = useRef<number | null>(null);

  const slideOutAndDismiss = useCallback(() => {
    try {
      sessionStorage.setItem(DISMISSED_STORAGE_KEY, "1");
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
    const nav = window.navigator as InstallNavigator;
    const userAgent = nav.userAgent.toLowerCase();
    const isIosDevice =
      /iphone|ipad|ipod/.test(userAgent) ||
      (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      nav.standalone === true;

    let wasDismissed = false;
    try {
      wasDismissed = sessionStorage.getItem(DISMISSED_STORAGE_KEY) === "1";
    } catch {
      wasDismissed = false;
    }

    if (isStandalone || wasDismissed) {
      const dismissTimer = window.setTimeout(() => {
        setIsDismissed(true);
      }, 0);
      return () => {
        window.clearTimeout(dismissTimer);
      };
    }

    const canUseWebInstall = typeof nav.install === "function";

    const initTimer = window.setTimeout(() => {
      if (canUseWebInstall) {
        setSupportsWebInstall(true);
        setIsInstallable(true);
      }
      if (isIosDevice) {
        setIsIos(true);
      }
    }, 0);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setIsInstallable(true);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstallable(false);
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
      window.removeEventListener("appinstalled", handleAppInstalled);
      displayModeQuery.removeEventListener("change", handleDisplayModeChange);
    };
  }, []);

  const shouldRender = !isDismissed && (isInstallable || isIos);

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
      const nav = window.navigator as InstallNavigator;
      if (supportsWebInstall && typeof nav.install === "function") {
        await nav.install();
        setStatusMessage("DMDAS app installed.");
        setIsVisible(false);
        setIsInstallable(false);
        setIsDismissed(true);
        return;
      }

      if (!deferredPrompt) return;

      const promptEvent = deferredPrompt;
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
        setIsInstallable(false);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setStatusMessage("Installation cancelled.");
      } else {
        setStatusMessage("Unable to start installation.");
        console.error("App installation error:", error);
      }
    } finally {
      setIsInstalling(false);
    }
  };

  if (!shouldRender) return null;

  return (
    <aside
      role="region"
      aria-label="Download DMDAS app"
      className={`fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl transition-all duration-300 ease-out motion-reduce:transition-none ${isVisible
          ? "translate-x-0 opacity-100"
          : "pointer-events-none translate-x-[120%] opacity-0"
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
                Download DMDAS App
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {isInstallable
                  ? "Install DMDAS on your device for faster access and offline keycode viewing."
                  : "Tap Share in Safari, then choose \"Add to Home Screen\" to download DMDAS."}
              </p>
            </div>

            <button
              type="button"
              onClick={slideOutAndDismiss}
              aria-label="Cancel download prompt"
              className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isIos && !isInstallable && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
              <Share className="h-3.5 w-3.5 text-[#E1193E]" aria-hidden="true" />
              <span>Share &rarr; Add to Home Screen</span>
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
              Cancel
            </button>

            {isInstallable && (
              <button
                type="button"
                aria-disabled={isInstalling}
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#C20E30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E] aria-disabled:cursor-wait aria-disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isInstalling ? "Installing..." : "Install App"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
