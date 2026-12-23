"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import DashboardSkeleton from "@/components/dashboard/DashboardSkeleton";
import { useToast } from "@/context/ToastContext";
import { fetchSuperRepOverview } from "../../lib/superRepApi";
import type { SuperRepOverviewData } from "../../types";

export default function SuperRepDashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<SuperRepOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadOverview = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      try {
        const res = await fetchSuperRepOverview();
        setData(res);
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Unable to load departmental overview.",
          "error"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  const overview = data || {
    department: "Department",
    verifiedRepsCount: 0,
    pendingRepsCount: 0,
    activeManualsCount: 0,
    totalPaidOrders: 0,
    totalCollectedItems: 0,
    collectionRate: 0,
    openDisputesCount: 0,
    courseProgress: [],
    pendingReps: [],
    recentOpenDisputes: [],
  };

  const kpiCards = [
    {
      label: "Verified Reps",
      value: overview.verifiedRepsCount,
      hint: `${overview.pendingRepsCount} awaiting approval`,
      icon: ShieldCheck,
      tone: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-400",
    },
    {
      label: "Active Manuals",
      value: overview.activeManualsCount,
      hint: `${overview.courseProgress.length} total listings`,
      icon: BookOpen,
      tone: "text-blue-600 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-400",
    },
    {
      label: "Collection Rate",
      value: `${overview.collectionRate}%`,
      hint: `${overview.totalCollectedItems} / ${overview.totalPaidOrders} collected`,
      icon: ClipboardCheck,
      tone: "text-[#E1193E] bg-[#FFF0F3] dark:bg-[#E1193E]/15 dark:text-[#ff4d6d]",
    },
    {
      label: "Open Disputes",
      value: overview.openDisputesCount,
      hint:
        overview.openDisputesCount > 0
          ? "Requires oversight review"
          : "All clear",
      icon: AlertTriangle,
      tone: "text-amber-600 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-400",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {overview.department} Oversight
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Read-only accountability metrics for manual sales, pickups, reps, and disputes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin text-[#E1193E]" : ""}`}
            />
            Refresh
          </button>

          <Link
            href="/super-rep/audit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#C20E30]"
          >
            <ClipboardCheck className="h-4 w-4" />
            Handover Audit
          </Link>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        data-tour="section-super-stats"
      >
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-950"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-400">
                  {card.label}
                </span>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.tone}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                {card.value}
              </div>
              <p className="mt-1 text-xs font-medium text-slate-500 dark:text-zinc-400">
                {card.hint}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Course-by-Course Handover Progress */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-950 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Course-by-Course Handover Progress
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Collected manuals vs. confirmed student purchases
              </p>
            </div>
            <Link
              href="/super-rep/manuals"
              className="text-xs font-semibold text-[#E1193E] hover:underline"
            >
              Manage Manuals
            </Link>
          </div>

          {overview.courseProgress.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-neutral-800 dark:text-zinc-400">
              No departmental manuals listed yet.
            </div>
          ) : (
            <div className="space-y-4">
              {overview.courseProgress.map((course) => (
                <div
                  key={course.manualId}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#E1193E]">
                          {course.courseCode}
                        </span>
                        {course.level && (
                          <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-neutral-800 dark:text-zinc-300">
                            {course.level}L
                          </span>
                        )}
                        {course.isPaused && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Paused
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {course.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        Rep: {course.repName}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {course.collectionRate}%
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        {course.collectedCount} / {course.paidCount} picked up
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-neutral-800">
                    <div
                      className="h-full rounded-full bg-[#E1193E] transition-all duration-300"
                      style={{ width: `${Math.min(100, course.collectionRate)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Action Required Queue */}
        <section
          className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-950 lg:col-span-5"
          data-tour="section-super-alerts"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Action Required Queue
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Pending rep approvals and open disputes
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-100 p-3.5 dark:border-neutral-800">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                  <Users className="h-4 w-4 text-[#E1193E]" />
                  <span>Pending Rep Approvals</span>
                </div>
                <Link
                  href="/super-rep/reps"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E1193E] hover:underline"
                >
                  Review All
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>

              {overview.pendingReps.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  No pending Course Rep approvals right now.
                </p>
              ) : (
                <ul className="space-y-2">
                  {overview.pendingReps.map((rep) => (
                    <li
                      key={rep.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-neutral-900"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {rep.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {rep.matricNumber || "No matric"} • {rep.level || "N/A"}L
                        </p>
                      </div>
                      <Link
                        href="/super-rep/reps"
                        className="rounded-lg bg-[#E1193E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#C20E30]"
                      >
                        Review
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-100 p-3.5 dark:border-neutral-800">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <span>Open Departmental Disputes</span>
                </div>
                <Link
                  href="/super-rep/disputes"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E1193E] hover:underline"
                >
                  Open Queue
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>

              {overview.recentOpenDisputes.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>No open disputes in {overview.department}.</span>
                </div>
              ) : (
                <ul className="space-y-2">
                  {overview.recentOpenDisputes.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-neutral-900"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">
                          {d.studentName}{" "}
                          {d.courseCode ? `(${d.courseCode})` : ""}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                          {d.reason}
                        </p>
                      </div>
                      <Link
                        href="/super-rep/disputes"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-zinc-200"
                      >
                        Inspect
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
