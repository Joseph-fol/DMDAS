"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, RefreshCw, ShoppingBag } from "lucide-react";
import { getStudentTransactionPage } from "@/app/lib/studentApi";
import { normalizeTransaction } from "@/app/(student)/transaction-history/transactionUtils";
import TransactionList from "@/app/(student)/transaction-history/components/TransactionList";
import type { Transaction } from "@/app/(student)/transaction-history/types";
import { useToast } from "@/context/ToastContext";

export default function SuperRepMyReceiptsPage() {
  const { showToast } = useToast();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);

  const loadReceipts = useCallback(async () => {
    const token =
      typeof window !== "undefined" ? sessionStorage.getItem("token") : null;
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const response = await getStudentTransactionPage(token, 1, 50);
      const normalized = response.records
        .map(normalizeTransaction)
        .filter((tx) => tx.id);
      setTransactions(normalized);
      if (normalized.length > 0) {
        setOpenId((prev) => prev ?? normalized[0].id);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to load your receipts.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void Promise.resolve().then(() => loadReceipts());
  }, [loadReceipts]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Receipts &amp; Pickup Keycodes
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Personal manuals purchased under your account. Expand any paid receipt to scan your QR code cleanly.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadReceipts()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <Link
            href="/super-rep/buy-manuals"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#C20E30]"
          >
            <ShoppingBag className="h-4 w-4" />
            Buy Manuals
          </Link>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-950">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
            Loading your receipts...
          </div>
        ) : (
          <TransactionList
            transactions={transactions}
            openId={openId}
            onToggle={(id) => setOpenId((prev) => (prev === id ? null : id))}
          />
        )}
      </div>
    </div>
  );
}
