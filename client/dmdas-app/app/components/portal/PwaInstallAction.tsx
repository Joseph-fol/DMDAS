"use client";

import { Download, Smartphone } from "lucide-react";
import { usePwaInstall } from "@/app/hooks/usePwaInstall";
import PwaInstallInstructionsModal from "./PwaInstallInstructionsModal";

interface PwaInstallActionProps {
  collapsed?: boolean;
}

export default function PwaInstallAction({
  collapsed = false,
}: PwaInstallActionProps) {
  const {
    isInstalled,
    isAndroid,
    isIos,
    triggerInstall,
    showInstructionsModal,
    setShowInstructionsModal,
    installError,
  } = usePwaInstall();

  return (
    <>
      {!isInstalled && (
        <button
          type="button"
          onClick={() => void triggerInstall()}
          title={collapsed ? "Install DMDAS App" : undefined}
          aria-label="Install DMDAS App"
          className={`group flex w-full items-center gap-3 rounded-xl border border-rose-100 bg-[#FFF0F3] px-3.5 py-2.5 text-sm font-semibold text-[#C20E30] transition-colors hover:border-rose-200 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E] dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300 dark:hover:bg-rose-950/60 ${
            collapsed ? "justify-center" : "justify-between"
          }`}
        >
          <span className="flex min-w-0 items-center gap-3">
            <Smartphone
              className="h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {!collapsed && <span className="truncate">Install DMDAS App</span>}
          </span>
          {!collapsed && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold text-[#E1193E] dark:bg-neutral-900">
              <Download className="h-3 w-3" aria-hidden="true" />
              Install
            </span>
          )}
        </button>
      )}
      {installError && (
        <p
          role="status"
          className="mt-2 text-xs leading-relaxed text-rose-700 dark:text-rose-300"
        >
          {installError}
        </p>
      )}
      {!isAndroid && (
        <PwaInstallInstructionsModal
          isOpen={showInstructionsModal}
          isAndroid={false}
          isIos={isIos}
          onClose={() => setShowInstructionsModal(false)}
        />
      )}
    </>
  );
}
