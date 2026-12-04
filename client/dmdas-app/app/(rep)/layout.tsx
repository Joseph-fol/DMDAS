import type { Metadata } from "next";
import "./globals.css";
import PortalLayout from "../components/portal/PortalLayout";

export const metadata: Metadata = {
  title: "DMDAS | Course Rep Portal",
  description: "Digital Manual Distribution and Accountability System - Course Representative Portal",
};

export default function RepRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="font-sans antialiased min-h-screen bg-[#F8FAFC] text-[#1E293B] dark:bg-black dark:text-white">
      <PortalLayout>{children}</PortalLayout>
    </div>
  );
}
