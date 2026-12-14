"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  BadgeCheck,
  Building2,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import {
  fetchSuperRepReps,
  updateSuperRepApprovalStatus,
} from "../../lib/superRepApi";
import type { SuperRepCourseRepItem } from "../../types";

type RepFilterTab = "all" | "pending" | "approved" | "suspended";

const FILTER_TABS: Array<{ key: RepFilterTab; label: string }> = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending Approval" },
  { key: "approved", label: "Approved" },
  { key: "suspended", label: "Suspended" },
];

export default function SuperRepRepsPage() {
  const { showToast } = useToast();
  const [reps, setReps] = useState<SuperRepCourseRepItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<RepFilterTab>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [previewRep, setPreviewRep] = useState<SuperRepCourseRepItem | null>(
    null
  );

  const loadReps = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchSuperRepReps();
      setReps(items);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to load Course Reps.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadReps();
  }, [loadReps]);

  const handleStatusChange = async (
    rep: SuperRepCourseRepItem,
    nextStatus: "approved" | "suspended"
  ) => {
    setUpdatingId(rep.id);
    try {
      await updateSuperRepApprovalStatus(rep.id, nextStatus);
      setReps((prev) =>
        prev.map((item) =>
          item.id === rep.id ? { ...item, repApprovalStatus: nextStatus } : item
        )
      );
      showToast(
        `${rep.fullName} marked as ${nextStatus}.`,
        "success"
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Unable to update Course Rep status.",
        "error"
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredReps = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reps.filter((rep) => {
      if (activeTab !== "all" && rep.repApprovalStatus !== activeTab) {
        return false;
      }
      if (!q) return true;
      return (
        rep.fullName.toLowerCase().includes(q) ||
        rep.matricNumber.toLowerCase().includes(q) ||
        rep.level.toLowerCase().includes(q) ||
        rep.email.toLowerCase().includes(q)
      );
    });
  }, [activeTab, reps, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Course Rep Management
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Approve or suspend Course Representatives in your department. Settlement bank configuration remains private to each rep.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadReps()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh List
        </button>
      </div>

      {/* Filter tabs + search */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-950 md:flex-row md:items-center">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((tab) => {
            const count =
              tab.key === "all"
                ? reps.length
                : reps.filter((r) => r.repApprovalStatus === tab.key).length;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-[#E1193E] text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-neutral-900 dark:text-zinc-300 dark:hover:bg-neutral-800"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-700 dark:bg-neutral-800 dark:text-zinc-300"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search rep name, matric, level..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          />
        </div>
      </div>

      {/* Reps Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-950">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
            Loading departmental Course Reps...
          </div>
        ) : filteredReps.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-zinc-400">
            No Course Representatives match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-xs dark:divide-neutral-800">
              <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-neutral-900 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3.5">Verification Photo</th>
                  <th className="px-5 py-3.5">Course Rep</th>
                  <th className="px-5 py-3.5">Matric No</th>
                  <th className="px-5 py-3.5">Level</th>
                  <th className="px-5 py-3.5">Identity</th>
                  <th className="px-5 py-3.5">Bank Linked</th>
                  <th className="px-5 py-3.5">Approval</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
                {filteredReps.map((rep) => {
                  const busy = updatingId === rep.id;
                  return (
                    <tr
                      key={rep.id}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-neutral-900/60"
                    >
                      <td className="px-5 py-4">
                        {rep.faceCaptureUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewRep(rep)}
                            aria-label={`Enlarge verification photo for ${rep.fullName}`}
                            className="overflow-hidden rounded-xl border border-slate-200 shadow-xs transition hover:ring-2 hover:ring-[#E1193E]/40 dark:border-neutral-700"
                          >
                            <Image
                              src={rep.faceCaptureUrl}
                              alt={`${rep.fullName} identity verification photo`}
                              width={64}
                              height={64}
                              unoptimized
                              className="h-16 w-16 object-cover"
                            />
                          </button>
                        ) : (
                          <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-slate-100 px-1 text-center text-[10px] font-medium text-slate-500 dark:bg-neutral-800 dark:text-zinc-400">
                            No photo
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {rep.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {rep.email} • {rep.manualsCount} manuals
                        </div>
                      </td>
                      <td className="px-5 py-4 font-mono font-semibold text-slate-700 dark:text-zinc-300">
                        {rep.matricNumber || "N/A"}
                      </td>
                      <td className="px-5 py-4 font-semibold text-slate-700 dark:text-zinc-300">
                        {rep.level ? `${rep.level}L` : "N/A"}
                      </td>
                      <td className="px-5 py-4">
                        {rep.isVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            {rep.verificationStatus}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        {rep.bankLinked ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-400">
                            <Building2 className="h-3.5 w-3.5" />
                            Linked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-neutral-800 dark:text-zinc-400">
                            Not Linked
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold capitalize ${
                            rep.repApprovalStatus === "approved"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                              : rep.repApprovalStatus === "suspended"
                                ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400"
                                : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                          }`}
                        >
                          <BadgeCheck className="h-3.5 w-3.5" />
                          {rep.repApprovalStatus}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {rep.repApprovalStatus !== "approved" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleStatusChange(rep, "approved")}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
                              Approve
                            </button>
                          )}

                          {rep.repApprovalStatus !== "suspended" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleStatusChange(rep, "suspended")}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                            >
                              {busy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <UserX className="h-3.5 w-3.5" />
                              )}
                              Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {previewRep?.faceCaptureUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${previewRep.fullName} verification photo`}
          onClick={() => setPreviewRep(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <div
            className="relative w-full max-w-2xl rounded-2xl border border-white/10 bg-white p-3 shadow-2xl dark:bg-neutral-950"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewRep(null)}
              aria-label="Close verification photo preview"
              className="absolute right-5 top-5 z-10 rounded-full bg-black/60 p-2 text-white transition hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>
            <Image
              src={previewRep.faceCaptureUrl}
              alt={`${previewRep.fullName} identity verification photo`}
              width={1000}
              height={1000}
              unoptimized
              className="max-h-[75vh] w-full rounded-xl object-contain"
            />
            <p className="px-2 pt-3 text-sm font-bold text-slate-900 dark:text-white">
              {previewRep.fullName} - {previewRep.matricNumber || "No matric number"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
