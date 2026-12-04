"use client";

import React, { useState } from "react";
import Link from "next/link";
import axios from "axios";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Loader2,
  Mail,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { apiUrl } from "@/app/lib/apiUrl";
import { resolvePostAuthRedirect, useAuth } from "@/app/context/AuthContext";
import ThemeToggle from "@/components/portal/ThemeToggle";

interface FaqItem {
  id: string;
  audience: "Student" | "Course Rep" | "All Users";
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "manual-purchase-keycode",
    audience: "Student",
    question: "How do I purchase a course manual and retrieve my collection keycode?",
    answer:
      "Sign in to your Student Dashboard, open Purchase Manual, select your active course manual, and complete payment cleanly via Squad Web Checkout. Once your payment succeeds, DMDAS immediately generates a unique keycode (in DM-XXXX format) inside My Manuals, Payments, and your receipt confirmation. Present this keycode to your Course Rep during manual distribution.",
  },
  {
    id: "identity-verification",
    audience: "All Users",
    question:
      "How does identity verification work for Students and Course Reps?",
    answer:
      "Both Students and Course Reps verify their identity in two steps: (1) confirming academic eligibility via Matriculation Number, Institutional Email OTP, or uploading a clear Student ID Card photo, and (2) reviewing our NDPA biometric consent notice and completing a live facial webcam selfie. Matric-validated accounts usually verify automatically, while ID card submissions go through quick administrative review.",
  },
  {
    id: "rep-keycode-handover",
    audience: "Course Rep",
    question:
      "How do Course Reps verify student keycodes and confirm physical handover?",
    answer:
      "Open Keycode Verification in your Course Rep portal, enter or scan the student's collection keycode (DM-XXXX or legacy DMDAS-XXXXXX), confirm the student's identity and paid manual record shown on screen, and tap Confirm Handover. The status immediately updates to Collected so duplicate pickups cannot occur.",
  },
  {
    id: "payments-settlement",
    audience: "All Users",
    question: "How do Squad payments and Course Rep settlements work?",
    answer:
      "Students pay the displayed course manual fee plus gateway charges directly through Squad Web Checkout. Course Reps configure their bank account under Settlement & Payout, track verified sales per manual, and receive payouts according to their institutional settlement schedule.",
  },
  {
    id: "pwa-install",
    audience: "All Users",
    question: "How do I install DMDAS as an app on Android or iPhone?",
    answer:
      "On Android Chrome, tap the Install App button in the bottom prompt banner (or tap Chrome's menu icon and select Install app) to install DMDAS directly onto your device. On iPhone/iPad Safari, tap the Share button at the bottom of Safari and choose Add to Home Screen for a full-screen standalone experience.",
  },
];

const FEEDBACK_CATEGORIES = [
  "General Feedback",
  "Bug Report",
  "Feature Request",
  "Payment / Verification Issue",
  "Other",
] as const;

export default function HelpAndFeedbackPage() {
  const { user } = useAuth();
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  // Feedback form state (null lets authenticated user defaults show until edited)
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [category, setCategory] =
    useState<(typeof FEEDBACK_CATEGORIES)[number]>("General Feedback");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const defaultName = user?.fullName || "";
  const defaultEmail = user?.email || user?.schoolEmail || "";

  const nameValue = nameInput ?? defaultName;
  const emailValue = emailInput ?? defaultEmail;

  const backHref = user ? resolvePostAuthRedirect(user) : "/";
  const backLabel = user ? "Back to Dashboard" : "Back to Home";

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (message.trim().length < 5) {
      setErrorMsg("Please enter at least 5 characters in your message.");
      return;
    }

    setSubmitting(true);
    try {
      const token =
        typeof window !== "undefined" ? sessionStorage.getItem("token") : null;
      const pageUrl =
        typeof window !== "undefined" ? window.location.href : "";

      const res = await axios.post<{ success?: boolean; message?: string }>(
        apiUrl("/api/feedback"),
        {
          name: nameValue.trim() || "Anonymous User",
          email: emailValue.trim(),
          role: user?.role || "visitor",
          category,
          message: message.trim(),
          pageUrl,
        },
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
      );

      setSuccessMsg(
        res.data?.message ||
        "Thank you! Your feedback has been received and forwarded to our support team."
      );
      setMessage("");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const data = err.response?.data as { message?: string } | undefined;
        setErrorMsg(
          data?.message || "Unable to submit feedback right now. Please try again."
        );
      } else {
        setErrorMsg("Unable to submit feedback right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-dvh bg-[#fdf8f9] text-slate-900">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-12">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E1193E] text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-lg font-black tracking-tight text-[#381E25]">
                DMDAS
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Help Center, FAQ &amp; Feedback
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <ThemeToggle compact />
            <Link
              href={backHref}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {backLabel}
            </Link>
          </div>
        </header>

        <section className="mb-8 rounded-3xl border border-[#E1193E]/15 bg-gradient-to-br from-[#381E25] via-[#4B232D] to-[#261217] p-6 text-white shadow-lg sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-rose-100">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Support &amp; Product Feedback
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
            Frequently Asked Questions &amp; Instant Feedback
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-rose-100/90">
            Find quick answers on manual orders, keycode collection, account
            verification, Squad payouts, and mobile installation—or send
            feedback straight to the DMDAS team.
          </p>
        </section>

        <div className="grid gap-8 lg:grid-cols-12">
          {/* Interactive FAQ Accordion */}
          <section
            aria-labelledby="faq-heading"
            className="space-y-3 lg:col-span-7"
          >
            <div className="mb-2 flex items-center justify-between">
              <h2
                id="faq-heading"
                className="text-lg font-bold text-[#381E25]"
              >
                Common Questions
              </h2>
              <span className="text-xs font-medium text-slate-500">
                {FAQ_ITEMS.length} topics
              </span>
            </div>

            {FAQ_ITEMS.map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenFaqId((prev) => (prev === item.id ? null : item.id))
                    }
                    className="flex w-full items-start justify-between gap-3 px-4 py-4 text-left transition hover:bg-slate-50/70 sm:px-5"
                  >
                    <div className="space-y-1">
                      <span className="inline-block rounded-full bg-[#FFF0F3] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#E1193E]">
                        {item.audience}
                      </span>
                      <p className="text-sm font-bold text-slate-900">
                        {item.question}
                      </p>
                    </div>
                    <ChevronDown
                      className={`mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${isOpen ? "rotate-180 text-[#E1193E]" : ""
                        }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3.5 text-xs leading-relaxed text-slate-600 sm:px-5 sm:text-sm">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {/* Instant Feedback Form */}
          <section
            aria-labelledby="feedback-heading"
            className="lg:col-span-5"
          >
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E]">
                  <MessageSquarePlus className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="feedback-heading"
                    className="text-base font-bold text-[#381E25]"
                  >
                    Send Feedback or Report an Issue
                  </h2>
                  <p className="text-xs text-slate-500">
                    Delivered directly to our support inbox
                  </p>
                </div>
              </div>

              {errorMsg && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmitFeedback} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="feedback-name"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Full Name
                  </label>
                  <input
                    id="feedback-name"
                    type="text"
                    value={nameValue}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-[#E1193E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="feedback-email"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Email Address (for replies)
                  </label>
                  <input
                    id="feedback-email"
                    type="email"
                    value={emailValue}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-[#E1193E]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="feedback-category"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Category
                  </label>
                  <select
                    id="feedback-category"
                    value={category}
                    onChange={(e) =>
                      setCategory(
                        e.target.value as (typeof FEEDBACK_CATEGORIES)[number]
                      )
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[#E1193E]"
                  >
                    {FEEDBACK_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="feedback-message"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Message
                  </label>
                  <textarea
                    id="feedback-message"
                    required
                    rows={4}
                    minLength={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your question, bug, or suggestion..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-[#E1193E]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#B81131] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  {submitting ? "Sending Feedback..." : "Submit Feedback"}
                </button>
              </form>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                <a
                  href="mailto:support@dmdas.com.ng"
                  className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-[#E1193E]"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  support@dmdas.com.ng
                </a>
                <div className="flex items-center gap-3">
                  <Link href="/terms" className="hover:text-[#E1193E]">
                    Terms
                  </Link>
                  <Link href="/privacy" className="hover:text-[#E1193E]">
                    Privacy
                  </Link>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
