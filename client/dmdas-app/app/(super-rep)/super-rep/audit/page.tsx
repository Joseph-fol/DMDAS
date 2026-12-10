"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import { fetchSuperRepAudit } from "../../lib/superRepApi";
import type { SuperRepAuditItem } from "../../types";

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-NG", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SuperRepAuditPage() {
  const { showToast } = useToast();
  const [records, setRecords] = useState<SuperRepAuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [courseFilter, setCourseFilter] = useState("");
  const [matricFilter, setMatricFilter] = useState("");
  const [keycodeFilter, setKeycodeFilter] = useState("");
  const [collectionStatus, setCollectionStatus] = useState<
    "all" | "collected" | "pending"
  >("all");

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSuperRepAudit({
        collectionStatus,
      });
      setRecords(data);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to load handover audit.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [collectionStatus, showToast]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const filteredRecords = useMemo(() => {
    const c = courseFilter.trim().toUpperCase();
    const m = matricFilter.trim().toUpperCase();
    const k = keycodeFilter.trim().toUpperCase();
    return records.filter((item) => {
      if (c && !item.courseCode.toUpperCase().includes(c)) return false;
      if (m && !item.matricNumber.toUpperCase().includes(m)) return false;
      if (k && !item.keycode.toUpperCase().includes(k)) return false;
      return true;
    });
  }, [courseFilter, keycodeFilter, matricFilter, records]);

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      showToast("No records available to export.", "error");
      return;
    }

    const headers = [
      "Student Name",
      "Matric Number",
      "Identity Verified",
      "Course Code",
      "Course Title",
      "Level",
      "Course Rep",
      "Amount Paid (NGN)",
      "Keycode",
      "Paid At",
      "Collection Status",
      "Collected At",
      "Transaction Reference",
    ];

    const rows = filteredRecords.map((r) => [
      r.fullName,
      r.matricNumber,
      r.isVerified ? "Verified" : "Unverified",
      r.courseCode,
      r.courseTitle,
      r.level ? `${r.level}L` : "",
      r.repName,
      r.amountPaid,
      r.keycode,
      formatDateTime(r.paidAt),
      r.isCollected ? "Collected" : "Pending",
      formatDateTime(r.collectedAt),
      r.transactionRef,
    ]);

    const csv = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((row) => row.map(escapeCsvCell).join(",")),
    ].join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const slug = (courseFilter.trim() || "department")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .toLowerCase();
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute("download", `dmdas-handover-audit-${slug}-${dateStamp}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Class list CSV exported.", "success");
  };

  const handlePrintClassList = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center print:hidden">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Handover Audit &amp; Class List Export
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Search verified purchases by matric number, keycode, or course code and export lecturer attendance lists.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAudit()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 shadow-xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:hover:bg-neutral-900"
          >
            <Download className="h-4 w-4 text-[#E1193E]" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={handlePrintClassList}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#C20E30]"
          >
            <Printer className="h-4 w-4" />
            Print Class List
          </button>
        </div>
      </div>

      {/* Print-only Heading */}
      <div className="hidden print:block border-b border-slate-300 pb-3">
        <h1 className="text-xl font-black text-black">
          DMDAS Departmental Class List &amp; Manual Handover Audit
        </h1>
        <p className="text-xs text-slate-700">
          Generated {new Date().toLocaleString("en-NG")} • Total records:{" "}
          {filteredRecords.length}
        </p>
      </div>

      {/* Search & Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-950 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={matricFilter}
            onChange={(e) => setMatricFilter(e.target.value)}
            placeholder="Filter by Matric Number..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          />
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={keycodeFilter}
            onChange={(e) => setKeycodeFilter(e.target.value)}
            placeholder="Filter by Keycode (DMDAS-...)..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          />
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            placeholder="Filter by Course Code..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          />
        </div>

        <div>
          <select
            aria-label="Filter collection status"
            value={collectionStatus}
            onChange={(e) =>
              setCollectionStatus(
                e.target.value as "all" | "collected" | "pending"
              )
            }
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          >
            <option value="all">All Handovers</option>
            <option value="collected">Collected Only</option>
            <option value="pending">Pending Pickup Only</option>
          </select>
        </div>
      </div>

      {/* Audit Ledger Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-950 print:border-slate-300 print:shadow-none">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
            Loading departmental handover audit...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-zinc-400">
            No paid audit records match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-xs dark:divide-neutral-800">
              <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:bg-neutral-900 dark:text-zinc-400">
                <tr>
                  <th className="px-4 py-3.5">Student</th>
                  <th className="px-4 py-3.5">Matric No</th>
                  <th className="px-4 py-3.5">Course</th>
                  <th className="px-4 py-3.5">Keycode</th>
                  <th className="px-4 py-3.5">Amount</th>
                  <th className="px-4 py-3.5">Paid At</th>
                  <th className="px-4 py-3.5">Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
                {filteredRecords.map((item) => (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-neutral-900/60"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white print:text-black">
                        <span>{item.fullName}</span>
                        {item.isVerified && (
                          <ShieldCheck
                            className="h-3.5 w-3.5 text-emerald-500"
                            aria-label="Verified identity"
                          />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-zinc-400">
                        Rep: {item.repName}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold text-slate-700 dark:text-zinc-300 print:text-black">
                      {item.matricNumber || "N/A"}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="font-mono font-bold text-[#E1193E]">
                        {item.courseCode}
                      </span>
                      <div className="max-w-44 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                        {item.courseTitle}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-900 dark:text-white print:text-black">
                      {item.keycode || "—"}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-white print:text-black">
                      ₦{item.amountPaid.toLocaleString()}
                    </td>
                    <td className="px-4 py-3.5 text-[11px] text-slate-500 dark:text-zinc-400">
                      {formatDateTime(item.paidAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      {item.isCollected ? (
                        <div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            Collected
                          </span>
                          <div className="mt-0.5 text-[10px] text-slate-400 dark:text-zinc-500">
                            {formatDateTime(item.collectedAt)}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                          <Clock3 className="h-3 w-3" />
                          Pending Pickup
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
