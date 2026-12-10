"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import {
  fetchSuperRepDisputes,
  resolveSuperRepDispute,
} from "../../lib/superRepApi";
import type { SuperRepDisputeItem } from "../../types";

type DisputeTab = "all" | "open" | "resolved" | "escalated";

export default function SuperRepDisputesPage() {
  const { showToast } = useToast();
  const [disputes, setDisputes] = useState<SuperRepDisputeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DisputeTab>("all");
  const [selected, setSelected] = useState<SuperRepDisputeItem | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadDisputes = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchSuperRepDisputes();
      setDisputes(items);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to load disputes.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadDisputes();
  }, [loadDisputes]);

  const filtered = disputes.filter((d) =>
    activeTab === "all" ? true : d.status === activeTab
  );

  const openInspector = (item: SuperRepDisputeItem) => {
    setSelected(item);
    setResolutionNote(item.resolutionNote || "");
  };

  const handleDecision = async (status: "resolved" | "escalated") => {
    if (!selected) return;
    if (!resolutionNote.trim()) {
      showToast("Please add a resolution or escalation note.", "error");
      return;
    }

    setSubmitting(true);
    try {
      await resolveSuperRepDispute(selected.id, {
        status,
        resolutionNote: resolutionNote.trim(),
      });
      showToast(
        status === "escalated"
          ? "Dispute escalated to Admin."
          : "Dispute marked as resolved.",
        "success"
      );
      setSelected(null);
      setResolutionNote("");
      await loadDisputes();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Unable to update dispute.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Disputes &amp; Alerts
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Inspect payment timestamps, verified identities, and handover records to resolve or escalate student disputes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadDisputes()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-neutral-800 dark:bg-neutral-950">
        {(
          [
            { key: "all", label: "All Disputes" },
            { key: "open", label: "Open" },
            { key: "resolved", label: "Resolved" },
            { key: "escalated", label: "Escalated" },
          ] as Array<{ key: DisputeTab; label: string }>
        ).map((tab) => {
          const count =
            tab.key === "all"
              ? disputes.length
              : disputes.filter((d) => d.status === tab.key).length;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-[#E1193E] text-white"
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

      {/* Disputes List */}
      <div className="space-y-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-xs font-medium text-slate-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
            Loading departmental disputes...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-400">
            No disputes found in this queue.
          </div>
        ) : (
          filtered.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-slate-300 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-700 sm:flex-row sm:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                      item.status === "open"
                        ? "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        : item.status === "resolved"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                          : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400"
                    }`}
                  >
                    {item.status === "open" && <Clock3 className="h-3 w-3" />}
                    {item.status === "resolved" && (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    {item.status === "escalated" && (
                      <AlertTriangle className="h-3 w-3" />
                    )}
                    {item.status}
                  </span>

                  {item.manual.courseCode && (
                    <span className="font-mono text-xs font-bold text-[#E1193E]">
                      {item.manual.courseCode}
                    </span>
                  )}

                  {item.student.isVerified ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified Student
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Unverified Student
                    </span>
                  )}
                </div>

                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {item.student.fullName}{" "}
                  <span className="font-mono text-xs font-medium text-slate-500 dark:text-zinc-400">
                    ({item.student.matricNumber || "No matric"})
                  </span>
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                  {item.reason}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                  Rep: {item.rep.fullName} • Keycode:{" "}
                  {item.transaction?.keycode || "N/A"} • Filed{" "}
                  {new Date(item.createdAt).toLocaleDateString("en-NG")}
                </p>
              </div>

              <button
                type="button"
                onClick={() => openInspector(item)}
                className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-white dark:hover:bg-neutral-800"
              >
                Inspect &amp; Decide
              </button>
            </article>
          ))
        )}
      </div>

      {/* Dispute Detail Drawer / Modal */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inspect Departmental Dispute"
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-xs dark:bg-black/75"
        >
          <div className="flex h-full w-full max-w-lg flex-col justify-between overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 sm:p-6">
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-neutral-800">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#E1193E]">
                    Dispute Case Evidence
                  </span>
                  <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                    {selected.manual.courseCode || "Manual Dispute"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close dispute details"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400 dark:text-zinc-500">
                    Student
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {selected.student.fullName}
                  </span>
                  <span className="block font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                    {selected.student.matricNumber}
                  </span>
                </div>

                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400 dark:text-zinc-500">
                    Identity Verification
                  </span>
                  <span
                    className={`mt-0.5 inline-flex items-center gap-1 font-semibold ${
                      selected.student.isVerified
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {selected.student.isVerified ? "Verified" : "Unverified"}
                  </span>
                </div>

                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400 dark:text-zinc-500">
                    Payment Timestamp
                  </span>
                  <span className="font-medium text-slate-800 dark:text-zinc-200">
                    {selected.transaction?.paidAt
                      ? new Date(selected.transaction.paidAt).toLocaleString(
                          "en-NG"
                        )
                      : "Unavailable"}
                  </span>
                </div>

                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-400 dark:text-zinc-500">
                    Handover Status
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {selected.transaction?.isCollected
                      ? "Collected"
                      : "Pending Collection"}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 text-xs dark:border-neutral-800">
                <span className="block text-[10px] font-bold uppercase text-slate-400 dark:text-zinc-500">
                  Reported Issue
                </span>
                <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-zinc-300">
                  {selected.reason}
                </p>
              </div>

              <div>
                <label
                  htmlFor="dispute-resolution-note"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                >
                  Resolution / Escalation Note
                </label>
                <textarea
                  id="dispute-resolution-note"
                  rows={4}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Document evidence checked, handover outcome, or reason for escalating to Admin..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-neutral-800">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDecision("resolved")}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Mark Resolved
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDecision("escalated")}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E1193E] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#C20E30] disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowUpRight className="h-4 w-4" />
                )}
                Escalate to Admin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
