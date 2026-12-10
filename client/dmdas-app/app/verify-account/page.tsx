"use client";

import axios from "axios";
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock3,
  CreditCard,
  IdCard,
  Loader2,
  Lock,
  LogOut,
  MailCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
  AlertCircle,
} from "lucide-react";
import { apiUrl } from "@/app/lib/apiUrl";
import { resolvePostAuthRedirect, useAuth } from "@/app/context/AuthContext";
import type { AuthUser, VerificationMethod } from "@/app/(rep)/types/portal";
import ThemeToggle from "@/components/portal/ThemeToggle";

type Step = 1 | 2 | "pending_review";
type MethodTab = Exclude<VerificationMethod, null>;

interface ApiUserResponse {
  success?: boolean;
  message?: string;
  user?: AuthUser;
  idCardUrl?: string;
  faceCaptureUrl?: string;
  verificationStatus?: AuthUser["verificationStatus"];
}

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string } | undefined;
    return data?.message || err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

const FACE_CAPTURE_SIZE = 480;
const FACE_CAPTURE_QUALITY = 0.7;
const ID_CARD_MAX_WIDTH = 1000;
const ID_CARD_QUALITY = 0.75;

function canvasToJpegFile(
  canvas: HTMLCanvasElement,
  fileName: string,
  quality: number
): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode compressed JPEG image."));
          return;
        }
        resolve(new File([blob], fileName, { type: "image/jpeg" }));
      },
      "image/jpeg",
      quality
    );
  });
}

async function compressIdCardImage(file: File): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Unable to load selected image."));
      image.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || ID_CARD_MAX_WIDTH;
    const naturalHeight = img.naturalHeight || ID_CARD_MAX_WIDTH;
    const targetWidth = Math.min(naturalWidth, ID_CARD_MAX_WIDTH);
    const targetHeight = Math.max(
      1,
      Math.round((naturalHeight * targetWidth) / naturalWidth)
    );

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const baseName = file.name.replace(/\.[^.]+$/, "") || "student-id-card";
    return await canvasToJpegFile(canvas, `${baseName}.jpg`, ID_CARD_QUALITY);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function VerifyAccountPage() {
  const router = useRouter();
  const { user: authUser, setAuthSession, updateUser, clearAuthSession } = useAuth();

  const tabIds = {
    matric: useId(),
    school_email: useId(),
    id_card: useId(),
  };
  const consentTitleId = useId();
  const consentCheckboxId = useId();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [step, setStep] = useState<Step>(1);
  const [activeTab, setActiveTab] = useState<MethodTab>("matric");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rejectedNotice, setRejectedNotice] = useState(false);

  // Step 1 inputs
  const [matricNumber, setMatricNumber] = useState("");
  const [schoolEmail, setSchoolEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [idCardFile, setIdCardFile] = useState<File | null>(null);
  const [idCardPreview, setIdCardPreview] = useState<string | null>(null);
  const [compressingIdCard, setCompressingIdCard] = useState(false);
  const [submittingStep1, setSubmittingStep1] = useState(false);

  // Step 2 live webcam state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [submittingFace, setSubmittingFace] = useState(false);
  const [checkingReview, setCheckingReview] = useState(false);

  // NDPA biometric & facial consent gate (camera remains off until accepted)
  const [showConsentDrawer, setShowConsentDrawer] = useState(false);
  const [ndpaConsentAccepted, setNdpaConsentAccepted] = useState(false);
  const [cameraConsentGranted, setCameraConsentGranted] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Your browser does not support webcam capture. Please use a modern browser with camera access."
      );
      return;
    }

    stopCamera();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        "Camera access was denied or unavailable. Please grant webcam permission and click Retry Camera."
      );
      setCameraActive(false);
    }
  }, [stopCamera]);

  const enterStep2WithConsent = useCallback(() => {
    setNdpaConsentAccepted(false);
    setCameraConsentGranted(false);
    setShowConsentDrawer(true);
    setStep(2);
  }, []);

  const handleCancelConsent = useCallback(() => {
    stopCamera();
    setShowConsentDrawer(false);
    setNdpaConsentAccepted(false);
    setCameraConsentGranted(false);
    setStep(1);
  }, [stopCamera]);

  const handleAcceptConsentAndStartCamera = () => {
    if (!ndpaConsentAccepted) return;
    setCameraConsentGranted(true);
    setShowConsentDrawer(false);
  };

  const syncUserSession = useCallback(
    (freshUser: AuthUser) => {
      const token = sessionStorage.getItem("token") || undefined;
      setAuthSession(freshUser, token);
      updateUser(freshUser);
    },
    [setAuthSession, updateUser]
  );

  const evaluateProfileState = useCallback(
    async (isManualRefresh = false) => {
      const token = sessionStorage.getItem("token");
      if (!token) {
        router.replace("/signin");
        return;
      }

      if (isManualRefresh) {
        setCheckingReview(true);
        setErrorMsg(null);
      }

      try {
        const res = await axios.get<AuthUser & { user?: Partial<AuthUser> }>(
          apiUrl("/api/student/profile"),
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        const freshUser: AuthUser = {
          ...(res.data as AuthUser),
          ...(res.data.user || {}),
          role: res.data.user?.role || res.data.role || "student",
        };
        syncUserSession(freshUser);

        if (
          freshUser.role !== "student" &&
          freshUser.role !== "rep" &&
          freshUser.role !== "super_rep"
        ) {
          router.replace(resolvePostAuthRedirect(freshUser));
          return;
        }

        if (freshUser.verificationStatus === "verified" && freshUser.faceCaptureUrl) {
          router.replace(resolvePostAuthRedirect(freshUser));
          return;
        }

        if (freshUser.matricNumber) {
          setMatricNumber(freshUser.matricNumber);
        }
        if (freshUser.schoolEmail) {
          setSchoolEmail(freshUser.schoolEmail);
        }

        if (freshUser.verificationStatus === "rejected") {
          setRejectedNotice(true);
          setStep(1);
          return;
        }

        if (
          freshUser.verificationStatus === "pending_review" &&
          freshUser.faceCaptureUrl
        ) {
          setStep("pending_review");
          return;
        }

        if (freshUser.verificationMethod && !freshUser.faceCaptureUrl) {
          setActiveTab(freshUser.verificationMethod);
          enterStep2WithConsent();
          return;
        }

        setStep(1);
      } catch (err) {
        if (axios.isAxiosError(err) && err.response?.status === 401) {
          clearAuthSession();
          router.replace("/signin");
          return;
        }

        // Fallback to stored profile if network hiccups
        const raw = sessionStorage.getItem("Student");
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as AuthUser;
            if (parsed.role && parsed.role !== "student" && parsed.role !== "rep") {
              router.replace(resolvePostAuthRedirect(parsed));
              return;
            }
            if (parsed.verificationStatus === "verified" && parsed.faceCaptureUrl) {
              router.replace(resolvePostAuthRedirect(parsed));
              return;
            }
            if (
              parsed.verificationStatus === "pending_review" &&
              parsed.faceCaptureUrl
            ) {
              setStep("pending_review");
              return;
            }
            if (parsed.matricNumber) setMatricNumber(parsed.matricNumber);
          } catch {
            // Keep default Step 1
          }
        }
      } finally {
        setCheckingAuth(false);
        if (isManualRefresh) setCheckingReview(false);
      }
    },
    [clearAuthSession, enterStep2WithConsent, router, syncUserSession]
  );

  useEffect(() => {
    void evaluateProfileState(false);
  }, [evaluateProfileState]);

  useEffect(() => {
    if (step === 2 && cameraConsentGranted && !capturedPreviewUrl) {
      void startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [step, cameraConsentGranted, capturedPreviewUrl, startCamera, stopCamera]);

  useEffect(() => {
    if (!showConsentDrawer) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleCancelConsent();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showConsentDrawer, handleCancelConsent]);

  useEffect(() => {
    return () => {
      if (idCardPreview) URL.revokeObjectURL(idCardPreview);
      if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    };
  }, [idCardPreview, capturedPreviewUrl]);

  const handleMatricSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusNote(null);

    const token = sessionStorage.getItem("token");
    if (!token) {
      router.replace("/signin");
      return;
    }

    setSubmittingStep1(true);
    try {
      const res = await axios.post<ApiUserResponse>(
        apiUrl("/api/verify/matric"),
        { matricNumber: matricNumber.trim().toUpperCase() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.user) syncUserSession(res.data.user);
      setRejectedNotice(false);
      setStatusNote(
        res.data.message ||
        "Matriculation number validated. Please review the NDPA privacy notice to continue."
      );
      enterStep2WithConsent();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, "Unable to verify matric number."));
    } finally {
      setSubmittingStep1(false);
    }
  };

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setStatusNote(null);

    const token = sessionStorage.getItem("token");
    if (!token) {
      router.replace("/signin");
      return;
    }

    setSubmittingStep1(true);
    try {
      const res = await axios.post<ApiUserResponse>(
        apiUrl("/api/verify/school-email/send-otp"),
        { schoolEmail: schoolEmail.trim().toLowerCase() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setOtpSent(true);
      setStatusNote(
        res.data.message || "Verification OTP sent to your institutional email."
      );
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, "Unable to send OTP to email."));
    } finally {
      setSubmittingStep1(false);
    }
  };

  const handleConfirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusNote(null);

    const token = sessionStorage.getItem("token");
    if (!token) {
      router.replace("/signin");
      return;
    }

    setSubmittingStep1(true);
    try {
      const res = await axios.post<ApiUserResponse>(
        apiUrl("/api/verify/school-email/confirm-otp"),
        {
          schoolEmail: schoolEmail.trim().toLowerCase(),
          otp: otpCode.trim(),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.user) syncUserSession(res.data.user);
      setRejectedNotice(false);
      setStatusNote(
        res.data.message ||
        "Institutional email confirmed. Please review the NDPA privacy notice to continue."
      );
      enterStep2WithConsent();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, "OTP confirmation failed."));
    } finally {
      setSubmittingStep1(false);
    }
  };

  const handleIdCardFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0] || null;
    if (!file) return;

    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
      setErrorMsg("Please select a JPEG, PNG, or WebP image file.");
      return;
    }

    setCompressingIdCard(true);
    try {
      const compressedFile = await compressIdCardImage(file);
      if (compressedFile.size > 5 * 1024 * 1024) {
        setErrorMsg("ID card image must be 5MB or smaller even after compression.");
        return;
      }

      if (process.env.NODE_ENV !== "production") {
        console.info(
          `[DMDAS] ID Card compressed: ${(file.size / 1024).toFixed(1)} KB -> ${(
            compressedFile.size / 1024
          ).toFixed(1)} KB`
        );
      }

      if (idCardPreview) URL.revokeObjectURL(idCardPreview);
      setIdCardFile(compressedFile);
      setIdCardPreview(URL.createObjectURL(compressedFile));
    } catch {
      setErrorMsg("Unable to process selected ID card image. Please choose another photo.");
    } finally {
      setCompressingIdCard(false);
    }
  };

  const handleIdCardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusNote(null);

    if (!idCardFile) {
      setErrorMsg("Please select a photo of your Student ID Card first.");
      return;
    }

    const token = sessionStorage.getItem("token");
    if (!token) {
      router.replace("/signin");
      return;
    }

    const formData = new FormData();
    formData.append("idCard", idCardFile);

    setSubmittingStep1(true);
    try {
      const res = await axios.post<ApiUserResponse>(
        apiUrl("/api/verify/id-card"),
        formData,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.user) syncUserSession(res.data.user);
      setRejectedNotice(false);
      setStatusNote(
        res.data.message ||
        "ID card uploaded. Please review the NDPA privacy notice before live face capture."
      );
      enterStep2WithConsent();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, "Unable to upload ID card."));
    } finally {
      setSubmittingStep1(false);
    }
  };

  const handleCapturePhoto = () => {
    setCameraError(null);
    setErrorMsg(null);

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      setCameraError("Camera feed is still warming up. Please wait a second and try again.");
      return;
    }

    const videoWidth = video.videoWidth || 640;
    const videoHeight = video.videoHeight || 480;
    const sSize = Math.min(videoWidth, videoHeight);
    const sx = Math.floor((videoWidth - sSize) / 2);
    const sy = Math.floor((videoHeight - sSize) / 2);

    canvas.width = FACE_CAPTURE_SIZE;
    canvas.height = FACE_CAPTURE_SIZE;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setCameraError("Unable to read image from camera frame.");
      return;
    }

    ctx.drawImage(
      video,
      sx,
      sy,
      sSize,
      sSize,
      0,
      0,
      FACE_CAPTURE_SIZE,
      FACE_CAPTURE_SIZE
    );
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError("Failed to capture photo. Please try again.");
          return;
        }
        const faceFile = new File([blob], "face-capture.jpg", {
          type: "image/jpeg",
        });

        if (process.env.NODE_ENV !== "production") {
          console.info(
            `[DMDAS] Face capture compressed: ${(faceFile.size / 1024).toFixed(1)} KB (${FACE_CAPTURE_SIZE}x${FACE_CAPTURE_SIZE})`
          );
        }

        if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
        setCapturedFile(faceFile);
        setCapturedPreviewUrl(URL.createObjectURL(blob));
        stopCamera();
      },
      "image/jpeg",
      FACE_CAPTURE_QUALITY
    );
  };

  const handleRetake = () => {
    if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    setCapturedFile(null);
    setCapturedPreviewUrl(null);
    setErrorMsg(null);
  };

  const handleFaceSubmit = async () => {
    setErrorMsg(null);
    setStatusNote(null);

    if (!capturedFile) {
      setErrorMsg("Please capture your live photo first.");
      return;
    }

    const token = sessionStorage.getItem("token");
    if (!token) {
      router.replace("/signin");
      return;
    }

    const formData = new FormData();
    formData.append("faceCapture", capturedFile, capturedFile.name);
    formData.append("ndpaConsentAccepted", String(ndpaConsentAccepted));

    setSubmittingFace(true);
    try {
      const res = await axios.post<ApiUserResponse>(
        apiUrl("/api/verify/face-capture"),
        formData,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.user) {
        syncUserSession(res.data.user);
      }

      const nextStatus =
        res.data.verificationStatus || res.data.user?.verificationStatus;
      if (nextStatus === "verified") {
        router.replace(resolvePostAuthRedirect(res.data.user || authUser));
        return;
      }

      if (nextStatus === "pending_review") {
        setStep("pending_review");
        return;
      }

      setStatusNote(res.data.message || "Face capture submitted.");
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, "Failed to submit live face capture."));
    } finally {
      setSubmittingFace(false);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    const order: MethodTab[] = ["matric", "school_email", "id_card"];
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(order[(index + 1) % order.length]);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(order[(index - 1 + order.length) % order.length]);
    }
  };

  if (checkingAuth) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#fdf8f9] px-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="h-8 w-8 animate-spin text-[#E1193E]" />
          <p className="text-sm font-medium">Checking your verification status...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-[#fdf8f9] px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E1193E] text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-lg font-black tracking-tight text-[#381E25]">
                DMDAS
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Identity Verification Gate
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => {
                stopCamera();
                clearAuthSession();
                router.replace("/signin");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-zinc-200 dark:hover:bg-neutral-900"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </header>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-8">
          {/* Step Progress Bar */}
          {step !== "pending_review" && (
            <div className="mb-6 flex items-center gap-3">
              <div
                className={`flex flex-1 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${step === 1
                  ? "border-[#E1193E] bg-[#FFF0F3] text-[#E1193E]"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
              >
                {step === 2 ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E1193E] text-[11px] text-white">
                    1
                  </span>
                )}
                <span>Identity Method</span>
              </div>
              <div className="h-px w-6 bg-slate-200" aria-hidden="true" />
              <div
                className={`flex flex-1 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${step === 2
                  ? "border-[#E1193E] bg-[#FFF0F3] text-[#E1193E]"
                  : "border-slate-200 bg-slate-50 text-slate-500"
                  }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${step === 2
                    ? "bg-[#E1193E] text-white"
                    : "bg-slate-200 text-slate-600"
                    }`}
                >
                  2
                </span>
                <span>Live Face Capture</span>
              </div>
            </div>
          )}

          {rejectedNotice && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Your previous ID card verification was not approved. Please choose a verification method below and submit again.
              </span>
            </div>
          )}

          {statusNote && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{statusNote}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 1 && (
            <div>
              <h1 className="text-xl font-black text-slate-950 sm:text-2xl">
                Verify Your Student Account
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Choose one of the 3 verification options below, then complete a quick live webcam photo check.
              </p>

              {/* Accessible Tabs */}
              <div
                role="tablist"
                aria-label="Student verification methods"
                className="mt-6 flex overflow-x-auto border-b border-slate-200"
              >
                {[
                  { id: "matric" as const, label: "Matric Number", icon: CreditCard },
                  { id: "school_email" as const, label: "School Email OTP", icon: MailCheck },
                  { id: "id_card" as const, label: "ID Card Upload", icon: IdCard },
                ].map((tab, idx) => {
                  const Icon = tab.icon;
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={tabIds[tab.id]}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      onClick={() => {
                        setActiveTab(tab.id);
                        setErrorMsg(null);
                      }}
                      className={`relative flex shrink-0 items-center gap-2 px-4 py-3 text-xs font-semibold transition sm:text-sm ${selected
                        ? "text-[#E1193E] after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-[#E1193E]"
                        : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab 1: Matric Number */}
              <div
                role="tabpanel"
                aria-labelledby={tabIds.matric}
                hidden={activeTab !== "matric"}
                className="pt-6"
              >
                <form onSubmit={handleMatricSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="verify-matric"
                      className="mb-1.5 block text-sm font-semibold text-slate-800"
                    >
                      Matriculation Number
                    </label>
                    <input
                      id="verify-matric"
                      type="text"
                      value={matricNumber}
                      onChange={(e) => setMatricNumber(e.target.value.toUpperCase())}
                      placeholder="e.g., 2022001234"
                      required
                      className="h-11 w-full rounded-xl border border-slate-200 px-4 font-mono text-sm text-slate-900 outline-none transition focus:border-[#E1193E] focus:ring-4 focus:ring-rose-100"
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Must start with an eligible 4-digit admission year configured by your department.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingStep1 || !matricNumber.trim()}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#381E25] px-5 text-sm font-bold text-white transition hover:bg-[#E1193E] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submittingStep1 ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Verify Matric & Continue</span>
                  </button>
                </form>
              </div>

              {/* Tab 2: Institutional Email OTP */}
              <div
                role="tabpanel"
                aria-labelledby={tabIds.school_email}
                hidden={activeTab !== "school_email"}
                className="pt-6"
              >
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="verify-school-email"
                      className="mb-1.5 block text-sm font-semibold text-slate-800"
                    >
                      Institutional Email Address
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="verify-school-email"
                        type="email"
                        value={schoolEmail}
                        onChange={(e) => setSchoolEmail(e.target.value)}
                        placeholder="e.g., student@student.lautech.edu.ng"
                        className="h-11 flex-1 rounded-xl border border-slate-200 px-4 text-sm text-slate-900 outline-none transition focus:border-[#E1193E] focus:ring-4 focus:ring-rose-100"
                      />
                      <button
                        type="button"
                        disabled={submittingStep1 || !schoolEmail.trim()}
                        onClick={handleSendOtp}
                        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 text-xs font-bold text-white transition hover:bg-[#B81131] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {submittingStep1 ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : null}
                        <span>{otpSent ? "Resend OTP" : "Send OTP"}</span>
                      </button>
                    </div>
                  </div>

                  {otpSent && (
                    <form onSubmit={handleConfirmOtp} className="space-y-4 border-t border-slate-100 pt-4">
                      <div>
                        <label
                          htmlFor="verify-email-otp"
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                        >
                          6-Digit Email OTP
                        </label>
                        <input
                          id="verify-email-otp"
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) =>
                            setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                          }
                          placeholder="Enter 6-digit code"
                          required
                          className="h-11 w-full rounded-xl border border-slate-200 px-4 font-mono text-base tracking-widest text-slate-900 outline-none transition focus:border-[#E1193E] focus:ring-4 focus:ring-rose-100"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submittingStep1 || otpCode.trim().length !== 6}
                        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#381E25] px-5 text-sm font-bold text-white transition hover:bg-[#E1193E] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {submittingStep1 ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>Confirm OTP & Continue</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {/* Tab 3: Student ID Card Upload */}
              <div
                role="tabpanel"
                aria-labelledby={tabIds.id_card}
                hidden={activeTab !== "id_card"}
                className="pt-6"
              >
                <form onSubmit={handleIdCardSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="verify-id-card"
                      className="mb-1.5 block text-sm font-semibold text-slate-800"
                    >
                      Upload Student ID Card (Image)
                    </label>
                    <label
                      htmlFor="verify-id-card"
                      className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center transition hover:border-[#E1193E] hover:bg-[#FFF0F3]/40"
                    >
                      <UploadCloud
                        className="mb-2 h-8 w-8 text-[#E1193E]"
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-slate-800">
                        {compressingIdCard
                          ? "Compressing ID image..."
                          : idCardFile
                            ? `${idCardFile.name} (${(idCardFile.size / 1024).toFixed(0)} KB)`
                            : "Choose JPEG, PNG, or WebP ID photo"}
                      </span>
                      <span className="mt-1 text-xs text-slate-500">
                        Automatically resized &amp; compressed for fast upload. Reviewed by your Departmental Super Rep.
                      </span>
                      <input
                        id="verify-id-card"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleIdCardFileChange}
                        className="sr-only"
                      />
                    </label>

                    {idCardPreview && (
                      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={idCardPreview}
                          alt="Selected student ID card preview"
                          className="max-h-48 w-full rounded-lg object-contain"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submittingStep1 || compressingIdCard || !idCardFile}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#381E25] px-5 text-sm font-bold text-white transition hover:bg-[#E1193E] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submittingStep1 || compressingIdCard ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <UploadCloud className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{compressingIdCard ? "Optimizing Image..." : "Upload ID Card & Continue"}</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-xl font-black text-slate-950 sm:text-2xl">
                    Live Webcam Face Capture
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Position your face clearly in the camera frame and capture a live photo. Gallery uploads are disabled for identity integrity.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleRetake();
                    handleCancelConsent();
                  }}
                  className="text-xs font-semibold text-slate-500 underline hover:text-[#E1193E]"
                >
                  Change Method
                </button>
              </div>

              {cameraError && (
                <div
                  role="alert"
                  className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800"
                >
                  <span>{cameraError}</span>
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="shrink-0 rounded-lg bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
                  >
                    Retry Camera
                  </button>
                </div>
              )}

              <div className="mx-auto mt-5 w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                {!cameraConsentGranted ? (
                  <div className="flex aspect-square w-full flex-col items-center justify-center gap-3 px-6 text-center text-white">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-[#F43F5E]">
                      <Lock className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-bold">
                        Camera Locked Until Privacy Notice Is Accepted
                      </p>
                      <p className="mt-1 max-w-sm text-xs text-slate-300">
                        Review and accept the NDPA facial verification privacy notice before enabling your webcam.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowConsentDrawer(true)}
                      className="mt-1 rounded-xl bg-[#E1193E] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#B81131]"
                    >
                      Review Privacy Notice
                    </button>
                  </div>
                ) : !capturedPreviewUrl ? (
                  <div className="relative aspect-square w-full">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="h-full w-full object-cover"
                    />
                    {!cameraActive && !cameraError && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
                        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                        <span className="text-xs">Starting camera...</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="relative aspect-square w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={capturedPreviewUrl}
                      alt="Captured live face verification snapshot"
                      className="h-full w-full object-cover"
                    />
                    {capturedFile && (
                      <span className="absolute right-3 bottom-3 rounded-full bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                        {FACE_CAPTURE_SIZE}x{FACE_CAPTURE_SIZE} &bull; {(capturedFile.size / 1024).toFixed(0)} KB
                      </span>
                    )}
                  </div>
                )}
              </div>

              <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                {!capturedPreviewUrl ? (
                  <button
                    type="button"
                    disabled={!cameraActive || submittingFace}
                    onClick={handleCapturePhoto}
                    className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-5 text-sm font-bold text-white transition hover:bg-[#B81131] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Capture Photo</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={submittingFace}
                      onClick={handleRetake}
                      className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>Retake</span>
                    </button>

                    <button
                      type="button"
                      disabled={submittingFace}
                      onClick={handleFaceSubmit}
                      className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#381E25] px-5 text-sm font-bold text-white transition hover:bg-[#E1193E] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submittingFace ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Submit Verification</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {step === "pending_review" && (
            <div className="py-6 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                <Clock3 className="h-8 w-8" aria-hidden="true" />
              </div>
              <h1 className="text-xl font-black text-slate-950 sm:text-2xl">
                ID Card &amp; Face Capture Submitted for Super Rep Review
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                Your Student ID Card and live webcam photo have been securely uploaded. Once your Departmental Super Rep approves your review, you will gain full Student Portal access.
              </p>

              <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  disabled={checkingReview}
                  onClick={() => void evaluateProfileState(true)}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#381E25] px-5 text-xs font-bold text-white transition hover:bg-[#E1193E] disabled:opacity-60"
                >
                  {checkingReview ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Check Approval Status</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom-Sliding NDPA Facial Verification Consent Drawer */}
      <div
        className={`fixed inset-0 z-[60] transition-opacity duration-300 motion-reduce:transition-none ${showConsentDrawer
          ? "pointer-events-auto bg-slate-950/55 opacity-100 backdrop-blur-xs"
          : "pointer-events-none bg-slate-950/0 opacity-0"
          }`}
        aria-hidden={!showConsentDrawer}
      >
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby={consentTitleId}
          className={`fixed inset-x-0 bottom-0 z-[61] max-h-[88dvh] overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white px-5 pt-4 pb-6 shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none sm:px-8 sm:pb-8 ${showConsentDrawer ? "translate-y-0" : "translate-y-full"
            }`}
        >
          <div className="mx-auto max-w-2xl">
            <div
              className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200"
              aria-hidden="true"
            />

            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id={consentTitleId}
                  className="text-base font-black text-slate-950 sm:text-lg"
                >
                  Facial Verification &amp; Data Privacy Notice (NDPA Compliant)
                </h2>
                <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                  Before enabling your camera, please review why DMDAS collects your live facial verification photograph.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-700 sm:text-sm">
              <div>
                <h3 className="font-bold text-slate-900">Why we capture your live photo</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-5">
                  <li>
                    To prevent manual theft and proxy impersonation during physical manual handover.
                  </li>
                  <li>
                    To verify student and Course Rep identity within their department.
                  </li>
                </ol>
              </div>

              <div className="border-t border-slate-200 pt-3">
                <h3 className="font-bold text-slate-900">Data Rights &amp; Retention</h3>
                <p className="mt-1">
                  Your verification image is stored securely with restricted departmental access, is never sold or shared with third parties, and can be permanently deleted upon request or after graduation.
                </p>
              </div>
            </div>

            <label
              htmlFor={consentCheckboxId}
              className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs font-medium leading-relaxed text-slate-800 transition hover:border-[#E1193E]/50 sm:text-sm"
            >
              <input
                id={consentCheckboxId}
                type="checkbox"
                checked={ndpaConsentAccepted}
                onChange={(event) => setNdpaConsentAccepted(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#E1193E]"
              />
              <span>
                I understand and explicitly consent to DMDAS capturing and storing my live facial photograph strictly for campus identity and manual collection verification.
              </span>
            </label>

            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={handleCancelConsent}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
              >
                Cancel / Go Back
              </button>

              <button
                type="button"
                disabled={!ndpaConsentAccepted}
                onClick={handleAcceptConsentAndStartCamera}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-6 text-xs font-bold text-white shadow-sm transition hover:bg-[#B81131] disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Allow Camera &amp; Continue</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
