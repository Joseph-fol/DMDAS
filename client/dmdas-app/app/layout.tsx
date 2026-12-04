import type { Metadata, Viewport } from "next";
import "./globals.css";
import { satoshi } from "./fonts";
import NextTopLoader from 'nextjs-toploader';
import InstallPrompt from "./components/portal/InstallPrompt";
import ServiceWorkerRegistration from "./components/portal/ServiceWorkerRegistration";
import CookieConsentBanner from "@/components/portal/CookieConsentBanner";
import DmdasAiAssistant from "@/components/DmdasAiAssistant";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { AuthProvider } from "./context/AuthContext";

export const viewport: Viewport = {
  themeColor: "#E1193E",
};

export const metadata: Metadata = {
  title: "DMDAS | Student Portal",
  description: "Digital Manuals Distribution and Accountability System",
  manifest: "/manifest.json",
  applicationName: "DMDAS",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "DMDAS",
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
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

const BEFORE_INSTALL_PROMPT_CAPTURE_SCRIPT = `
(function () {
  if (typeof window === 'undefined') return;
  window.__deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    window.__deferredInstallPrompt = event;
    window.dispatchEvent(new CustomEvent('dmdas:beforeinstallprompt'));
  });
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={satoshi.className} suppressHydrationWarning>
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <script
          dangerouslySetInnerHTML={{ __html: BEFORE_INSTALL_PROMPT_CAPTURE_SCRIPT }}
        />
      </head>
      <body className="bg-white text-slate-900 dark:bg-black dark:text-white antialiased transition-colors duration-200">
        <ThemeProvider>
          <AuthProvider>
            {children}
            <ServiceWorkerRegistration />
            <InstallPrompt />
            <CookieConsentBanner />
            <DmdasAiAssistant />
            <NextTopLoader color="#EC003F" showSpinner={false} height={3} />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
