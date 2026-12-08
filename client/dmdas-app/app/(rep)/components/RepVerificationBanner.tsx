"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import axios from "axios";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Clock3,
  ExternalLink,
  IdCard,
  Loader2,
  MailCheck,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { apiUrl } from "@/app/lib/apiUrl";
import { useAuth } from "@/app/context/AuthContext";
import type { AuthUser, VerificationMethod } from "@/app/(rep)/types/portal";

type ModalStep = 1 | 2 | "pending_review";
type MethodTab = Exclude<VerificationMethod, null>;

interface ApiUserResponse {
  success?: boolean;
  message?: string;
  user?: AuthUser;
  idCardUrl?: string;
  faceCaptureUrl?: string;
  verificationStatus?: AuthUser["verificationStatus"];
}

const FACE_CAPTURE_SIZE = 480;
const FACE_CAPTURE_QUALITY = 0.7;
const ID_CARD_MAX_WIDTH = 1000;
const ID_CARD_QUALITY = 0.75;

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string } | undefined;
    return data?.message || err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
}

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
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const baseName = file.name.replace(/\.[^.]+$/, "") || "student-id-card";
    return await canvasToJpegFile(canvas, `${baseName}.jpg`, ID_CARD_QUALITY);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function RepVerificationBanner() {
  const { user, setAuthSession, updateUser } = useAuth();
  const consentCheckboxId = useId();

  const [freshUser, setFreshUser] = useState<AuthUser | null>(null);
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [step, setStep] = useState<ModalStep>(1);
  const [activeTab, setActiveTab] = useState<MethodTab>("matric");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifiedSuccessNote, setVerifiedSuccessNote] = useState<string | null>(null);

  // Step 1 inputs
  const [matricNumber, setMatricNumber] = useState("");
  const [schoolEmail, setSchoolEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [idCardFile, setIdCardFile] = useState<File | null>(null);
  const [idCardPreview, setIdCardPreview] = useState<string | null>(null);
  const [compressingIdCard, setCompressingIdCard] = useState(false);
  const [submittingStep1, setSubmittingStep1] = useState(false);

  // Step 2 live webcam capture state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [ndpaConsentAccepted, setNdpaConsentAccepted] = useState(false);
  const [cameraConsentGranted, setCameraConsentGranted] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [submittingFace, setSubmittingFace] = useState(false);

  const activeUser = freshUser || user;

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

  const syncUser = useCallback(
    (nextUser: AuthUser) => {
      const token = sessionStorage.getItem("token") || undefined;
      setFreshUser(nextUser);
      setAuthSession(nextUser, token);
      updateUser(nextUser);
    },
    [setAuthSession, updateUser]
  );

  const fetchProfileStatus = useCallback(
    async (manual = false) => {
      const token =
        typeof window !== "undefined" ? sessionStorage.getItem("token") : null;
      if (!token) {
        setCheckingProfile(false);
        return;
      }
      if (manual) {
        setErrorMsg(null);
        setStatusNote(null);
      }
      try {
        const res = await axios.get<AuthUser & { user?: Partial<AuthUser> }>(
          apiUrl("/api/student/profile"),
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const merged: AuthUser = {
          ...(res.data as AuthUser),
          ...(res.data.user || {}),
          role: res.data.user?.role || res.data.role || "rep",
        };
        syncUser(merged);

        if (merged.matricNumber && !matricNumber) {
          setMatricNumber(merged.matricNumber);
        }
        if (merged.schoolEmail && !schoolEmail) {
          setSchoolEmail(merged.schoolEmail);
        }
      } catch {
        // Keep cached user if network check fails silently
      } finally {
        setCheckingProfile(false);
      }
    },
    [matricNumber, schoolEmail, syncUser]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void fetchProfileStatus(false);
      }
    });
    return () => {
      active = false;
      stopCamera();
    };
  }, [fetchProfileStatus, stopCamera]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        "Webcam access is unavailable in this browser. Please allow camera permission or try Chrome/Safari."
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
        "Camera permission was denied or unavailable. Grant permission and tap Retry Camera."
      );
      setCameraActive(false);
    }
  }, [stopCamera]);

  useEffect(() => {
    if (
      modalOpen &&
      step === 2 &&
      cameraConsentGranted &&
      !capturedPreviewUrl
    ) {
      void startCamera();
    } else if (!modalOpen || step !== 2) {
      stopCamera();
    }
  }, [modalOpen, step, cameraConsentGranted, capturedPreviewUrl, startCamera, stopCamera]);

  const openWizardModal = () => {
    setErrorMsg(null);
    setStatusNote(null);
    setNdpaConsentAccepted(false);
    setCameraConsentGranted(false);
    if (activeUser?.matricNumber) setMatricNumber(activeUser.matricNumber);
    if (activeUser?.schoolEmail) setSchoolEmail(activeUser.schoolEmail);

    if (
      activeUser?.verificationStatus === "pending_review" &&
      activeUser?.faceCaptureUrl
    ) {
      setStep("pending_review");
    } else if (
      activeUser?.verificationMethod &&
      activeUser?.verificationStatus !== "rejected" &&
      !activeUser?.faceCaptureUrl
    ) {
      setStep(2);
    } else {
      setStep(1);
    }
    setModalOpen(true);
  };

  const closeWizardModal = () => {
    stopCamera();
    setModalOpen(false);
  };

  const enterStep2 = (msg: string) => {
    setStatusNote(msg);
    setErrorMsg(null);
    setNdpaConsentAccepted(false);
    setCameraConsentGranted(false);
    setStep(2);
  };

  const handleVerifyMatric = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusNote(null);
    const token = sessionStorage.getItem("token");
    if (!token) return;

    setSubmittingStep1(true);
    try {
      const res = await axios.post<ApiUserResponse>(
        apiUrl("/api/verify/matric"),
        { matricNumber: matricNumber.trim().toUpperCase() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.user) syncUser(res.data.user);
      enterStep2(
        res.data.message ||
          "Matriculation number validated. Complete live selfie capture to finish verification."
      );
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
    if (!token) return;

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
    if (!token) return;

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
      if (res.data.user) syncUser(res.data.user);
      enterStep2(
        res.data.message ||
          "Institutional email confirmed. Complete live selfie capture next."
      );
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
      const compressed = await compressIdCardImage(file);
      if (compressed.size > 5 * 1024 * 1024) {
        setErrorMsg("ID card image must be 5MB or smaller.");
        return;
      }
      if (idCardPreview) URL.revokeObjectURL(idCardPreview);
      setIdCardFile(compressed);
      setIdCardPreview(URL.createObjectURL(compressed));
    } catch {
      setErrorMsg("Unable to process ID card image.");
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
    if (!token) return;

    const formData = new FormData();
    formData.append("idCard", idCardFile);

    setSubmittingStep1(true);
    try {
      const res = await axios.post<ApiUserResponse>(
        apiUrl("/api/verify/id-card"),
        formData,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.user) syncUser(res.data.user);
      enterStep2(
        res.data.message ||
          "Student ID card uploaded. Review the NDPA notice before live selfie capture."
      );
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
      setCameraError("Camera feed is still warming up. Please wait a second.");
      return;
    }

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const size = Math.min(vw, vh);
    const sx = Math.floor((vw - size) / 2);
    const sy = Math.floor((vh - size) / 2);

    canvas.width = FACE_CAPTURE_SIZE;
    canvas.height = FACE_CAPTURE_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(
      video,
      sx,
      sy,
      size,
      size,
      0,
      0,
      FACE_CAPTURE_SIZE,
      FACE_CAPTURE_SIZE
    );
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError("Failed to capture image. Please retry.");
          return;
        }
        const file = new File([blob], "rep-face-capture.jpg", {
          type: "image/jpeg",
        });
        if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
        setCapturedFile(file);
        setCapturedPreviewUrl(URL.createObjectURL(blob));
        stopCamera();
      },
      "image/jpeg",
      FACE_CAPTURE_QUALITY
    );
  };

  const handleFaceSubmit = async () => {
    setErrorMsg(null);
    setStatusNote(null);
    if (!capturedFile) {
      setErrorMsg("Please capture your live photo first.");
      return;
    }
    const token = sessionStorage.getItem("token");
    if (!token) return;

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
      if (res.data.user) syncUser(res.data.user);

      const nextStatus =
        res.data.verificationStatus || res.data.user?.verificationStatus;
      if (nextStatus === "verified") {
        setVerifiedSuccessNote(
          "Your Course Rep identity is now verified! All rep tools remain active."
        );
        closeWizardModal();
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

  const isRep = ["rep", "super_rep", "superRep"].includes(
    activeUser?.role || "",
  );
  const isVerified = Boolean(
    activeUser?.isVerified ||
      (activeUser?.verificationStatus === "verified" &&
        Boolean(activeUser?.faceCaptureUrl))
  );
  const isPendingReview =
    activeUser?.verificationStatus === "pending_review" &&
    Boolean(activeUser?.faceCaptureUrl);

  if (checkingProfile || !isRep) {
    return null;
  }

  if (isVerified) {
    if (!verifiedSuccessNote) return null;
    return (
      <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
          <span className="font-medium">{verifiedSuccessNote}</span>
        </div>
        <button
          type="button"
          onClick={() => setVerifiedSuccessNote(null)}
          className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <>
      <section
        aria-label="Course Rep identity verification"
        className={`mb-6 rounded-2xl border p-4 sm:p-5 shadow-sm ${
          isPendingReview
            ? "border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100"
            : "border-[#E1193E]/25 bg-gradient-to-r from-[#FFF0F3] via-white to-[#FFF8F9] text-[#381E25] dark:border-rose-900/50 dark:from-neutral-950 dark:via-neutral-950 dark:to-[#1a0a10] dark:text-white"
        }`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isPendingReview
                  ? "bg-amber-100 text-amber-700"
                  : "bg-[#E1193E] text-white"
              }`}
            >
              {isPendingReview ? (
                <Clock3 className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold">
                  {isPendingReview
                    ? "Course Rep Identity Review In Progress"
                    : "Complete Your Course Rep Identity Verification"}
                </h2>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isPendingReview
                      ? "bg-amber-200/70 text-amber-900"
                      : activeUser?.verificationStatus === "rejected"
                        ? "bg-red-100 text-red-700"
                        : "bg-[#E1193E]/10 text-[#E1193E]"
                  }`}
                >
                  {isPendingReview
                    ? "Pending Admin Review"
                    : activeUser?.verificationStatus === "rejected"
                      ? "Re-verification Needed"
                      : "Unverified Account"}
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                {isPendingReview
                  ? "We received your Student ID and live selfie capture. Refresh your status or check the full verification portal."
                  : "Verify your matriculation number, institutional email OTP, or student ID card plus a live facial selfie to establish verified Course Rep accountability."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isPendingReview ? (
              <button
                type="button"
                onClick={() => void fetchProfileStatus(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-amber-800"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Refresh Status
              </button>
            ) : (
              <button
                type="button"
                onClick={openWizardModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#B81131]"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Verify Identity Now
              </button>
            )}
            <Link
              href="/verify-account"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Full Page
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Course Rep Identity Verification Wizard"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto"
        >
          <div className="relative my-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF0F3] text-[#E1193E]">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#381E25]">
                    Course Rep Identity Verification
                  </h3>
                  <p className="text-xs text-slate-500">
                    2-step academic identity & NDPA live selfie check
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeWizardModal}
                aria-label="Close verification wizard"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {step !== "pending_review" && (
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold">
                <div
                  className={`flex flex-1 items-center gap-2 rounded-xl border px-3 py-2 ${
                    step === 1
                      ? "border-[#E1193E] bg-[#FFF0F3] text-[#E1193E]"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {step === 2 ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#E1193E] text-[10px] text-white">
                      1
                    </span>
                  )}
                  Step 1: Academic Identity
                </div>
                <div
                  className={`flex flex-1 items-center gap-2 rounded-xl border px-3 py-2 ${
                    step === 2
                      ? "border-[#E1193E] bg-[#FFF0F3] text-[#E1193E]"
                      : "border-slate-200 bg-slate-50 text-slate-500"
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${
                      step === 2
                        ? "bg-[#E1193E] text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    2
                  </span>
                  Step 2: Live Face Capture
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusNote && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{statusNote}</span>
              </div>
            )}

            {step === 1 && (
              <div>
                <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("matric");
                      setErrorMsg(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                      activeTab === "matric"
                        ? "bg-white text-[#E1193E] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Matric No
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("school_email");
                      setErrorMsg(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                      activeTab === "school_email"
                        ? "bg-white text-[#E1193E] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <MailCheck className="h-3.5 w-3.5" />
                    School Email
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("id_card");
                      setErrorMsg(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                      activeTab === "id_card"
                        ? "bg-white text-[#E1193E] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <IdCard className="h-3.5 w-3.5" />
                    ID Card
                  </button>
                </div>

                {activeTab === "matric" && (
                  <form onSubmit={handleVerifyMatric} className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Matriculation Number
                      </label>
                      <input
                        type="text"
                        required
                        value={matricNumber}
                        onChange={(e) => setMatricNumber(e.target.value)}
                        placeholder="e.g. CSC/2022/041"
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#E1193E]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submittingStep1}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#B81131] disabled:opacity-60"
                    >
                      {submittingStep1 && <Loader2 className="h-4 w-4 animate-spin" />}
                      Verify Matric & Continue
                    </button>
                  </form>
                )}

                {activeTab === "school_email" && (
                  <div className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Institutional Email Address
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          required
                          value={schoolEmail}
                          onChange={(e) => setSchoolEmail(e.target.value)}
                          placeholder="name@university.edu.ng"
                          className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#E1193E]"
                        />
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={submittingStep1 || !schoolEmail.trim()}
                          className="rounded-xl bg-[#381E25] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#4e2a34] disabled:opacity-60"
                        >
                          {otpSent ? "Resend OTP" : "Send OTP"}
                        </button>
                      </div>
                    </div>

                    {otpSent && (
                      <form onSubmit={handleConfirmOtp} className="space-y-3">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            6-Digit OTP Code
                          </label>
                          <input
                            type="text"
                            required
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            placeholder="Enter OTP from email"
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#E1193E]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={submittingStep1}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#B81131] disabled:opacity-60"
                        >
                          {submittingStep1 && <Loader2 className="h-4 w-4 animate-spin" />}
                          Confirm OTP & Continue
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {activeTab === "id_card" && (
                  <form onSubmit={handleIdCardSubmit} className="space-y-4">
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-5 text-center transition hover:border-[#E1193E]/50">
                      <UploadCloud className="mb-2 h-7 w-7 text-[#E1193E]" />
                      <span className="text-xs font-semibold text-slate-700">
                        {compressingIdCard
                          ? "Compressing ID Card..."
                          : idCardFile
                            ? idCardFile.name
                            : "Tap to select clear photo of Student ID Card"}
                      </span>
                      <span className="mt-1 text-[11px] text-slate-500">
                        JPEG, PNG, or WebP (auto-compressed)
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        onChange={handleIdCardFileChange}
                        className="sr-only"
                      />
                    </label>
                    {idCardPreview && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={idCardPreview}
                        alt="ID card preview"
                        className="mx-auto max-h-40 rounded-xl border border-slate-200 object-contain"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={submittingStep1 || compressingIdCard || !idCardFile}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E1193E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#B81131] disabled:opacity-60"
                    >
                      {submittingStep1 && <Loader2 className="h-4 w-4 animate-spin" />}
                      Upload ID Card & Continue
                    </button>
                  </form>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                {!cameraConsentGranted ? (
                  <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs leading-relaxed text-slate-700">
                      Under the Nigeria Data Protection Act (NDPA), DMDAS requests
                      your explicit consent to capture a live facial photo strictly
                      to prevent impersonation and verify Course Rep accountability.
                    </p>
                    <label
                      htmlFor={consentCheckboxId}
                      className="flex items-start gap-2.5 cursor-pointer text-xs font-medium text-slate-800"
                    >
                      <input
                        id={consentCheckboxId}
                        type="checkbox"
                        checked={ndpaConsentAccepted}
                        onChange={(e) => setNdpaConsentAccepted(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#E1193E] focus:ring-[#E1193E]"
                      />
                      <span>
                        I consent to DMDAS capturing and processing my live selfie
                        strictly for Course Rep identity verification.
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        disabled={!ndpaConsentAccepted}
                        onClick={() => setCameraConsentGranted(true)}
                        className="flex-1 rounded-xl bg-[#E1193E] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#B81131] disabled:opacity-50"
                      >
                        Enable Camera & Continue
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="relative mx-auto aspect-square max-w-[280px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                      {capturedPreviewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={capturedPreviewUrl}
                          alt="Captured live selfie"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <video
                          ref={videoRef}
                          autoPlay
                          playsInline
                          muted
                          className="h-full w-full object-cover"
                        />
                      )}
                      <canvas ref={canvasRef} className="hidden" />
                    </div>

                    {cameraError && (
                      <p className="text-center text-xs font-medium text-red-600">
                        {cameraError}
                      </p>
                    )}

                    <div className="flex flex-wrap justify-center gap-2">
                      {!capturedPreviewUrl ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void startCamera()}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Retry Camera
                          </button>
                          <button
                            type="button"
                            disabled={!cameraActive}
                            onClick={handleCapturePhoto}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-4 py-2 text-xs font-bold text-white hover:bg-[#B81131] disabled:opacity-50"
                          >
                            <Camera className="h-4 w-4" />
                            Capture Photo
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
                              setCapturedFile(null);
                              setCapturedPreviewUrl(null);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Retake
                          </button>
                          <button
                            type="button"
                            disabled={submittingFace}
                            onClick={handleFaceSubmit}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E1193E] px-5 py-2 text-xs font-bold text-white hover:bg-[#B81131] disabled:opacity-60"
                          >
                            {submittingFace && (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            )}
                            Submit Verification
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {step === "pending_review" && (
              <div className="space-y-4 text-center py-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                  <Clock3 className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    ID & Face Capture Under Review
                  </h4>
                  <p className="mt-1 text-xs text-slate-600">
                    Your verification submission is queued for quick manual review.
                    You can refresh your status at any time.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void fetchProfileStatus(true);
                    closeWizardModal();
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#381E25] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4c2832]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh & Return to Dashboard
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

