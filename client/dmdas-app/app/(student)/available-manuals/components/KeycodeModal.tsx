'use client';

import React, { useEffect, useState } from 'react';
import { Check, X, Copy } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Manual } from '../data/manual';

interface KeycodeModalProps {
  manual: Manual | null;
  onClose: () => void;
}

export const KeycodeModal: React.FC<KeycodeModalProps> = ({ manual, onClose }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!manual) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [manual, onClose]);

  if (!manual) return null;

  const isCollected = manual.pickupStatus === 'Collected';

  const handleCopy = async () => {
    if (!manual.keycode) return;
    await navigator.clipboard.writeText(manual.keycode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="keycode-modal-title"
    >
      {/* Modal Card */}
      <div
        className="relative max-w-md w-full bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden my-8 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div className="h-2 bg-[#E51749] w-full" />

        {/* Content Container */}
        <div className="p-6 sm:p-8">
          {/* Header */}
          <div className="flex items-start justify-between">
            <div>
              <h2
                id="keycode-modal-title"
                className="text-xl font-extrabold text-slate-900 tracking-tight"
              >
                Collection Receipt &amp; QR
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Present this QR code or keycode to your Course Representative to collect your manual.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Payment Confirmed Badge */}
          <div className="mt-6 text-center">
            <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto text-emerald-500">
              <Check className="w-5 h-5 stroke-[2.5]" />
            </div>
            <p className="text-[11px] font-bold text-slate-400 tracking-wider uppercase mt-3">
              Payment Confirmed via Squad
            </p>
          </div>

          {/* QR Code & Keycode Display Box */}
          <div className="bg-[#FFF5F7] dark:bg-neutral-900 border border-dashed border-pink-300 dark:border-rose-900/70 rounded-2xl p-5 text-center mt-4">
            <span className="text-[11px] font-bold tracking-widest text-slate-400 dark:text-zinc-400 uppercase block mb-3">
              Scan to Verify &amp; Collect
            </span>
            {manual.keycode && (
              <div className="dmdas-qr-box inline-flex items-center justify-center bg-white dark:bg-white p-3 rounded-xl border border-slate-200 shadow-xs mb-3">
                <QRCodeSVG
                  value={manual.keycode}
                  size={160}
                  level="M"
                  includeMargin
                />
              </div>
            )}
            <div className="text-2xl sm:text-3xl font-extrabold text-[#E51749] tracking-wider my-1.5 font-mono">
              {manual.keycode || 'N/A'}
            </div>
            <span className="text-xs text-slate-500 font-normal block">
              Single-use · Valid until collected
            </span>
          </div>

          {/* Breakdown Details Container */}
          <div className="border border-slate-100 bg-slate-50/50 rounded-xl p-4 mt-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Manual</span>
              <span className="font-semibold text-slate-900 font-mono  text-right max-w-55 truncate">
                {manual.code} – {manual.title}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Student</span>
              <span className="font-semibold text-slate-900 font-mono">
                {manual.studentName} ({manual.studentId})
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Amount Paid</span>
              <span className="font-extrabold text-slate-900">{manual.price}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Payment Reference</span>
              <span className="font-semibold text-slate-800 font-mono">
                {manual.transactionRef}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/50">
              <span className="text-slate-500 font-medium">Pickup Status</span>
              {isCollected ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  COLLECTED{manual.collectedAt ? ` · ${manual.collectedAt}` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide bg-blue-50 text-blue-700 border border-blue-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                  READY FOR PICKUP
                </span>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-6">
            <button
              type="button"
              onClick={handleCopy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#E51749] hover:bg-[#D0103F] text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-white" />
                  <span>Copied Code!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-white" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
