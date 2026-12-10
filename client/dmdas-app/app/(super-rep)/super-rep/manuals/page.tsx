"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import {
  fetchSuperRepManuals,
  moderateSuperRepManual,
} from "../../lib/superRepApi";
import type { SuperRepManualItem } from "../../types";

export default function SuperRepManualsPage() {
  const { showToast } = useToast();
  const [manuals, setManuals] = useState<SuperRepManualItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Pause modal state
  const [pauseTarget, setPauseTarget] = useState<SuperRepManualItem | null>(
    null
  );
  const [moderationReason, setModerationReason] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadManuals = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchSuperRepManuals({
        level: levelFilter,
        status: statusFilter,
      });
      setManuals(items);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Unable to load manuals.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [levelFilter, showToast, statusFilter]);

  useEffect(() => {
    void loadManuals();
  }, [loadManuals]);

  const filteredManuals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return manuals;
    return manuals.filter(
      (m) =>
        m.courseCode.toLowerCase().includes(q) ||
        m.courseTitle.toLowerCase().includes(q) ||
        m.repName.toLowerCase().includes(q)
    );
  }, [manuals, searchTerm]);

  const handleConfirmPause = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pauseTarget) return;
    if (!moderationReason.trim()) {
      showToast("Please enter a clear moderation reason.", "error");
      return;
    }

    setSubmittingId(pauseTarget.id);
    try {
      await moderateSuperRepManual(pauseTarget.id, {
        action: "pause",
        moderationReason: moderationReason.trim(),
      });
      showToast(`Paused ${pauseTarget.courseCode} listing.`, "success");
      setPauseTarget(null);
      setModerationReason("");
      await loadManuals();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to pause manual.",
        "error"
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const handleRestore = async (manual: SuperRepManualItem) => {
    setSubmittingId(manual.id);
    try {
      await moderateSuperRepManual(manual.id, {
        action: "restore",
        moderationReason: "Restored by departmental oversight.",
      });
      showToast(`Restored ${manual.courseCode} listing.`, "success");
      await loadManuals();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to restore manual.",
        "error"
      );
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Departmental Manuals Oversight
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Monitor pricing and availability across departmental levels and pause non-compliant listings.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadManuals()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-950 md:grid-cols-12">
        <div className="relative md:col-span-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search course code, title, or Course Rep..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          />
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter by level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          >
            <option value="all">All Levels</option>
            <option value="100">100 Level</option>
            <option value="200">200 Level</option>
            <option value="300">300 Level</option>
            <option value="400">400 Level</option>
            <option value="500">500 Level</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter by moderation status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="paused">Paused / Unpublished</option>
          </select>
        </div>
      </div>

      {/* Manuals Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-950">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
            Loading departmental manuals...
          </div>
        ) : filteredManuals.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-zinc-400">
            No manuals match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-xs dark:divide-neutral-800">
              <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-neutral-900 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3.5">Course</th>
                  <th className="px-5 py-3.5">Course Rep</th>
                  <th className="px-5 py-3.5">Price</th>
                  <th className="px-5 py-3.5">Handover</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
                {filteredManuals.map((manual) => {
                  const busy = submittingId === manual.id;
                  return (
                    <tr
                      key={manual.id}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-neutral-900/60"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#E1193E]">
                            {manual.courseCode}
                          </span>
                          {manual.level && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-neutral-800 dark:text-zinc-300">
                              {manual.level}L
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                          {manual.courseTitle}
                        </div>
                        {manual.isPaused && manual.moderationReason && (
                          <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                            Reason: {manual.moderationReason}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-semibold text-slate-800 dark:text-zinc-200">
                          {manual.repName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                          {manual.repMatric}
                        </div>
                      </td>
                      <td className="px-5 py-4 font-bold text-slate-900 dark:text-white">
                        ₦{manual.price.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-zinc-400">
                        {manual.claimedCount} / {manual.paidCount} collected
                      </td>
                      <td className="px-5 py-4">
                        {manual.isPaused ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            <PauseCircle className="h-3.5 w-3.5" />
                            Paused
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Active
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {manual.isPaused ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRestore(manual)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <PlayCircle className="h-3.5 w-3.5" />
                            )}
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setPauseTarget(manual);
                              setModerationReason("");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            Pause / Unpublish
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pause / Unpublish Modal */}
      {pauseTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pause Manual Listing"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs dark:bg-black/75"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-neutral-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Pause {pauseTarget.courseCode}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {pauseTarget.courseTitle} • Rep: {pauseTarget.repName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPauseTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-900"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPause} className="space-y-4">
              <div>
                <label
                  htmlFor="moderation-reason"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                >
                  Moderation Reason (Required)
                </label>
                <textarea
                  id="moderation-reason"
                  rows={3}
                  required
                  value={moderationReason}
                  onChange={(e) => setModerationReason(e.target.value)}
                  placeholder="e.g. Price discrepancy under departmental review / incorrect edition"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPauseTarget(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingId === pauseTarget.id}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {submittingId === pauseTarget.id && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Confirm Pause
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
