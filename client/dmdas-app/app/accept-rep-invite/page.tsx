"use client";

import axios from "axios";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Loader2, ShieldAlert } from "lucide-react";
import { useAuth, resolvePostAuthRedirect } from "../context/AuthContext";
import type { AuthUser } from "../(rep)/types/portal";
import { apiUrl } from "../lib/apiUrl";
import { normalizeNigerianPhone } from "../lib/phone";

type InviteDetails = {
  fullName: string;
  matricNumber: string;
  email: string;
  department: string;
  level: string;
  accountExists: boolean;
};

type InviteVerification = {
  valid: boolean;
  message?: string;
} & Partial<InviteDetails>;

type InviteAcceptanceResponse = Partial<AuthUser> & {
  message?: string;
  token?: string;
  user?: Partial<AuthUser>;
};

export default function AcceptRepInvitePage() {
  const router = useRouter();
  const { token: authToken, login } = useAuth();
  const [inviteToken, setInviteToken] = useState("");
  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [verificationFailed, setVerificationFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [pin, setPin] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [authRequired, setAuthRequired] = useState(false);

  const verifyInvite = useCallback(async () => {
    const rawToken = new URLSearchParams(window.location.search).get("token") || "";
    if (!rawToken) {
      await Promise.resolve();
      setInviteToken("");
      setLoading(false);
      return;
    }

    try {
      const response = await axios.get<InviteVerification>(
        apiUrl(`/api/auth/rep-invite/${encodeURIComponent(rawToken)}`),
      );
      setInviteToken(rawToken);
      setVerificationFailed(false);
      setErrorMessage(null);
      if (
        response.data.valid &&
        response.data.fullName &&
        response.data.matricNumber &&
        response.data.email &&
        response.data.department &&
        response.data.level &&
        typeof response.data.accountExists === "boolean"
      ) {
        setInvite({
          fullName: response.data.fullName,
          matricNumber: response.data.matricNumber,
          email: response.data.email,
          department: response.data.department,
          level: response.data.level,
          accountExists: response.data.accountExists,
        });
      } else {
        setErrorMessage(response.data.message || null);
      }
    } catch (error) {
      setInviteToken(rawToken);
      setVerificationFailed(true);
      setErrorMessage(
        axios.isAxiosError(error)
          ? (error.response?.data as { message?: string } | undefined)?.message ||
              "Unable to verify this invitation right now."
          : "Unable to verify this invitation right now.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void verifyInvite(), 0);
    return () => window.clearTimeout(timer);
  }, [verifyInvite]);

  const signInHref = `/signin?returnTo=${encodeURIComponent(
    `/accept-rep-invite?token=${encodeURIComponent(inviteToken)}`,
  )}`;

  const handleAccept = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!invite) return;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await axios.post<InviteAcceptanceResponse>(
        apiUrl("/api/auth/rep-invite/accept"),
        invite.accountExists
          ? { token: inviteToken }
          : {
              token: inviteToken,
              phoneNumber: normalizeNigerianPhone(phoneNumber),
              pin,
              acceptedTerms,
            },
        authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {},
      );
      if (!response.data.token) {
        throw new Error("Invitation accepted, but no sign-in token was returned.");
      }

      const acceptedUser: AuthUser = {
        ...(response.data as Partial<AuthUser>),
        ...(response.data.user || {}),
        role: "rep",
        verificationStatus:
          response.data.user?.verificationStatus ||
          response.data.verificationStatus ||
          "unverified",
        faceCaptureUrl:
          response.data.user?.faceCaptureUrl ??
          response.data.faceCaptureUrl ??
          null,
        repApprovalStatus: "approved",
        ...(response.data.token ? { token: response.data.token } : {}),
      };
      login(acceptedUser, response.data.token);
      router.replace(resolvePostAuthRedirect(acceptedUser));
    } catch (error) {
      if (
        axios.isAxiosError(error) &&
        [401, 403].includes(error.response?.status || 0)
      ) {
        setAuthRequired(true);
      }
      setErrorMessage(
        axios.isAxiosError(error)
          ? (error.response?.data as { message?: string } | undefined)?.message ||
              error.message ||
              "Unable to accept this invitation."
          : error instanceof Error
            ? error.message
            : "Unable to accept this invitation.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const invalidInvite = !loading && !invite;

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#fdf8f9] px-4 py-10 text-slate-900 dark:bg-black dark:text-white">
      <section className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-neutral-800 dark:bg-neutral-950 sm:p-9">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-[#E1193E] dark:bg-rose-950/40">
          {invalidInvite ? (
            <ShieldAlert className="h-6 w-6" />
          ) : (
            <BadgeCheck className="h-6 w-6" />
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-3 py-8 text-sm text-slate-600 dark:text-zinc-300">
            <Loader2 className="h-5 w-5 animate-spin text-[#E1193E]" />
            Verifying your invitation...
          </div>
        ) : !invite ? (
          <>
            <h1 className="text-2xl font-black tracking-tight">
              {verificationFailed
                ? "Unable to Verify Invitation"
                : "Invitation Link Expired or Already Used"}
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-zinc-400">
              {verificationFailed
                ? errorMessage
                : errorMessage ||
                  "This single-use Course Rep invitation is no longer valid. Ask your Super Rep to send a new invitation."}
            </p>
            {verificationFailed ? (
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setErrorMessage(null);
                  void verifyInvite();
                }}
                className="mt-6 rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-bold text-white"
              >
                Try Again
              </button>
            ) : (
              <Link
                href="/"
                className="mt-6 inline-flex rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-bold text-white"
              >
                Return to DMDAS
              </Link>
            )}
          </>
        ) : (
          <>
            <h1 className="text-2xl font-black tracking-tight">
              Accept Course Rep Invitation
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
              Confirm the details below to join as a Course Rep. Your invitation
              is single-use and expires after 72 hours.
            </p>

            <dl className="mt-6 grid gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-neutral-900 sm:grid-cols-2">
              {[
                ["Full Name", invite.fullName],
                ["Matric Number", invite.matricNumber],
                ["Email", invite.email],
                ["Department", invite.department],
                ["Level", `${invite.level} Level`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    {label}
                  </dt>
                  <dd className="mt-1 break-words text-sm font-semibold text-slate-900 dark:text-white">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>

            {errorMessage && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
              >
                {errorMessage}
                {(authRequired || (invite.accountExists && !authToken)) && (
                  <Link
                    href={signInHref}
                    className="ml-1 font-bold underline underline-offset-2"
                  >
                    Sign in to continue.
                  </Link>
                )}
              </div>
            )}

            {invite.accountExists ? (
              authToken ? (
                <form onSubmit={handleAccept} className="mt-6">
                  <p className="mb-4 text-sm text-slate-600 dark:text-zinc-400">
                    This email or matric number already has a DMDAS account.
                    Sign in with that account, then confirm the role upgrade.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Confirm & Upgrade to Course Rep
                  </button>
                </form>
              ) : (
                <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  Sign in to the invited DMDAS account before accepting.
                  <Link
                    href={signInHref}
                    className="ml-1 font-bold underline underline-offset-2"
                  >
                    Sign in to continue
                  </Link>
                  .
                </div>
              )
            ) : (
              <form onSubmit={handleAccept} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="rep-invite-phone"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                  >
                    WhatsApp Phone Number
                  </label>
                  <input
                    id="rep-invite-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phoneNumber}
                    onChange={(event) => setPhoneNumber(event.target.value)}
                    placeholder="08123456789"
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="rep-invite-pin"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300"
                  >
                    Create a 6-Digit Security PIN
                  </label>
                  <input
                    id="rep-invite-pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    value={pin}
                    onChange={(event) =>
                      setPin(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm tracking-[0.3em] outline-none focus:border-[#E1193E] dark:border-neutral-800 dark:bg-neutral-900"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
                    DMDAS sign-in uses a 6-digit PIN.
                  </p>
                </div>
                <label className="flex items-start gap-2.5 text-xs leading-5 text-slate-600 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(event) => setAcceptedTerms(event.target.checked)}
                    required
                    className="mt-0.5 h-4 w-4 accent-[#E1193E]"
                  />
                  <span>
                    I agree to the DMDAS{" "}
                    <Link
                      href="/terms"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#E1193E] underline"
                    >
                      Terms & Conditions
                    </Link>{" "}
                    and{" "}
                    <Link
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#E1193E] underline"
                    >
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>
                <button
                  type="submit"
                  disabled={submitting || !acceptedTerms}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-3 text-sm font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create PIN & Activate Rep Account
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}
