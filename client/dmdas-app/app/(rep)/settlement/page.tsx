"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  CreditCard,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  X,
} from "lucide-react";
import { BankAccount, SettlementSummary, WithdrawalRecord } from "@/types/portal";
import {
  getBanks,
  getSettlementData,
  lookupAccountName,
  requestWithdrawal,
  resolveAccountDetails,
} from "@/lib/api";
import { useToast } from "@/context/ToastContext";
import { useAuth } from "@/app/context/AuthContext";

function formatDateTime(value: string) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function renderStatusBadge(status: WithdrawalRecord["status"]) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "success" || normalized === "completed") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        Success
      </span>
    );
  }
  if (normalized === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
      Processing
    </span>
  );
}

interface LookupResult {
  accountName: string;
  nameMatchesProfile: boolean;
}

export default function SettlementPage() {
  const { showToast } = useToast();
  const { updateUser } = useAuth();

  const [data, setData] = useState<SettlementSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [banks, setBanks] = useState<Array<{ name: string; code: string }>>([]);
  const [loadingBanks, setLoadingBanks] = useState(false);

  // Instant bank account lookup & verification form state
  const [selectedBankCode, setSelectedBankCode] = useState("");
  const [selectedBankName, setSelectedBankName] = useState("");
  const [accountNumberInput, setAccountNumberInput] = useState("");
  const [resolvingName, setResolvingName] = useState(false);
  const [lookupResult, setLookupResult] = useState<LookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);
  const [showChangeForm, setShowChangeForm] = useState(false);
  const lastLookupKeyRef = useRef("");

  // Withdraw funds modal state
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawPassword, setWithdrawPassword] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const summary = await getSettlementData();
      setData(summary);
      if (summary.settlementAccount) {
        updateUser({ settlementAccount: summary.settlementAccount });
        if (summary.settlementAccount.bankCode) {
          setSelectedBankCode(summary.settlementAccount.bankCode);
        }
        if (summary.settlementAccount.bankName) {
          setSelectedBankName(summary.settlementAccount.bankName);
        }
        if (summary.settlementAccount.accountNumber) {
          setAccountNumberInput(summary.settlementAccount.accountNumber);
        }
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : "Failed to load settlement information from backend",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [showToast, updateUser]);

  useEffect(() => {
    void loadData();
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setLoadingBanks(true);
    });
    getBanks()
      .then((list) => {
        if (!cancelled) setBanks(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          showToast(
            err instanceof Error ? err.message : "Unable to load Nigerian banks",
            "error"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBanks(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadData, showToast]);

  const isCurrentlyVerified = Boolean(
    data?.settlementAccount?.isVerified && data?.settlementAccount?.accountNumber
  );
  const isEditingFormVisible = !isCurrentlyVerified || showChangeForm;

  // Automatically resolve account name when a bank is chosen AND 10 NUBAN digits are entered
  useEffect(() => {
    const cleaned = accountNumberInput.replace(/\D/g, "");
    if (!isEditingFormVisible || !selectedBankCode || cleaned.length !== 10) {
      return;
    }

    const lookupKey = `${selectedBankCode}:${cleaned}`;
    if (lastLookupKeyRef.current === lookupKey) {
      return;
    }
    lastLookupKeyRef.current = lookupKey;

    let cancelled = false;
    const runLookup = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setResolvingName(true);
      setLookupError(null);
      setLookupResult(null);

      try {
        const res = await lookupAccountName(cleaned, selectedBankCode);
        if (!cancelled) {
          setLookupResult({
            accountName: res.accountName,
            nameMatchesProfile: res.nameMatchesProfile,
          });
        }
      } catch (err: unknown) {
        if (!cancelled) {
          lastLookupKeyRef.current = "";
          setLookupResult(null);
          setLookupError(
            err instanceof Error
              ? err.message
              : "Could not resolve account name."
          );
        }
      } finally {
        if (!cancelled) {
          setResolvingName(false);
        }
      }
    };

    void runLookup();
    return () => {
      cancelled = true;
    };
  }, [isEditingFormVisible, selectedBankCode, accountNumberInput]);

  const handleVerifyAndSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedNumber = accountNumberInput.replace(/\D/g, "");
    if (!selectedBankCode || cleanedNumber.length !== 10) {
      showToast(
        "Select a Nigerian bank and enter a valid 10-digit NUBAN account number.",
        "error"
      );
      return;
    }
    if (!lookupResult?.accountName || !lookupResult.nameMatchesProfile) {
      showToast(
        "Your resolved bank account name must match your DMDAS profile name before saving.",
        "error"
      );
      return;
    }

    setSavingAccount(true);
    try {
      const verified: BankAccount = await resolveAccountDetails(
        cleanedNumber,
        selectedBankName,
        selectedBankCode
      );
      updateUser({ settlementAccount: verified });
      setData((prev) =>
        prev
          ? {
              ...prev,
              settlementAccount: verified,
            }
          : prev
      );
      setShowChangeForm(false);
      showToast(
        `Bank account verified & saved: ${verified.accountName} (${verified.bankName})`,
        "success"
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : "Could not verify and save bank account.",
        "error"
      );
    } finally {
      setSavingAccount(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(withdrawAmount);
    if (!Number.isFinite(amountNum) || amountNum < 1000) {
      showToast("Minimum withdrawal amount is ₦1,000.", "error");
      return;
    }
    if (!withdrawPassword.trim()) {
      showToast("Enter your account PIN / password to confirm withdrawal.", "error");
      return;
    }

    setWithdrawing(true);
    try {
      const record = await requestWithdrawal(amountNum, withdrawPassword);
      showToast(
        `Withdrawal of ₦${amountNum.toLocaleString()} submitted via Squad! Ref: ${record.reference || record.transactionReference || ""}`,
        "success"
      );
      setWithdrawModalOpen(false);
      setWithdrawAmount("");
      setWithdrawPassword("");
      await loadData();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : "Withdrawal failed.",
        "error"
      );
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-2">
        <Loader2 className="w-8 h-8 text-[#E1193E] animate-spin" />
        <p className="text-sm text-slate-500">
          Loading settlement &amp; Squad wallet details...
        </p>
      </div>
    );
  }

  if (!data) return null;

  const totalSales = data.totalSales ?? data.grossSales ?? 0;
  const withdrawableBalance =
    data.withdrawableBalance ?? data.availableBalance ?? 0;
  const account = data.settlementAccount;
  const isVerified = Boolean(account?.isVerified && account?.accountNumber);
  const canWithdraw = isVerified && withdrawableBalance >= 1000;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Settlement &amp; Payout
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Verify your payout bank account and withdraw manual revenue via Squad (GTCO).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setWithdrawModalOpen(true)}
          disabled={!canWithdraw}
          className="px-4 py-2.5 bg-[#E1193E] hover:bg-[#C20E30] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-semibold transition-all shadow-xs flex items-center gap-2 self-start sm:self-auto active:scale-95"
        >
          <span>Withdraw Funds</span>
        </button>
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Total Manual Sales */}
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Total Manual Sales
          </span>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1.5">
            ₦{totalSales.toLocaleString()}
          </div>
          <p className="text-xs text-slate-400 mt-1 font-medium">
            {data.totalTransactions} verified Squad transactions
          </p>
          {typeof data.collectedRevenue === "number" && (
            <span className="text-[11px] text-slate-500 block mt-2">
              Handed over revenue: ₦{data.collectedRevenue.toLocaleString()}
            </span>
          )}
        </div>

        {/* Withdrawable Balance */}
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs flex flex-col justify-between">
          <div>
            <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              Withdrawable Balance
            </span>
            <div className="text-2xl sm:text-3xl font-bold text-[#E1193E] mt-1.5">
              ₦{withdrawableBalance.toLocaleString()}
            </div>
            <p className="text-xs text-slate-400 mt-1 font-medium">
              {data.systemDeductionRate === 0
                ? "0% platform fee · Min withdrawal ₦1,000"
                : `After ${data.systemDeductionRate}% fee (-₦${data.systemDeduction.toLocaleString()})`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWithdrawModalOpen(true)}
            disabled={!canWithdraw}
            className="mt-3 w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-[#E1193E] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold transition-colors"
          >
            Withdraw Funds
          </button>
        </div>

        {/* Total Withdrawn */}
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            Total Withdrawn
          </span>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1.5">
            ₦{data.totalWithdrawn.toLocaleString()}
          </div>
          <p className="text-xs text-slate-400 mt-1 font-medium">
            Processed via Squad NIP transfer
          </p>
          <span className="text-[11px] text-slate-500 block mt-2">
            {data.withdrawalHistory.length} payout request
            {data.withdrawalHistory.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Bank Account Verification Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Bank Account Verification
              </h3>
              {isVerified && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Name-Matched &amp; Verified
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter your 10-digit NUBAN account number to automatically resolve and match your bank account name before saving.
            </p>
          </div>

          {isVerified && (
            <button
              type="button"
              onClick={() => {
                lastLookupKeyRef.current = "";
                setLookupResult(null);
                setLookupError(null);
                setShowChangeForm((prev) => !prev);
              }}
              className="px-3 py-1.5 border border-slate-200 text-[#E1193E] hover:bg-red-50/60 rounded-xl text-xs font-semibold transition-colors self-start sm:self-auto"
            >
              {showChangeForm ? "Cancel Update" : "Change Bank Account"}
            </button>
          )}
        </div>

        {isVerified && (
          <div className="p-4 bg-emerald-50/50 border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-white border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0 shadow-xs">
                <Building className="w-5 h-5" />
              </div>
              <div>
                <span className="text-sm font-bold text-slate-900 block">
                  {account.accountName}
                </span>
                <span className="text-xs text-slate-600 block">
                  {account.bankName} ·{" "}
                  <span className="font-mono font-semibold">
                    {account.accountNumber}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 mt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified payout destination · Manual creation unlocked
                </span>
              </div>
            </div>

            <div className="text-left sm:text-right text-xs text-slate-500">
              <p className="font-semibold text-slate-700">Settlement via Squad</p>
              <p className="text-slate-400 text-[11px] mt-0.5">
                Instant NIBSS NIP transfer
              </p>
            </div>
          </div>
        )}

        {isEditingFormVisible && (
          <form
            onSubmit={handleVerifyAndSaveAccount}
            className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4"
          >
            {!isVerified && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Verify your personal Nigerian bank account below to unlock manual publishing and Squad withdrawals.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="settlement-bank-select"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nigerian Bank
                </label>
                <select
                  id="settlement-bank-select"
                  value={selectedBankCode}
                  disabled={loadingBanks || savingAccount}
                  onChange={(e) => {
                    const code = e.target.value;
                    const found = banks.find((b) => b.code === code);
                    lastLookupKeyRef.current = "";
                    setLookupResult(null);
                    setLookupError(null);
                    setSelectedBankCode(code);
                    setSelectedBankName(found?.name || "");
                  }}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-red-100 focus:border-[#E1193E]"
                >
                  <option value="">
                    {loadingBanks ? "Loading Nigerian banks..." : "Select bank"}
                  </option>
                  {banks.map((bank) => (
                    <option key={`${bank.code}-${bank.name}`} value={bank.code}>
                      {bank.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="settlement-nuban-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  10-Digit NUBAN Account Number
                </label>
                <input
                  id="settlement-nuban-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={accountNumberInput}
                  onChange={(e) => {
                    lastLookupKeyRef.current = "";
                    setLookupResult(null);
                    setLookupError(null);
                    setAccountNumberInput(
                      e.target.value.replace(/\D/g, "").slice(0, 10)
                    );
                  }}
                  placeholder="0123456789"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-red-100 focus:border-[#E1193E]"
                />
              </div>
            </div>

            {/* Instant Account Resolution Preview */}
            {resolvingName && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600"
              >
                <Loader2 className="w-4 h-4 animate-spin text-[#E1193E]" />
                <span>Resolving account name...</span>
              </div>
            )}

            {!resolvingName && lookupResult && (
              <div
                aria-live="polite"
                className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 text-xs ${
                  lookupResult.nameMatchesProfile
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                {lookupResult.nameMatchesProfile ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider font-bold opacity-80">
                    Resolved Account Name
                  </p>
                  <p className="text-sm font-extrabold tracking-wide mt-0.5 uppercase">
                    {lookupResult.accountName}
                  </p>
                  <p className="mt-1">
                    {lookupResult.nameMatchesProfile
                      ? "Account name matches your registered DMDAS profile."
                      : "Warning: This account appears to belong to someone else and does not match your DMDAS profile name."}
                  </p>
                </div>
              </div>
            )}

            {!resolvingName && lookupError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-800"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{lookupError}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={
                  savingAccount ||
                  resolvingName ||
                  !lookupResult?.accountName ||
                  !lookupResult.nameMatchesProfile
                }
                className="px-4 py-2.5 bg-[#E1193E] hover:bg-[#C20E30] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                {savingAccount && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Verify &amp; Save Account</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Withdrawal History Table */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
        <h3 className="text-base font-bold text-slate-900">
          Withdrawal History
        </h3>

        {data.withdrawalHistory.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            No withdrawals yet. Once students purchase manuals, you can withdraw funds here.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-6 px-6">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 pr-4">Reference</th>
                  <th className="py-3 px-4">Bank Account</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 pl-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {data.withdrawalHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/50">
                    <td className="py-3.5 pr-4 font-mono font-medium text-slate-700">
                      {item.transactionReference || item.reference}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">
                        {item.bankName}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {item.accountNumber} · {item.accountName}
                      </span>
                      {item.failureReason && (
                        <span className="block text-[11px] text-red-600 mt-0.5">
                          {item.failureReason}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      ₦{item.amount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">
                      {formatDateTime(item.dateTime)}
                    </td>
                    <td className="py-3.5 pl-4 text-right">
                      {renderStatusBadge(item.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payment Transaction History Section */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs space-y-4">
        <h3 className="text-base font-bold text-slate-900">
          Payment Transaction History
        </h3>

        {data.transactions.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">
            No confirmed manual purchases yet.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-6 px-6">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 pr-4">Payment Reference</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Manual</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 pl-4 text-right">Keycode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {data.transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/50">
                    <td className="py-3.5 pr-4 font-mono font-medium text-slate-700">
                      {tx.transactionRef}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">
                        {tx.studentName}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {tx.matric}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">
                        {tx.courseCode}
                      </span>
                      <span className="text-[11px] text-slate-400 block truncate max-w-xs">
                        {tx.courseTitle}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      ₦{tx.amount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">
                      {formatDateTime(tx.date)}
                    </td>
                    <td className="py-3.5 pl-4 text-right">
                      <span className="font-mono font-bold text-[#E1193E] tracking-wide">
                        {tx.keycode}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Withdraw Funds Modal */}
      {withdrawModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          onClick={() => setWithdrawModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="withdraw-funds-title"
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[#E1193E]" />
                <h3
                  id="withdraw-funds-title"
                  className="text-base font-bold text-slate-900"
                >
                  Withdraw Funds via Squad
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close withdraw modal"
                onClick={() => setWithdrawModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleWithdraw} className="mt-4 space-y-4">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  Verified Destination Bank
                </span>
                <div className="p-3 bg-emerald-50/50 rounded-xl border border-emerald-200 text-xs text-slate-700">
                  <p className="font-bold text-slate-900">{account.accountName}</p>
                  <p className="text-slate-600 mt-0.5">
                    {account.bankName} · {account.accountNumber}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="squad-withdraw-amount"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Amount (₦)
                  </label>
                  <button
                    type="button"
                    onClick={() => setWithdrawAmount(String(withdrawableBalance))}
                    className="text-[11px] font-bold text-[#E1193E] hover:underline"
                  >
                    Max (₦{withdrawableBalance.toLocaleString()})
                  </button>
                </div>
                <input
                  id="squad-withdraw-amount"
                  type="number"
                  min={1000}
                  max={withdrawableBalance}
                  step="1"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder="Enter amount (min ₦1,000)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-red-100 focus:border-[#E1193E]"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="squad-withdraw-password"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Confirm Account PIN / Password
                </label>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="squad-withdraw-password"
                    type="password"
                    value={withdrawPassword}
                    onChange={(e) => setWithdrawPassword(e.target.value)}
                    placeholder="Enter your 6-digit PIN"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-red-100 focus:border-[#E1193E]"
                    required
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setWithdrawModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={withdrawing || !canWithdraw}
                  className="px-4 py-2 bg-[#E1193E] hover:bg-[#C20E30] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {withdrawing && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Confirm Transfer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
