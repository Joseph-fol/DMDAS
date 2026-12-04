import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";
import { satoshi } from "./fonts";
import Footer from "@/components/Footer";
import KeycodeModal from "@/components/KeycodeModal";
import AuthModal from "@/components/AuthModal";
import { ModalProvider } from "@/context/ModalContext";
import ScrollReveal from "@/components/ScrollReveal";
import CookieConsentBanner from "@/components/CookieConsentBanner";

export const metadata: Metadata = {
  title: "DMDAS | Digital Manual Distribution and Accountability System",
  description:
    "DMDAS helps higher institutions digitize and streamline course manual distribution, manage keycodes effortlessly, and promote 100% accountability and transparency.",
  keywords: [
    "DMDAS",
    "Digital Manual Distribution",
    "Accountability System",
    "Educational Institution",
    "Keycode Management",
    "Course Manuals",
    "Nigeria University Software",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={satoshi.className}>
      <body className="font-sans antialiased min-h-screen flex flex-col bg-white text-[#1E293B] selection:bg-blue-100 selection:text-blue-700">
        <ModalProvider>
          <Navbar />
          <main className="grow min-w-0 overflow-x-clip">
            <ScrollReveal>{children}</ScrollReveal>
          </main>
          <Footer />
          <KeycodeModal />
          <AuthModal />
          <CookieConsentBanner />
        </ModalProvider>
      </body>
    </html>
  );
}
