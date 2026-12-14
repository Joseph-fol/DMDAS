"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  Building2,
  Check,
  Clock3,
  Copy,
  Loader2,
  MailPlus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useToast } from "@/context/ToastContext";
import { useAuth } from "@/app/context/AuthContext";
import {
  createSuperRepInvite,
  fetchSuperRepInvites,
  fetchSuperRepReps,
  revokeSuperRepInvite,
} from "../../lib/superRepApi";
import type {
  SuperRepCourseRepItem,
  SuperRepInviteItem,
} from "../../types";

type RepsTab = "active" | "invites";
type InviteForm = { fullName: string; matricNumber: string; email: string };

const EMPTY_FORM: InviteForm = {
  fullName: "",
  matricNumber: "",
  email: "",
};

function levelLabel(value?: string | null) {
  const level = String(value || "").match(/\d+/)?.[0];
  return level ? `${level} Level` : "Level not set";
}

function timeRemaining(expiresAt: string, now: number) {
  if (!now) return "Checking expiry...";
  const remaining = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return "Expired";
  const hours = Math.floor(remaining / (60 * 60 * 1000));
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h left`;
  const minutes = Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000));
  return `${hours}h ${minutes}m left`;
}

export default function SuperRepRepsPage() {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [reps, setReps] = useState<SuperRepCourseRepItem[]>([]);
  const [invites, setInvites] = useState<SuperRepInviteItem[]>([]);
  const [loadingReps, setLoadingReps] = useState(true);
  const [loadingInvites, setLoadingInvites] = useState(true);
  const [activeTab, setActiveTab] = useState<RepsTab>("active");
  const [searchTerm, setSearchTerm] = useState("");
  const [previewRep, setPreviewRep] = useState<SuperRepCourseRepItem | null>(
    null,
  );
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState<InviteForm>(EMPTY_FORM);
  const [createdInvite, setCreatedInvite] = useState<{
    inviteLink: string;
    email: string;
    emailSent: boolean;
  } | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const loadReps = useCallback(async () => {
    try {
      setReps(await fetchSuperRepReps());
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Failed to load Course Reps.",
        "error",
      );
    } finally {
      setLoadingReps(false);
    }
  }, [showToast]);

  const loadInvites = useCallback(async () => {
    try {
      setInvites(await fetchSuperRepInvites());
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Failed to load sent invites.",
        "error",
      );
    } finally {
      setLoadingInvites(false);
    }
  }, [showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReps();
      void loadInvites();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInvites, loadReps]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, []);

  const department = String(user?.department || "Department not set");
  const jurisdictionLevel = levelLabel(user?.level);
  const activeReps = useMemo(
    () => reps.filter((rep) => rep.repApprovalStatus === "approved"),
    [reps],
  );
  const filteredReps = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return activeReps;
    return activeReps.filter((rep) =>
      [
        rep.fullName,
        rep.matricNumber,
        rep.level,
        rep.email,
      ].some((value) => String(value || "").toLowerCase().includes(query)),
    );
  }, [activeReps, searchTerm]);

  const copyLink = async (inviteLink: string, inviteId: string) => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopiedLinkId(inviteId);
      showToast("Invitation link copied.", "success");
      window.setTimeout(() => setCopiedLinkId(null), 2500);
    } catch (error) {
      console.error("Unable to copy rep invitation link:", error);
      showToast("Unable to copy the link. Select and copy it manually.", "error");
    }
  };

  const submitInvite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreatingInvite(true);
    try {
      const result = await createSuperRepInvite({
        fullName: inviteForm.fullName.trim(),
        matricNumber: inviteForm.matricNumber.trim().toUpperCase(),
        email: inviteForm.email.trim().toLowerCase(),
      });
      setCreatedInvite({
        inviteLink: result.inviteLink,
        email: inviteForm.email.trim().toLowerCase(),
        emailSent: result.emailSent,
      });
      showToast(
        result.emailSent
          ? "Invitation created and emailed."
          : "Invitation link is ready; email delivery failed.",
        result.emailSent ? "success" : "error",
      );
      setLoadingInvites(true);
      await loadInvites();
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : "Unable to create Course Rep invitation.",
        "error",
      );
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevoke = async (invite: SuperRepInviteItem) => {
    setRevokingId(invite.id);
    try {
      await revokeSuperRepInvite(invite.id);
      showToast("Invitation revoked.", "success");
      setLoadingInvites(true);
      await loadInvites();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to revoke invitation.",
        "error",
      );
    } finally {
      setRevokingId(null);
    }
  };

  const openInviteModal = () => {
    setInviteForm(EMPTY_FORM);
    setCreatedInvite(null);
    setInviteModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Course Rep Management
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            Invite Course Reps for your assigned department and level.
          </p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
            <Building2 className="h-3.5 w-3.5" />
            {department} • {jurisdictionLevel}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openInviteModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
          >
            <MailPlus className="h-4 w-4" />
            Invite Course Rep
          </button>
          <button
            type="button"
            onClick={() => {
              setLoadingReps(true);
              setLoadingInvites(true);
              void loadReps();
              void loadInvites();
            }}
            disabled={loadingReps || loadingInvites}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
          >
            <RefreshCw
              className={`h-4 w-4 ${loadingReps || loadingInvites ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </header>

      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-4 dark:border-neutral-800 sm:flex-row sm:items-center">
          <div className="flex gap-2" role="tablist" aria-label="Course Rep lists">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "active"}
              onClick={() => setActiveTab("active")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                activeTab === "active"
                  ? "bg-[#E1193E] text-white"
                  : "bg-slate-100 text-slate-600 dark:bg-neutral-900 dark:text-zinc-300"
              }`}
            >
              Active Course Reps
              <span className="ml-2 rounded-full bg-white/20 px-1.5 py-0.5">
                {activeReps.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "invites"}
              onClick={() => setActiveTab("invites")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                activeTab === "invites"
                  ? "bg-[#E1193E] text-white"
                  : "bg-slate-100 text-slate-600 dark:bg-neutral-900 dark:text-zinc-300"
              }`}
            >
              Sent Invites
              <span className="ml-2 rounded-full bg-white/20 px-1.5 py-0.5">
                {invites.length}
              </span>
            </button>
          </div>
          {activeTab === "active" && (
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search rep name, matric, level..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
              />
            </div>
          )}
        </div>

        {activeTab === "active" ? (
          loadingReps ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs font-medium text-slate-500 dark:text-zinc-400">
              <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
              Loading active Course Reps...
            </div>
          ) : filteredReps.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-zinc-400">
              No active Course Reps match this search.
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
                    <th className="px-5 py-3.5">Identity Verification</th>
                    <th className="px-5 py-3.5">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-neutral-800">
                  {filteredReps.map((rep) => (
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
                        {rep.matricNumber || "-"}
                      </td>
                      <td className="px-5 py-4 font-semibold text-slate-700 dark:text-zinc-300">
                        {levelLabel(rep.level)}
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
                            {rep.verificationStatus.replace("_", " ")}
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
                          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                            Not linked
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : loadingInvites ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs font-medium text-slate-500 dark:text-zinc-400">
            <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
            Loading sent invitations...
          </div>
        ) : invites.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-zinc-400">
            No Course Rep invitations have been sent yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-neutral-800">
            {invites.map((invite) => {
              const isPending = invite.status === "pending" && Boolean(invite.inviteLink);
              const copied = copiedLinkId === invite.id;
              return (
                <article
                  key={invite.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900 dark:text-white">
                        {invite.fullName}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${
                          invite.status === "accepted"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : invite.status === "pending"
                              ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                              : "bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-zinc-300"
                        }`}
                      >
                        {invite.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                      {invite.matricNumber} • {invite.email}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-400">
                      <Clock3 className="h-3.5 w-3.5" />
                      {isPending
                        ? timeRemaining(invite.expiresAt, now)
                        : `Created ${new Date(invite.createdAt).toLocaleDateString()}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {isPending && invite.inviteLink && (
                      <>
                        <button
                          type="button"
                          onClick={() => void copyLink(invite.inviteLink!, invite.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 dark:border-neutral-700 dark:text-zinc-200 dark:hover:bg-neutral-900"
                        >
                          {copied ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copied ? "Copied!" : "Copy Link"}
                        </button>
                        <button
                          type="button"
                          disabled={revokingId === invite.id}
                          onClick={() => void handleRevoke(invite)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-[11px] font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:text-rose-300 dark:hover:bg-rose-950/30"
                        >
                          {revokingId === invite.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          Revoke
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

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

      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="invite-course-rep-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-950 sm:p-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-neutral-800">
              <div>
                <h3
                  id="invite-course-rep-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  {createdInvite ? "Invitation Sent & Link Ready!" : "Invite Course Rep"}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  {createdInvite
                    ? "This single-use link expires in 72 hours."
                    : "The invitation is limited to your assigned department and level."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                aria-label="Close invitation modal"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createdInvite ? (
              <div className="mt-5 space-y-5">
                <div
                  className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
                    createdInvite.emailSent
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
                      : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300"
                  }`}
                >
                  {createdInvite.emailSent
                    ? `Email sent to ${createdInvite.email}`
                    : `Email delivery failed for ${createdInvite.email}. Share this link directly.`}
                </div>
                <div>
                  <label
                    htmlFor="generated-rep-invite-link"
                    className="mb-2 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                  >
                    Single-use invitation link
                  </label>
                  <input
                    id="generated-rep-invite-link"
                    type="text"
                    readOnly
                    value={createdInvite.inviteLink}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-700 outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-200"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void copyLink(createdInvite.inviteLink, "created-invite")
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-700"
                >
                  {copiedLinkId === "created-invite" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copiedLinkId === "created-invite"
                    ? "Copied!"
                    : "Copy Invite Link"}
                </button>
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:border-neutral-800 dark:text-zinc-200"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitInvite} className="mt-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="invite-full-name"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="invite-full-name"
                      value={inviteForm.fullName}
                      onChange={(event) =>
                        setInviteForm((previous) => ({
                          ...previous,
                          fullName: event.target.value,
                        }))
                      }
                      autoComplete="name"
                      required
                      maxLength={100}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="invite-matric-number"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                    >
                      Matric Number
                    </label>
                    <input
                      id="invite-matric-number"
                      value={inviteForm.matricNumber}
                      onChange={(event) =>
                        setInviteForm((previous) => ({
                          ...previous,
                          matricNumber: event.target.value,
                        }))
                      }
                      required
                      maxLength={30}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm uppercase text-slate-900 outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="invite-email"
                      className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                    >
                      Email Address
                    </label>
                    <input
                      id="invite-email"
                      type="email"
                      value={inviteForm.email}
                      onChange={(event) =>
                        setInviteForm((previous) => ({
                          ...previous,
                          email: event.target.value,
                        }))
                      }
                      autoComplete="email"
                      required
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-900">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                      Department
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                      {department}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-900">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                      Level
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                      {jurisdictionLevel}
                    </p>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={creatingInvite}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {creatingInvite ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MailPlus className="h-4 w-4" />
                  )}
                  {creatingInvite ? "Creating Invitation..." : "Send Invitation"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
