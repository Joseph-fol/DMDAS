"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Loader2, Check, QrCode, X } from 'lucide-react';
import { KeycodeItem } from '../types/portal';
import { lookupKeycode, confirmKeycodeCollection } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { VerifyHandoverModal } from '../components/VerifyHandoverModal';
import type { HandoverSummary } from '../components/VerifyHandoverModal';
import { unlockScanAudio } from '@/utils/scanFeedback';

export default function KeycodeVerificationPage() {
  const { showToast } = useToast();
  const [keyCodeInput, setKeyCodeInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [matchedItem, setMatchedItem] = useState<KeycodeItem | null>(null);
  const [awaitingList, setAwaitingList] = useState<KeycodeItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [pendingConfirmation, setPendingConfirmation] = useState<KeycodeItem | null>(null);
  const [lookedUpItemId, setLookedUpItemId] = useState<string | null>(null);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [recentHandovers, setRecentHandovers] = useState<HandoverSummary[]>([]);
  const lookupRequestRef = useRef(0);

  const loadAwaitingList = async () => {
    try {
      const res = await lookupKeycode('');
      setAwaitingList(res.awaitingPickup);
    } catch (err: any) {
      showToast(err.message || 'Failed to load awaiting list from backend', 'error');
    } finally {
      setInitialLoading(false);
    }
  };

  useEffect(() => {
    loadAwaitingList();
  }, []);

  const handleLookup = async (e?: React.FormEvent, codeToSearch?: string) => {
    if (e) e.preventDefault();
    const query = (codeToSearch !== undefined ? codeToSearch : keyCodeInput).trim();

    if (!query) {
      showToast('Please enter a keycode to look up', 'info');
      return;
    }

    setLookingUp(true);
    const requestId = ++lookupRequestRef.current;
    try {
      const res = await lookupKeycode(query);
      if (requestId !== lookupRequestRef.current) return;
      if (res.match) {
        setMatchedItem(res.match);
        setLookedUpItemId(res.match.id);
        if (res.match.status === 'Collected') {
          setAwaitingList((current) =>
            current.filter((item) => item.id !== res.match?.id)
          );
        }
        showToast('Keycode match found!', 'success');
      } else {
        setMatchedItem(null);
        setLookedUpItemId(null);
        showToast(`No match found for "${query}" on backend`, 'error');
      }
    } catch (err: any) {
      if (requestId !== lookupRequestRef.current) return;
      setLookedUpItemId(null);
      showToast(err.message || 'Error communicating with backend', 'error');
    } finally {
      if (requestId === lookupRequestRef.current) {
        setLookingUp(false);
      }
    }
  };

  useEffect(() => {
    const normalized = keyCodeInput.trim();
    if (!/^(?:DM-\d{4,}|DMDAS-[A-Z0-9]{6,})$/i.test(normalized)) return;

    const timeoutId = window.setTimeout(() => {
      handleLookup(undefined, normalized);
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [keyCodeInput]);

  const handleConfirmCollection = async (itemToConfirm?: KeycodeItem) => {
    const target = itemToConfirm || matchedItem;
    if (!target) return false;
    if (target.status === 'Collected') {
      showToast('This manual has already been claimed', 'info');
      return false;
    }
    if (lookedUpItemId !== target.id) {
      showToast('Look up the student keycode before confirming collection', 'info');
      return false;
    }

    setConfirming(true);
    try {
      const confirmedItem = await confirmKeycodeCollection(target.keycode);
      showToast(
        `Manual collection confirmed for ${target.studentName} (${target.courseCode})!`,
        'success'
      );

      setMatchedItem(confirmedItem);
      setLookedUpItemId(confirmedItem.id);
      setAwaitingList((current) =>
        current.filter((item) => item.id !== confirmedItem.id)
      );

      await loadAwaitingList();
      return true;
    } catch (err: any) {
      showToast(err.message || 'Failed to confirm manual collection', 'error');
      return false;
    } finally {
      setConfirming(false);
    }
  };

  const requestConfirmation = (itemToConfirm?: KeycodeItem) => {
    const target = itemToConfirm || matchedItem;
    if (target?.status === 'Collected') {
      showToast('This manual has already been claimed', 'info');
      return;
    }
    if (target && lookedUpItemId === target.id) {
      setPendingConfirmation(target);
    } else {
      showToast('Look up the student keycode before confirming collection', 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Subtitle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Keycode Verification
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Verify student keycodes, inspect live face captures, and confirm manual collections.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            unlockScanAudio();
            setScannerModalOpen(true);
          }}
          className="px-4 py-2.5 bg-[#E1193E] hover:bg-[#C20E30] text-white rounded-xl text-sm font-semibold transition-all shadow-xs flex items-center justify-center gap-2 shrink-0"
        >
          <QrCode className="w-4 h-4" />
          <span>Verify &amp; Handover Manual (QR + Face)</span>
        </button>
      </div>

      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Recent Handovers</h3>
          <span className="text-xs text-slate-400 font-medium">
            {recentHandovers.length} recorded
          </span>
        </div>

        {recentHandovers.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400 bg-slate-50/50 rounded-xl">
            Confirmed handovers will appear here as they are scanned.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentHandovers.map((handover) => (
              <div
                key={handover.id}
                className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">
                    {handover.studentName}
                  </p>
                  <p className="text-xs text-slate-500 font-mono">
                    {handover.matricNumber}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {handover.courseCode} · {handover.courseTitle}
                  </p>
                </div>
                <time
                  dateTime={handover.collectedAt}
                  className="shrink-0 text-right text-[11px] text-slate-400"
                >
                  {new Date(handover.collectedAt).toLocaleString()}
                </time>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Verify Student Keycode Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900">
          Verify Student Keycode
        </h3>

        <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={keyCodeInput}
            onChange={(e) => {
              setKeyCodeInput(e.target.value.toUpperCase());
              setMatchedItem(null);
              setLookedUpItemId(null);
            }}
            placeholder="ENTER KEYCODE (E.G. DM-1234)"
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-900 placeholder:text-slate-400 font-mono text-sm tracking-wider uppercase focus:outline-none focus:ring-2 focus:ring-red-100 focus:border-[#E1193E]"
          />
          <button
            type="submit"
            disabled={lookingUp}
            className="px-6 py-2.5 bg-[#E1193E] hover:bg-[#C20E30] text-white font-semibold text-sm rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {lookingUp && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Look Up</span>
          </button>
        </form>

        {/* Keycode Match Found Card */}
        {matchedItem && (
          <div className="mt-6 p-5 sm:p-6 bg-slate-50/70 border border-slate-200/80 rounded-2xl space-y-5 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-400 tracking-wider uppercase">
                  Keycode Match Found
                </span>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${matchedItem.status === 'Collected'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-sky-50 text-sky-600 border-sky-100/60'
                  }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${matchedItem.status === 'Collected' ? 'bg-emerald-500' : 'bg-sky-500'
                    }`} />
                  {matchedItem.status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  lookupRequestRef.current += 1;
                  setKeyCodeInput('');
                  setMatchedItem(null);
                  setLookedUpItemId(null);
                  setPendingConfirmation(null);
                  setLookingUp(false);
                }}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
                aria-label="Cancel lookup"
                title="Cancel lookup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Red bold Keycode */}
            <div>
              <h1 className="text-2xl sm:text-3xl font-black font-mono tracking-wider text-[#E1193E]">
                {matchedItem.keycode}
              </h1>
            </div>

            {/* Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white p-3.5 rounded-xl border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Student
                </span>
                <span className="text-sm font-bold text-slate-800 block mt-0.5">
                  {matchedItem.studentName}
                </span>
                <span className="text-xs text-slate-500 font-mono block">
                  {matchedItem.matric}
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Manual
                </span>
                <span className="text-sm font-bold text-slate-800 block mt-0.5">
                  {matchedItem.courseCode}
                </span>
                <span className="text-xs text-slate-500 block truncate">
                  {matchedItem.courseTitle}
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Paid To
                </span>
                <span className="text-sm font-bold text-slate-800 block mt-0.5">
                  {matchedItem.representativeName || 'Representative unavailable'}
                </span>
                <span className="text-xs text-slate-500 block mt-0.5">
                  Course Representative
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Department
                </span>
                <span className="text-sm font-bold text-slate-800 block mt-0.5">
                  {matchedItem.department || 'Department unavailable'}
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Amount Paid
                </span>
                <span className="text-sm font-bold text-slate-900 block mt-0.5">
                  ₦{matchedItem.amount.toLocaleString()}
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-slate-100">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Payment Reference
                </span>
                <span className="text-xs font-mono font-semibold text-slate-700 block mt-0.5">
                  {matchedItem.transactionRef}
                </span>
              </div>

              {matchedItem.status === 'Collected' && (
                <div className="bg-white p-3.5 rounded-xl border border-slate-100">
                  <span className="text-[11px] font-medium text-slate-400 block">
                    Collected At
                  </span>
                  <span className="text-sm font-bold text-slate-800 block mt-0.5">
                    {matchedItem.collectedAt
                      ? new Date(matchedItem.collectedAt).toLocaleString()
                      : 'Collection timestamp unavailable'}
                  </span>
                </div>
              )}
            </div>

            {matchedItem.status === 'Collected' ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">
                This manual has already been claimed.
              </div>
            ) : (
              <button
                onClick={() => requestConfirmation()}
                disabled={confirming}
                className="w-full py-3.5 bg-[#E1193E] hover:bg-[#C20E30] text-white rounded-xl font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
              >
                {confirming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4 stroke-[3]" />
                )}
                <span>Confirm Manual Collection</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Students Awaiting Pickup Section */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Students Awaiting Pickup
          </h3>
          <span className="text-xs text-slate-400 font-medium">
            {awaitingList.length} waiting
          </span>
        </div>

        {initialLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 text-[#E1193E] animate-spin" />
            <p className="text-xs text-slate-400">Loading awaiting students...</p>
          </div>
        ) : awaitingList.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400 bg-slate-50/50 rounded-xl">
            No students currently awaiting pickup.
          </div>
        ) : (
          <div className="overflow-x-auto -mx-6 px-6">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 pr-4">Student</th>
                  <th className="py-3 px-4">Manual</th>
                  <th className="py-3 px-4">Payment Reference</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {awaitingList.map((item) => (
                  <tr
                    key={item.id}
                    className="transition-colors"
                  >
                    <td className="py-3.5 pr-4">
                      <span className="font-bold text-slate-900 block">
                        {item.studentName}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {item.matric}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">
                        {item.courseCode}
                      </span>
                      <span className="text-[11px] text-slate-400 block truncate max-w-xs">
                        {item.courseTitle}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      {item.transactionRef}
                    </td>

                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      ₦{item.amount.toLocaleString()}
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-600 border border-sky-100/60">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                        {item.status}
                      </span>
                    </td>

                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pendingConfirmation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-collection-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="confirm-collection-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Confirm Manual Collection
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  Are you sure you want to confirm this user?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirmation(null)}
                disabled={confirming}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
                aria-label="Close confirmation modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4">
              <p className="text-sm font-bold text-slate-800">
                {pendingConfirmation.studentName}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {pendingConfirmation.courseCode} · {pendingConfirmation.keycode}
              </p>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingConfirmation(null)}
                disabled={confirming}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                No
              </button>
              <button
                type="button"
                onClick={async () => {
                  const confirmed = await handleConfirmCollection(pendingConfirmation);
                  if (confirmed) {
                    setPendingConfirmation(null);
                  }
                }}
                disabled={confirming}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C20E30] disabled:opacity-50"
              >
                {confirming && <Loader2 className="h-4 w-4 animate-spin" />}
                Yes, confirm
              </button>
            </div>
          </div>
        </div>
      )}

      <VerifyHandoverModal
        isOpen={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        onHandoverSuccess={(handover) => {
          setRecentHandovers((current) =>
            [handover, ...current.filter((item) => item.id !== handover.id)].slice(0, 8)
          );
          void loadAwaitingList();
        }}
      />
    </div>
  );
}
