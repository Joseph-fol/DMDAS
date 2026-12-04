import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ThemeToggle from "@/components/portal/ThemeToggle";

export const metadata: Metadata = {
  title: "Terms and Conditions | DMDAS",
  description:
    "Terms and conditions for using the DMDAS course manual distribution platform.",
};

const sections = [
  {
    title: "1. Acceptance of Terms",
    paragraphs: [
      "These Terms and Conditions govern your access to and use of DMDAS (Digital Manual Distribution and Accountability System) at dmdas.com.ng and its related services. By creating an account, placing an order, or otherwise using the platform, you agree to these terms. If you do not agree, do not use DMDAS.",
      "You must be legally able to enter into this agreement. We may update these terms from time to time; continued use after an update takes effect constitutes acceptance of the revised terms.",
    ],
  },
  {
    title: "2. Platform Intermediary Role",
    paragraphs: [
      "DMDAS provides technology for ordering, payment tracking, verification, and accountable handover of course manuals. It acts as an intermediary and does not author, approve, or guarantee the academic accuracy, completeness, or suitability of course materials supplied through the platform.",
      "Course Representatives and their departments remain responsible for the academic content, arranging and carrying out physical printing, confirming availability, and the actual handover of printed materials to students. A DMDAS receipt or status does not transfer those responsibilities to DMDAS.",
    ],
  },
  {
    title: "3. Account Registration and Student Verification",
    paragraphs: [
      "You must provide accurate account information, including your matriculation number and institution email address, and keep it current. Verification may require an email one-time password (OTP), an upload of your student identification card, and a live webcam facial capture to help confirm student identity and prevent misuse.",
      "You authorize DMDAS to use these checks for identity and eligibility verification in accordance with our Privacy Policy. Do not impersonate another person or submit altered, misleading, or unauthorized identity information. We may restrict or suspend an account while verification or a suspected discrepancy is reviewed.",
    ],
  },
  {
    title: "4. Course Manual Pricing and Payments",
    paragraphs: [
      "The applicable course manual price and any gateway or service fees will be displayed before you confirm payment. The amount shown at checkout is the amount you authorize; review it before proceeding. Gateway and service fees are identified separately where applicable and are not represented as part of the manual's academic price.",
      "Online payments are processed through the payment gateway shown at checkout, including Squad by GTCO where available. Payment authorization, settlement timing, and any payment-provider terms are also subject to that provider's terms. DMDAS does not receive or store your full payment-card credentials.",
    ],
  },
  {
    title: "5. Digital Receipts and Single-Use Keycodes",
    paragraphs: [
      "After a successful order, DMDAS may issue a digital receipt and a unique QR code or alphanumeric keycode in the format DM-XXXX. Keep these details private and present them only to the authorized Course Representative or department for collection.",
      "A QR code or keycode is intended for single use. Once validated and recorded at handover, it cannot be reused to claim another copy. You are responsible for promptly reporting a lost, exposed, or incorrectly used code.",
    ],
  },
  {
    title: "6. Collection, Refunds, and Disputed Orders",
    paragraphs: [
      "Follow the collection instructions for your institution and verify the manual at handover. An order marked “Collected” is treated as completed and final for refund purposes, except where a dispute was submitted within the applicable dispute window or a refund is required by law.",
      "You must report a payment, delivery, or collection problem within 48 hours of the relevant order event through the support channel. Include the order reference and a clear description. DMDAS may request supporting information and coordinate with the Course Representative, department, or payment provider before deciding an eligible refund or correction. A chargeback or duplicate claim does not guarantee a refund and may temporarily restrict an account while investigated.",
    ],
  },
  {
    title: "7. Course Representative Accounts and Payouts",
    paragraphs: [
      "A Course Representative must provide a settlement account held in the representative's own name and ensure that account details are accurate and authorized for use. Name mismatches, incomplete verification, suspicious activity, unresolved disputes, reversals, or suspected fraud may delay or place a hold on payouts while checks are completed.",
      "Representatives are responsible for the accuracy of their listings and for fulfilling the printing and handover duties described in these terms. DMDAS may correct settlement records, pause transfers, or request further verification where reasonably necessary to protect users and payments.",
    ],
  },
  {
    title: "8. Prohibited Conduct",
    paragraphs: [
      "You must not use DMDAS to commit fraud, evade payment, access another person's account, falsify academic or identity information, duplicate or resell keycodes, interfere with platform security, upload unlawful or infringing material, or disrupt the service. You must not use the platform in violation of applicable law or institutional rules.",
      "We may investigate suspected violations and take proportionate action, including removing content, invalidating a keycode, restricting an account, withholding a payout pending review, or referring credible unlawful conduct to the appropriate authority.",
    ],
  },
  {
    title: "9. Limitation of Liability",
    paragraphs: [
      "DMDAS is provided on an “as available” basis. To the extent permitted by law, DMDAS is not liable for indirect or consequential loss, interruption beyond its reasonable control, or the content, printing quality, availability, or physical handover of materials controlled by a Course Representative or institution.",
      "Nothing in these terms excludes liability that cannot lawfully be excluded, including liability for fraud, willful misconduct, or applicable consumer rights. Our responsibility for a confirmed platform or payment-processing error is limited to taking reasonable steps to investigate and correct that error, subject to applicable law.",
    ],
  },
  {
    title: "10. Governing Law",
    paragraphs: [
      "These terms are governed by the laws of the Federal Republic of Nigeria. The parties will first make reasonable efforts to resolve a dispute through DMDAS support. If it is not resolved, the dispute may be brought before a court of competent jurisdiction in Nigeria.",
    ],
  },
];

export default function TermsPage() {
  return (
    <article className="min-h-screen bg-white py-12 text-gray-900 dark:bg-black dark:text-white sm:py-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#E1193E] transition-colors hover:text-[#C20E30]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to home
          </Link>
          <ThemeToggle compact />
        </div>
        <header className="mb-10 border-b border-gray-100 pb-8 dark:border-neutral-800">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#E1193E]">
            Legal
          </p>
          <h1 className="text-3xl font-black leading-tight text-gray-900 dark:text-white sm:text-4xl">
            Terms and Conditions
          </h1>
          <p className="mt-3 text-sm text-gray-500 dark:text-zinc-400">
            Effective date: December 3, 2026
          </p>
          <p className="mt-5 max-w-3xl leading-relaxed text-gray-600 dark:text-zinc-400">
            These terms explain how DMDAS supports course manual orders, payments, verification, and collection. Please read them before using the platform.
          </p>
        </header>
        <div className="divide-y divide-gray-100 dark:divide-neutral-800">
          {sections.map((section) => (
            <section key={section.title} className="py-7 first:pt-0 last:pb-0">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">{section.title}</h2>
              <div className="mt-3 space-y-3 text-sm leading-7 text-gray-600 dark:text-zinc-400 sm:text-base">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
