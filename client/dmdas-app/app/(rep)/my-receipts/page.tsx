"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { BookOpen, LoaderCircle, ReceiptText } from "lucide-react";
import { getStudentRecords, getString, toAmount } from "@/app/lib/studentApi";

type PurchaseReceipt = {
  id: string;
  courseCode: string;
  courseTitle: string;
  amount: number;
  paymentStatus: string;
  collectionStatus: "Collected" | "Pending Collection";
  keycode: string;
  transactionRef: string;
  purchasedAt: string;
};

function normalizeReceipt(record: Record<string, unknown>): PurchaseReceipt {
  const isCollected = ["collected", "claimed"].includes(
    getString(record, ["pickupStatus", "dispatchStatus", "collectionStatus"])
      .toLowerCase(),
  );
  const id = getString(record, ["id", "_id", "transactionRef"]);

  return {
    id,
    courseCode: getString(record, ["courseCode"], "Course manual"),
    courseTitle: getString(record, ["courseTitle"], "Manual"),
    amount: toAmount(record.price ?? record.amount),
    paymentStatus: getString(record, ["paymentStatus", "status"], "Paid"),
    collectionStatus: isCollected ? "Collected" : "Pending Collection",
    keycode: getString(record, ["keycode", "keyCode"]),
    transactionRef: getString(record, ["transactionRef", "reference"], "N/A"),
    purchasedAt: getString(record, ["createdAt", "paymentDate"], ""),
  };
}

export default function MyReceiptsPage() {
  const [receipts, setReceipts] = useState<PurchaseReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;

    const loadReceipts = async () => {
      try {
        const records = await getStudentRecords(
          "/api/student/purchasedManuals",
          sessionStorage.getItem("token"),
        );
        if (active) {
          setReceipts(
            records
              .map(normalizeReceipt)
              .filter((receipt) => receipt.id || receipt.keycode),
          );
        }
      } catch (error) {
        console.error("Unable to load rep receipts:", error);
        if (active) {
          setErrorMessage(
            "Unable to load your receipts right now. Please try again.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadReceipts();
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Receipts
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            QR codes and keycodes for manuals you purchased from other reps.
          </p>
        </div>
        <Link
          href="/buy-manuals"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#C20E30]"
        >
          <BookOpen className="h-4 w-4" />
          Buy manuals
        </Link>
      </header>

      {loading ? (
        <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="h-5 w-5 animate-spin" />
          Loading your receipts...
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          {errorMessage}
        </div>
      ) : receipts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-neutral-700 dark:bg-neutral-950">
          <ReceiptText className="mx-auto h-8 w-8 text-slate-400" />
          <h3 className="mt-3 font-semibold text-slate-800 dark:text-white">
            No purchased manuals yet
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Your payment receipts and collection codes will appear here.
          </p>
          <Link
            href="/buy-manuals"
            className="mt-4 inline-flex text-sm font-semibold text-rose-600 hover:underline"
          >
            Browse manuals
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {receipts.map((receipt) => (
            <article
              key={receipt.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-950"
            >
              <div className="flex flex-col gap-5 sm:flex-row">
                <div className="flex shrink-0 justify-center">
                  {receipt.keycode ? (
                    <div className="inline-flex items-center justify-center rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                      <QRCodeSVG
                        value={receipt.keycode}
                        size={144}
                        level="M"
                        includeMargin
                      />
                    </div>
                  ) : (
                    <div className="flex h-40 w-40 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">
                      QR unavailable
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-rose-600">
                      {receipt.courseCode}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                      {receipt.courseTitle}
                    </h3>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                      Payment: {receipt.paymentStatus}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 ${
                        receipt.collectionStatus === "Collected"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {receipt.collectionStatus}
                    </span>
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Alphanumeric keycode
                    </p>
                    <p className="mt-1 break-all font-mono text-lg font-extrabold tracking-wider text-slate-900 dark:text-white">
                      {receipt.keycode || "Not available"}
                    </p>
                  </div>

                  <dl className="space-y-1 text-xs text-slate-500 dark:text-zinc-400">
                    <div className="flex justify-between gap-3">
                      <dt>Amount paid</dt>
                      <dd className="font-semibold text-slate-700 dark:text-zinc-200">
                        ₦{receipt.amount.toLocaleString("en-NG")}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>Reference</dt>
                      <dd className="break-all text-right font-mono">
                        {receipt.transactionRef}
                      </dd>
                    </div>
                    {receipt.purchasedAt && (
                      <div className="flex justify-between gap-3">
                        <dt>Purchased</dt>
                        <dd>{receipt.purchasedAt}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
