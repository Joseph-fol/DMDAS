import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";

export const metadata = {
  title: "Privacy Policy | DMDAS",
  description:
    "DMDAS Privacy Policy & NDPA Compliance Notice explaining identity verification, biometric live face capture, and essential browser storage.",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#fdf8f9] px-4 py-10 text-slate-800 sm:px-8">
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E]">
              <LockKeyhole className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                DMDAS Privacy Policy
              </h1>
              <p className="text-xs text-slate-500">
                Nigeria Data Protection Act (NDPA) Notice · Version 2026-12-03
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Link>
        </div>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-600">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              1. Information We Collect
            </h2>
            <p>
              DMDAS collects registration details (full name, matriculation number, university/departmental email, phone number, department, and academic level), payment transaction records processed via Squad (GTCO), and verification artifacts (student ID cards and live webcam face capture photos).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              2. Identity &amp; Live Facial Verification
            </h2>
            <p>
              Live face captures are collected strictly with explicit consent to prevent manual theft and proxy impersonation during physical manual handover. Verification photos are displayed solely to authorized Course Representatives and administrators for in-person handover checks.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              3. Cookies, Session &amp; PWA Storage
            </h2>
            <p>
              Essential session storage, PWA service worker caches, and preference cookies keep your account signed in and allow offline viewing of purchased QR keycodes. Optional analytics cookies are only enabled if you choose <strong>Accept All</strong> on our cookie banner.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              4. Your Rights &amp; Policy Reference
            </h2>
            <p>
              You may request review or deletion of your verification records via your institutional administrator at the end of your academic cycle. Also review our{" "}
              <Link href="/terms" className="font-semibold text-[#E1193E] underline">
                Terms &amp; Conditions
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
