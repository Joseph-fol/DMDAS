'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiUrl } from '@/app/lib/apiUrl';
import { useAuth } from '@/app/context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  setScanAudioMuted,
  triggerErrorFeedback,
  triggerSuccessFeedback,
  unlockScanAudio,
} from '@/utils/scanFeedback';

interface LookupOrderStudent {
  fullName: string;
  matricNumber?: string | null;
  email?: string | null;
  department?: string | null;
  level?: string | null;
  faceCaptureUrl?: string | null;
  verificationStatus?: string | null;
}

interface LookupOrderManual {
  title: string;
  courseCode: string;
  price?: number;
}

interface LookupOrderResponse {
  orderId: string;
  keycode: string;
  paymentStatus: 'paid' | 'pending' | 'failed';
  collectionStatus: 'uncollected' | 'collected';
  collectedAt?: string | null;
  handedOverBy?: string | null;
  manual: LookupOrderManual;
  student: LookupOrderStudent;
}

interface VerifyHandoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  onHandoverSuccess?: (handover: HandoverSummary) => void;
}

export interface HandoverSummary {
  id: string;
  studentName: string;
  matricNumber: string;
  courseCode: string;
  courseTitle: string;
  collectedAt: string;
}

type HandoverTab = 'scan' | 'manual';
type ScanFeedback =
  | {
      type: 'success';
      studentName: string;
      matricNumber: string;
      courseCode: string;
    }
  | { type: 'error'; message: string };

const SCAN_COOLDOWN_MS = 1500;

interface ScannerLike {
  isScanning?: boolean;
  stop: () => Promise<void>;
  clear: () => void;
}

function getAuthToken(contextToken: string | null): string | null {
  if (contextToken) return contextToken;
  if (typeof window !== 'undefined') {
    return sessionStorage.getItem('token');
  }
  return null;
}

function formatDateTime(value?: string | null): string {
  if (!value) return 'Earlier';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function VerifyHandoverModal({
  isOpen,
  onClose,
  onHandoverSuccess,
}: VerifyHandoverModalProps) {
  const { token: contextToken } = useAuth();
  const { showToast } = useToast();
  const rawId = useId();
  const scannerContainerId = `dmdas-qr-scanner-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [activeTab, setActiveTab] = useState<HandoverTab>('scan');
  const [manualCodeInput, setManualCodeInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerReady, setScannerReady] = useState(false);
  const [order, setOrder] = useState<LookupOrderResponse | null>(null);
  const [faceImageError, setFaceImageError] = useState(false);
  const [scannerRetryNonce, setScannerRetryNonce] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedback | null>(null);

  const scannerRef = useRef<ScannerLike | null>(null);
  const scanLockRef = useRef(false);
  const lastScanAtRef = useRef(0);
  const feedbackTimeoutRef = useRef<number | null>(null);

  const showTransientFeedback = useCallback((feedback: ScanFeedback) => {
    if (feedbackTimeoutRef.current !== null) {
      window.clearTimeout(feedbackTimeoutRef.current);
    }
    setScanFeedback(feedback);
    feedbackTimeoutRef.current = window.setTimeout(() => {
      setScanFeedback(null);
      feedbackTimeoutRef.current = null;
    }, 3500);
  }, []);

  useEffect(
    () => () => {
      if (feedbackTimeoutRef.current !== null) {
        window.clearTimeout(feedbackTimeoutRef.current);
      }
    },
    []
  );

  const stopScanner = useCallback(async () => {
    const activeScanner = scannerRef.current;
    scannerRef.current = null;
    if (!activeScanner) return;

    try {
      if (activeScanner.isScanning) {
        await activeScanner.stop();
      }
    } catch {
      // Ignore stop errors if stream was already halted
    }

    try {
      activeScanner.clear();
    } catch {
      // Ignore clear errors if DOM container already unmounted
    }
  }, []);

  const handleClose = useCallback(() => {
    scanLockRef.current = false;
    setScannerReady(false);
    setScannerError(null);
    setLookupError(null);
    setOrder(null);
    setManualCodeInput('');
    setFaceImageError(false);
    setScanFeedback(null);
    if (feedbackTimeoutRef.current !== null) {
      window.clearTimeout(feedbackTimeoutRef.current);
      feedbackTimeoutRef.current = null;
    }
    void stopScanner();
    onClose();
  }, [onClose, stopScanner]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  const lookupKeycode = useCallback(
    async (rawCode: string) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!normalized) {
        setLookupError('Please enter or scan a valid student keycode.');
        return;
      }

      const authToken = getAuthToken(contextToken);
      if (!authToken) {
        setLookupError('Authentication token missing. Please sign in again.');
        return;
      }

      setLookingUp(true);
      setLookupError(null);
      setFaceImageError(false);

      try {
        const res = await fetch(
          apiUrl(`/api/orders/lookup-keycode/${encodeURIComponent(normalized)}`),
          {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
          }
        );

        const body = (await res.json().catch(() => ({}))) as Partial<LookupOrderResponse> & {
          message?: string;
        };

        if (!res.ok) {
          throw new Error(body.message || `Lookup failed (${res.status})`);
        }

        if (!body.orderId || !body.keycode || !body.student || !body.manual) {
          throw new Error('Unexpected response from verification server.');
        }

        setOrder(body as LookupOrderResponse);
        setManualCodeInput(body.keycode);
        if (body.collectionStatus === 'collected') {
          const message = `Already collected on ${formatDateTime(body.collectedAt)}.`;
          triggerErrorFeedback();
          showTransientFeedback({ type: 'error', message });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to look up keycode.';
        setLookupError(msg);
        triggerErrorFeedback();
        showTransientFeedback({ type: 'error', message: msg });
        showToast(msg, 'error');
        scanLockRef.current = false;
      } finally {
        setLookingUp(false);
      }
    },
    [contextToken, showToast, showTransientFeedback]
  );

  // Start / clean up html5-qrcode strictly in client browser when Scan tab is active
  useEffect(() => {
    if (!isOpen || activeTab !== 'scan' || order !== null) {
      void stopScanner();
      return;
    }

    if (typeof window === 'undefined') {
      return;
    }

    let cancelled = false;
    scanLockRef.current = false;

    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;

        const container = document.getElementById(scannerContainerId);
        if (!container) return;

        await stopScanner();
        if (cancelled) return;

        const scanner = new Html5Qrcode(scannerContainerId);
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 220, height: 220 },
          },
          (decodedText) => {
            if (
              cancelled ||
              scanLockRef.current ||
              (lastScanAtRef.current > 0 &&
                Date.now() - lastScanAtRef.current < SCAN_COOLDOWN_MS)
            ) {
              return;
            }
            lastScanAtRef.current = Date.now();
            scanLockRef.current = true;
            setScannerReady(false);
            void stopScanner().then(() => {
              if (!cancelled) {
                void lookupKeycode(decodedText);
              }
            });
          },
          () => {
            // Ignore transient frame decode failures while scanning
          }
        );

        if (cancelled) {
          await stopScanner();
          return;
        }

        setScannerError(null);
        setScannerReady(true);
      } catch (err) {
        if (!cancelled) {
          setScannerReady(false);
          setScannerError(
            err instanceof Error
              ? err.message
              : 'Could not start camera. Check camera permissions or switch to Enter Alphanumeric Keycode.'
          );
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      void stopScanner();
    };
  }, [isOpen, activeTab, order, scannerContainerId, scannerRetryNonce, stopScanner, lookupKeycode]);

  const handleTabSwitch = (nextTab: HandoverTab) => {
    if (nextTab === activeTab) return;
    if (nextTab === 'scan') unlockScanAudio();
    setScannerReady(false);
    setScannerError(null);
    setLookupError(null);
    scanLockRef.current = false;
    void stopScanner();
    setActiveTab(nextTab);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await lookupKeycode(manualCodeInput);
  };

  const handleConfirmHandover = async () => {
    if (!order || order.collectionStatus === 'collected') return;

    const authToken = getAuthToken(contextToken);
    if (!authToken) {
      showToast('Authentication token missing. Please sign in again.', 'error');
      return;
    }

    setRedeeming(true);
    try {
      const res = await fetch(
        apiUrl(`/api/orders/redeem-keycode/${encodeURIComponent(order.keycode)}`),
        {
          method: 'PATCH',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
        }
      );

      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
        collectedAt?: string;
        order?: {
          collectionStatus?: 'collected' | 'uncollected';
          collectedAt?: string;
        };
      };

      if (!res.ok) {
        let errorMessage = body.message || `Handover confirmation failed (${res.status})`;
        if (res.status === 409) {
          const collectedAt = body.collectedAt || body.order?.collectedAt;
          setOrder((prev) =>
            prev
              ? {
                  ...prev,
                  collectionStatus: 'collected',
                  collectedAt: collectedAt || prev.collectedAt || new Date().toISOString(),
                }
              : prev
          );
          if (collectedAt) {
            errorMessage = `${errorMessage} Collected on ${formatDateTime(collectedAt)}.`;
          }
        }
        throw new Error(errorMessage);
      }

      const collectedAt = body.order?.collectedAt || new Date().toISOString();
      setOrder((prev) =>
        prev
          ? {
              ...prev,
              collectionStatus: 'collected',
              collectedAt,
            }
          : prev
      );

      showToast(
        `Handover confirmed for ${order.student.fullName} (${order.manual.courseCode})!`,
        'success'
      );
      triggerSuccessFeedback();
      showTransientFeedback({
        type: 'success',
        studentName: order.student.fullName,
        matricNumber: order.student.matricNumber || 'Matric number unavailable',
        courseCode: order.manual.courseCode,
      });
      onHandoverSuccess?.({
        id: order.orderId,
        studentName: order.student.fullName,
        matricNumber: order.student.matricNumber || 'Matric number unavailable',
        courseCode: order.manual.courseCode,
        courseTitle: order.manual.title,
        collectedAt,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to confirm physical handover.';
      triggerErrorFeedback();
      showTransientFeedback({ type: 'error', message });
      showToast(
        message,
        'error'
      );
    } finally {
      setRedeeming(false);
    }
  };

  const handleScanNextStudent = () => {
    scanLockRef.current = false;
    setOrder(null);
    setLookupError(null);
    setScannerError(null);
    setManualCodeInput('');
    setFaceImageError(false);
    setScanFeedback(null);
    if (activeTab === 'scan') unlockScanAudio();
    if (activeTab === 'scan') {
      setScannerRetryNonce((prev) => prev + 1);
    }
  };

  if (!isOpen) return null;

  const isAlreadyCollected = order?.collectionStatus === 'collected';
  const showFacePhoto = Boolean(order?.student.faceCaptureUrl) && !faceImageError;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-handover-modal-title"
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden my-6 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-2 bg-[#E1193E] w-full" />

        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-[#E1193E] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="verify-handover-modal-title"
                className="text-lg font-bold text-slate-900"
              >
                Verify &amp; Handover Manual
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scan the student&apos;s QR code or enter their keycode to verify identity before handing over.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setScanAudioMuted(soundEnabled);
                setSoundEnabled((enabled) => !enabled);
              }}
              className="text-slate-500 hover:text-slate-800 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
              aria-label={soundEnabled ? 'Mute scan sounds' : 'Enable scan sounds'}
              title={soundEnabled ? 'Mute scan sounds' : 'Enable scan sounds'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {scanFeedback && (
          <div
            role={scanFeedback.type === 'error' ? 'alert' : 'status'}
            className={`mx-6 mt-4 rounded-xl border px-4 py-3 text-sm ${
              scanFeedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {scanFeedback.type === 'success' ? (
              <>
                <p className="font-bold">Handover confirmed</p>
                <p className="mt-1 text-xs">
                  {scanFeedback.studentName} · {scanFeedback.matricNumber} ·{' '}
                  {scanFeedback.courseCode}
                </p>
              </>
            ) : (
              <p className="font-semibold">{scanFeedback.message}</p>
            )}
          </div>
        )}

        {/* Mode Tabs */}
        <div className="px-6 pt-4">
          <div
            role="tablist"
            aria-label="Verification input mode"
            className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'scan'}
              onClick={() => handleTabSwitch('scan')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'scan'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <QrCode className="w-4 h-4 text-[#E1193E]" />
              <span>Scan Student QR Code</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'manual'}
              onClick={() => handleTabSwitch('manual')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all ${
                activeTab === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <KeyRound className="w-4 h-4 text-[#E1193E]" />
              <span>Enter Alphanumeric Keycode</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Input Section when no order is loaded yet */}
          {!order && (
            <>
              {activeTab === 'scan' ? (
                <div role="tabpanel" className="space-y-3">
                  <div className="relative rounded-2xl border border-slate-200 bg-slate-950 overflow-hidden min-h-[260px] flex items-center justify-center">
                    <div
                      id={scannerContainerId}
                      className="w-full h-full min-h-[260px]"
                    />

                    {!scannerReady && !scannerError && !lookingUp && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/80 text-white text-xs font-medium p-4 text-center">
                        <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
                        <span>Starting camera scanner…</span>
                      </div>
                    )}

                    {lookingUp && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/85 text-white text-xs font-semibold p-4 text-center">
                        <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
                        <span>Verifying QR code…</span>
                      </div>
                    )}
                  </div>

                  {scannerError && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2">
                        <Camera className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                        <div>
                          <p className="font-semibold">Camera unavailable</p>
                          <p className="mt-0.5 text-amber-700">{scannerError}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setScannerError(null);
                          setScannerRetryNonce((prev) => prev + 1);
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-amber-200 text-amber-800 font-semibold hover:bg-amber-100 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry
                      </button>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 text-center">
                    Point your camera at the student&apos;s receipt QR code. The scanner pauses automatically once a code is read.
                  </p>
                </div>
              ) : (
                <div role="tabpanel">
                  <form onSubmit={handleManualSubmit} className="space-y-3">
                    <label
                      htmlFor="rep-manual-keycode-input"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Student Alphanumeric Keycode
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        id="rep-manual-keycode-input"
                        type="text"
                        value={manualCodeInput}
                        onChange={(e) => {
                          setManualCodeInput(e.target.value.toUpperCase());
                          if (lookupError) setLookupError(null);
                        }}
                        placeholder="e.g. DM-1234"
                        className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono font-bold tracking-wider text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#E1193E] focus:ring-2 focus:ring-[#E1193E]/15"
                        autoFocus
                      />
                      <button
                        type="submit"
                        disabled={lookingUp}
                        className="px-5 py-2.5 rounded-xl bg-[#E1193E] hover:bg-[#C20E30] disabled:opacity-60 text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 shrink-0"
                      >
                        {lookingUp ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Looking up…</span>
                          </>
                        ) : (
                          <>
                            <Search className="w-4 h-4" />
                            <span>Lookup Code</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {lookupError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <div>
                      <p className="font-semibold">Lookup failed</p>
                      <p className="mt-0.5 text-rose-700">{lookupError}</p>
                    </div>
                  </div>
                  {activeTab === 'scan' && (
                    <button
                      type="button"
                      onClick={handleScanNextStudent}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Scan Again
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {/* Student Face Match & Order Verification Preview Card */}
          {order && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {isAlreadyCollected && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-3 text-red-800"
                >
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-red-900">
                      Already Collected on {formatDateTime(order.collectedAt)}
                    </p>
                    <p className="text-xs text-red-700 mt-0.5">
                      This keycode has already been redeemed. Do not hand over another copy.
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                {/* Face Photo + Identity Header */}
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                  <div className="w-[120px] h-[120px] rounded-2xl border-2 border-white shadow-md bg-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {showFacePhoto && order.student.faceCaptureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={order.student.faceCaptureUrl}
                        alt={`${order.student.fullName} live face capture`}
                        className="w-full h-full object-cover"
                        onError={() => setFaceImageError(true)}
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-500 p-2 text-center">
                        <UserRound className="w-10 h-10 mb-1 text-slate-400" />
                        <span className="text-[10px] font-semibold uppercase tracking-wide">
                          No Face Photo
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border ${
                          isAlreadyCollected
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isAlreadyCollected ? 'bg-red-500' : 'bg-emerald-500'
                          }`}
                        />
                        {isAlreadyCollected ? 'COLLECTED' : 'READY FOR PICKUP'}
                      </span>
                      <span className="font-mono text-xs font-bold text-[#E1193E] bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
                        {order.keycode}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-lg font-extrabold text-slate-900 truncate">
                        {order.student.fullName}
                      </h3>
                      <p className="text-xs font-mono font-semibold text-slate-600 mt-0.5">
                        Matric: {order.student.matricNumber || 'Not provided'}
                      </p>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1">
                      <span>
                        <strong className="text-slate-700">Dept:</strong>{' '}
                        {order.student.department || 'N/A'}
                      </span>
                      <span>•</span>
                      <span>
                        <strong className="text-slate-700">Level:</strong>{' '}
                        {order.student.level || 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Manual Details */}
                <div className="rounded-xl bg-white border border-slate-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Manual Purchased
                    </p>
                    <p className="text-sm font-bold text-slate-900 mt-0.5">
                      {order.manual.courseCode} — {order.manual.title}
                    </p>
                  </div>
                  {typeof order.manual.price === 'number' && (
                    <span className="text-sm font-extrabold text-slate-900">
                      ₦{order.manual.price.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Footer */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                {!isAlreadyCollected && (
                  <button
                    type="button"
                    onClick={() => void handleConfirmHandover()}
                    disabled={redeeming}
                    className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold transition-all shadow-xs flex items-center justify-center gap-2 active:scale-[0.99]"
                  >
                    {redeeming ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Confirming Handover…</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Confirm Physical Handover</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleScanNextStudent}
                  className={`${
                    isAlreadyCollected
                      ? 'flex-1 bg-[#E1193E] hover:bg-[#C20E30] text-white'
                      : 'sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-700'
                  } py-3 px-4 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2`}
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Scan Next Student</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
