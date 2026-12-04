import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ThemeToggle from "@/components/portal/ThemeToggle";

export const metadata: Metadata = {
  title: "Privacy Policy | DMDAS",
  description:
    "How DMDAS collects, uses, protects, and retains personal data under Nigeria's NDPA 2023.",
};

const sections = [
  {
    title: "1. NDPA Compliance and Scope",
    paragraphs: [
      "DMDAS (Digital Manual Distribution and Accountability System), available at dmdas.com.ng, is committed to handling personal data in line with the Nigeria Data Protection Act 2023 (NDPA) and applicable data protection requirements. This policy explains how personal data is collected and used when you visit the public website or use DMDAS services.",
      "This notice applies to information processed by DMDAS in its role as a data controller or processor, as applicable to the service and processing activity. It does not replace any separate notice provided by your institution or payment provider.",
    ],
  },
  {
    title: "2. Personal Data We Collect",
    paragraphs: [
      "Depending on how you use DMDAS, we may process your name, contact details, institution and department, matriculation number, account credentials, verification status, email OTP records, student ID image, and live webcam facial capture used for student verification. We may also process order details, course and manual selections, receipts, QR codes or alphanumeric keycodes, collection status, payment references, and Course Representative payout details.",
      "Technical information may include device and browser details, IP address, security and diagnostic events, and essential browser-storage identifiers. Payment card credentials are handled by the relevant payment provider rather than stored by DMDAS.",
    ],
  },
  {
    title: "3. Lawful Basis and Purposes",
    paragraphs: [
      "We process data where necessary to provide the service and perform our agreement with you, comply with legal obligations, protect users and platform integrity through legitimate interests, or with your consent where consent is required. Sensitive personal data, including biometric data, is processed only where a valid condition under the NDPA applies and with any required consent or safeguards.",
      "Purposes include creating and securing accounts, confirming student eligibility, facilitating orders and payments, issuing receipts and single-use collection codes, recording handovers, supporting users, preventing fraud, resolving disputes, maintaining service reliability, and meeting legal requirements. We do not use verification captures to identify you for unrelated purposes or to train general-purpose facial recognition systems.",
    ],
  },
  {
    title: "4. Biometric and Facial Verification",
    paragraphs: [
      "A live webcam facial capture and student ID upload may be used only to verify that an account corresponds to an eligible student and to protect the manual distribution process. Access is limited to personnel and service providers who need the information for verification, support, or security. The capture is not used for advertising or unrelated profiling.",
      "Verification data is transmitted over HTTPS/TLS and may be compressed to reduce transfer and storage size. We apply access and security controls and retain the data only for as long as needed for verification, security, dispute handling, and legal obligations. You may request deletion; after identity and legal checks, we will delete or de-identify it where no lawful retention ground or unresolved claim requires continued retention.",
    ],
  },
  {
    title: "5. Third-Party Processors and Sharing",
    paragraphs: [
      "We share only the information reasonably needed with service providers that support DMDAS, under appropriate confidentiality and data protection arrangements. These providers may include Squad by GTCO and Paystack for payment processing; Vercel for hosting and delivery; MongoDB Atlas for database services; Cloudinary for media storage and delivery; and Resend for transactional email.",
      "Payment providers process payment information under their own privacy notices. We may also disclose information to an institution or Course Representative when needed to verify eligibility, fulfil a manual order, reconcile collection, or resolve a dispute, and to authorities where required by law. We do not sell personal data.",
    ],
  },
  {
    title: "6. Security and Retention",
    paragraphs: [
      "Security measures include HTTPS/TLS encryption in transit, password hashing using bcrypt, role-based access control (RBAC), restricted administrative access, and atomic transaction locks for operations that must not be processed more than once. We also use operational safeguards to detect suspicious activity and protect order and payout records.",
      "No online service can guarantee absolute security. We retain information only for the periods needed to provide the service, meet accounting and legal obligations, maintain security, and resolve disputes. When no longer needed, data is securely deleted or de-identified in line with our retention practices and applicable law.",
    ],
  },
  {
    title: "7. Your NDPA Data Subject Rights",
    paragraphs: [
      "Subject to applicable law and verification of your identity, you may request access to your personal data, correction of inaccurate or incomplete information, erasure, restriction of processing, or portability where applicable. You may object to processing based on legitimate interests and withdraw consent for consent-based processing; withdrawal does not affect processing already lawfully carried out.",
      "You may also lodge a complaint with the Nigeria Data Protection Commission (NDPC). To exercise a right or ask about a decision made through verification, contact support@dmdas.com.ng. We may need to retain limited information where required by law or to establish, exercise, or defend a legal claim.",
    ],
  },
  {
    title: "8. Essential Cookies and Local Storage",
    paragraphs: [
      "DMDAS uses essential browser storage, including cookies and local storage, to support core functions such as authentication, session continuity, security, and remembering your cookie-consent choice. These functions remain active when you decline optional analytics because they are necessary to provide the service you request.",
      "Optional analytics cookies or similar technologies are used only where enabled and permitted by your choice. You can accept or decline optional analytics using the consent banner. You can also manage cookies in your browser settings, though disabling essential storage may prevent parts of DMDAS from working. The consent record is stored in local storage and in a first-party cookie so your choice can be remembered.",
    ],
  },
  {
    title: "9. Contact",
    paragraphs: [
      "For privacy questions, data-subject requests, or concerns about this policy, contact DMDAS at support@dmdas.com.ng. Please include enough information for us to identify your account and respond securely; do not email passwords or payment-card details.",
      "We may update this policy as our services or legal obligations change. The effective date at the top indicates when this version applies. Material changes will be communicated through the website or another appropriate channel.",
    ],
  },
];

export default function PrivacyPage() {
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
            Privacy Policy
          </h1>
          <p className="mt-3 text-sm text-gray-500 dark:text-zinc-400">
            Effective date: December 3, 2026
          </p>
          <p className="mt-5 max-w-3xl leading-relaxed text-gray-600 dark:text-zinc-400">
            This policy describes how DMDAS handles personal data when you use our website and course manual distribution services, including verification and payment-related information.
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
