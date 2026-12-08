"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface DeferredInstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallWindow = Window & {
  __deferredInstallPrompt?: DeferredInstallPrompt | null;
};

type InstallNavigator = Navigator & {
  standalone?: boolean;
};

function isStandaloneApp(): boolean {
  const nav = window.navigator as InstallNavigator;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

export function usePwaInstall() {
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [canNativePrompt, setCanNativePrompt] = useState(false);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const deferredPromptRef = useRef<DeferredInstallPrompt | null>(null);

  useEffect(() => {
    const win = window as InstallWindow;
    const nav = window.navigator as InstallNavigator;
    const userAgent = nav.userAgent.toLowerCase();
    const isIosDevice =
      /iphone|ipad|ipod/i.test(userAgent) ||
      (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
    const displayModeQuery = window.matchMedia("(display-mode: standalone)");

    setIsIos(isIosDevice);
    setIsAndroid(/android/i.test(userAgent));

    const syncInstalledState = () => {
      const installed = isStandaloneApp();
      setIsInstalled(installed);
      if (installed) {
        deferredPromptRef.current = null;
        win.__deferredInstallPrompt = null;
        setCanNativePrompt(false);
        setShowInstructionsModal(false);
      }
    };

    const syncDeferredPrompt = () => {
      deferredPromptRef.current = win.__deferredInstallPrompt ?? null;
      setCanNativePrompt(Boolean(deferredPromptRef.current));
    };

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as DeferredInstallPrompt;
      win.__deferredInstallPrompt = promptEvent;
      deferredPromptRef.current = promptEvent;
      setCanNativePrompt(true);
    };

    const handleAppInstalled = () => {
      win.__deferredInstallPrompt = null;
      deferredPromptRef.current = null;
      setCanNativePrompt(false);
      setIsInstalled(true);
      setShowInstructionsModal(false);
    };

    syncInstalledState();
    syncDeferredPrompt();
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("dmdas:pwa-prompt-ready", syncDeferredPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    window.addEventListener("focus", syncInstalledState);
    document.addEventListener("visibilitychange", syncInstalledState);
    displayModeQuery.addEventListener("change", syncInstalledState);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("dmdas:pwa-prompt-ready", syncDeferredPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      window.removeEventListener("focus", syncInstalledState);
      document.removeEventListener("visibilitychange", syncInstalledState);
      displayModeQuery.removeEventListener("change", syncInstalledState);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (isStandaloneApp()) {
      setIsInstalled(true);
      return;
    }

    const win = window as InstallWindow;
    const deferredPrompt =
      deferredPromptRef.current ?? win.__deferredInstallPrompt ?? null;

    if (!deferredPrompt) {
      setShowInstructionsModal(true);
      return;
    }

    win.__deferredInstallPrompt = null;
    deferredPromptRef.current = null;
    setCanNativePrompt(false);

    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setShowInstructionsModal(false);
      }
    } catch (error) {
      console.error("Unable to start the DMDAS install prompt:", error);
      setShowInstructionsModal(true);
    }
  }, []);

  return {
    isInstalled,
    isIos,
    isAndroid,
    canNativePrompt,
    triggerInstall,
    showInstructionsModal,
    setShowInstructionsModal,
  };
}
