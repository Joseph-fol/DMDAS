"use client";

import KeycodeVerificationPage from "../../../(rep)/keycode-verification/page";
import { ToastProvider } from "../../../(rep)/context/ToastContext";

export default function SuperRepHandoverScannerPage() {
  return (
    <ToastProvider>
      <KeycodeVerificationPage />
    </ToastProvider>
  );
}
