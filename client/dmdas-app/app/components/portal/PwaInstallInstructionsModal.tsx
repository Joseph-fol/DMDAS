"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";

interface PwaInstallInstructionsModalProps {
  isOpen: boolean;
  isAndroid: boolean;
  isIos: boolean;
  onClose: () => void;
}

export default function PwaInstallInstructionsModal({
  isOpen,
  isAndroid,
  isIos,
  onClose,
}: PwaInstallInstructionsModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const instructions = isAndroid
    ? {
        title: "Install on Android",
        body: (
          <>
            In <strong>Chrome</strong>, tap the <strong>⋮</strong> menu at the
            top-right, then choose <strong>Install app</strong> or{" "}
            <strong>Add to Home screen</strong>.
          </>
        ),
      }
    : isIos
      ? {
          title: "Install on iPhone or iPad",
          body: (
            <>
              In <strong>Safari</strong>, tap <strong>Share</strong>, choose{" "}
              <strong>Add to Home Screen</strong>, then tap{" "}
              <strong>Add</strong>.
            </>
          ),
        }
      : {
          title: "Install on desktop",
          body: (
            <>
              In <strong>Chrome</strong> or <strong>Microsoft Edge</strong>,
              click the install icon in the address bar and choose{" "}
              <strong>Install</strong>.
            </>
          ),
        };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/50 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-700 dark:bg-neutral-950"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#E1193E] dark:bg-rose-950/50">
            <Download className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="pwa-install-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              {instructions.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              {instructions.body}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C20E30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E]"
        >
          Got it
        </button>
      </section>
    </div>,
    document.body,
  );
}
