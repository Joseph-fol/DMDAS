import type { Metadata } from "next";
import "./globals.css";
import { satoshi } from "./fonts";
import NextTopLoader from 'nextjs-toploader';
import InstallPrompt from "./components/portal/InstallPrompt";
import ServiceWorkerRegistration from "./components/portal/ServiceWorkerRegistration";
import DmdasAiAssistant from "@/components/DmdasAiAssistant";
import { AuthProvider } from "./context/AuthContext";

export const metadata: Metadata = {
  title: "DMDAS | Student Portal",
  description: "Digital Manuals Distribution and Accountability System",
  manifest: "/manifest.json",
  applicationName: "DMDAS Portal",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "DMDAS Portal",
  },
  icons: {
    icon: "/favicon.svg",
  },
  keywords: [
    "DMDAS",
    "Digital Manual Distribution",
    "Accountability System",
    "Educational Institution",
    "Keycode Management",
    "Course Manuals",
    "Manual Distribution",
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
      <body>
        <AuthProvider>
          {children}
          <ServiceWorkerRegistration />
          <InstallPrompt />
          <DmdasAiAssistant />
          <NextTopLoader color="#EC003F" showSpinner={false} height={3} />
        </AuthProvider>
      </body>
    </html>
  );
}