import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "Terms & Conditions | DMDAS",
  description:
    "DMDAS platform Terms & Conditions covering student manual purchases, single-use QR/keycodes, and Course Representative payouts.",
};

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#fdf8f9] px-4 py-10 text-slate-800 sm:px-8">
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                DMDAS Terms &amp; Conditions
              </h1>
              <p className="text-xs text-slate-500">
                Effective Version: 2026-12-03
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
              1. Account Registration &amp; Identity Verification
            </h2>
            <p>
              By registering on DMDAS, you certify that your full name, matriculation number, department, and level belong solely to you. Full names and matriculation numbers cannot be altered once registered without departmental review. Live face capture and institutional ID verification are mandatory to prevent proxy impersonation.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              2. Manual Purchases &amp; Single-Use QR / Keycode Rules
            </h2>
            <p>
              Each paid manual generates a single-use collection keycode (<span className="font-mono font-semibold text-slate-800">DM-XXXX</span>) and QR pass. Once scanned or confirmed during physical handover by your Course Representative, the order is permanently marked <strong>Collected</strong> and cannot be reused or transferred.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              3. Course Representative Settlement &amp; Accountability
            </h2>
            <p>
              Course Representatives must link and verify a Nigerian bank account whose resolved account holder name matches their registered DMDAS profile before publishing manuals or requesting Squad payouts.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">
              4. Privacy &amp; Policy Updates
            </h2>
            <p>
              Your use of DMDAS is also governed by our{" "}
              <Link href="/privacy" className="font-semibold text-[#E1193E] underline">
                Privacy Policy
              </Link>
              . Continued use following updates constitutes acceptance of the revised terms.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
