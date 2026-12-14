"use client";

import axios from "axios";
import { useRef, useState, useEffect } from "react";
import { ErrorMessage, Field, Form, Formik, type FormikHelpers } from "formik";
import * as Yup from "yup";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiUrl } from "../lib/apiUrl";
import { resolvePostAuthRedirect, useAuth } from "../context/AuthContext";
import type { AuthUser, UserRole } from "../(rep)/types/portal";
import ThemeToggle from "@/components/portal/ThemeToggle";

type SigninValues = {
  matricNumber: string;
  pin: string;
};

type SigninResponse = Partial<AuthUser> & {
  message?: string;
  token?: string;
  role?: UserRole;
  user?: Partial<AuthUser>;
  [key: string]: unknown;
};

const getVisibleRemainingAttempts = (header: unknown) => {
  const remaining = Number(header);
  return Number.isInteger(remaining) && remaining >= 0 && remaining <= 2
    ? remaining
    : null;
};

const initialValues: SigninValues = {
  matricNumber: "",
  pin: "",
};

const validationSchema = Yup.object({
  matricNumber: Yup.string().trim().required("Matric number is required"),
  pin: Yup.string()
    .matches(/^\d{6}$/, "PIN must be exactly 6 digits")
    .required("PIN is required"),
});

function InputError({ name }: { name: keyof SigninValues }) {
  return (
    <ErrorMessage
      name={name}
      component="p"
      className="mt-1 text-xs font-medium text-[#ef4444]"
    />
  );
}

export default function Signin() {
  const router = useRouter();
  const { login } = useAuth();
  const pinInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [showPinMigrationPrompt, setShowPinMigrationPrompt] = useState(true);

  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [successMessage]);

  useEffect(() => {
    if (errorMessage) {
      const timer = setTimeout(() => setErrorMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [errorMessage]);

  const handleSubmit = async (
    values: SigninValues,
    actions: FormikHelpers<SigninValues>,
  ) => {
    setSuccessMessage(null);
    setErrorMessage(null);
    setRemainingAttempts(null);

    const payload = {
      matricNumber: values.matricNumber.trim(),
      pin: values.pin,
    };

    try {
      const response = await axios.post<SigninResponse>(
        apiUrl("/api/signin"),
        payload,
      );
      
      setRemainingAttempts(
        getVisibleRemainingAttempts(response.headers["ratelimit-remaining"]),
      );
      setSuccessMessage(
        response.data.message ?? "Access granted successfully.",
      );
      const userData = response.data;
      const mergedUser: AuthUser = {
        ...(userData as Partial<AuthUser>),
        ...(userData.user || {}),
        role: userData.user?.role || userData.role || "student",
        verificationStatus:
          userData.user?.verificationStatus ||
          userData.verificationStatus ||
          "unverified",
        verificationMethod:
          userData.user?.verificationMethod ?? userData.verificationMethod ?? null,
        faceCaptureUrl:
          userData.user?.faceCaptureUrl ?? userData.faceCaptureUrl ?? null,
        repUpgradeStatus:
          userData.user?.repUpgradeStatus || userData.repUpgradeStatus || "none",
      };

      actions.resetForm();
      pinInputRefs.current[0]?.focus();

      if (userData.token) {
        sessionStorage.setItem("token", userData.token);
      }

      sessionStorage.setItem("Student", JSON.stringify(mergedUser));
      login(mergedUser, userData.token);

      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      if (returnTo) {
        const redirectUrl = new URL(returnTo, window.location.origin);
        if (redirectUrl.origin === window.location.origin) {
          router.replace(
            `${redirectUrl.pathname}${redirectUrl.search}${redirectUrl.hash}`,
          );
          return;
        }
      }

      if (
        mergedUser.role === "student" &&
        (mergedUser.verificationStatus === "unverified" ||
          mergedUser.verificationStatus !== "verified" ||
          !mergedUser.faceCaptureUrl)
      ) {
        router.replace("/verify-account");
        return;
      }

      router.replace(resolvePostAuthRedirect(mergedUser));
      
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setRemainingAttempts(
          getVisibleRemainingAttempts(
            error.response?.headers["ratelimit-remaining"],
          ),
        );
        setErrorMessage(
          (error.response?.data as { message?: string } | undefined)?.message ??
            error.message ??
            "Unable to verify account.",
        );
      } else {
        setErrorMessage(
          error instanceof Error ? error.message : "Unable to verify account.",
        );
      }
    } finally {
      actions.setSubmitting(false);
    }
  };

  return (
    <main className="min-h-[100dvh] w-full overflow-x-hidden bg-[#fdf8f9] text-[#081124] dark:bg-black dark:text-white">
      <div className="grid min-h-[100dvh] w-full lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative isolate hidden overflow-hidden border-r border-slate-200/70 bg-[#fde7ed] px-10 py-12 dark:border-neutral-800 dark:bg-neutral-950 lg:flex lg:flex-col lg:justify-center">
          <div className="absolute inset-0">
            <div className="absolute left-[-10%] top-[8%] h-288 w-6xl rounded-full border border-[#381E25]" />
            <div className="absolute left-[6%] top-[18%] h-216 w-216 rounded-full border border-[#c5a7af]" />
            <div className="absolute right-[18%] top-[12%] h-16 w-16 rounded-full border border-[#F43F5E] bg-white " />
            <div className="absolute right-[22%] top-[16.4%] h-3 w-3 rounded-full bg-[#381E25]" />
          </div>

          <div className="relative mx-auto max-w-xl text-center">
            <Link href="/" aria-label="Go to DMDAS home" className="mx-auto mb-6 block w-fit">
              <div className="flex items-center gap-4 rounded-full bg-transparent px-6 py-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F43F5E] text-white ">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-6 w-6 fill-none stroke-current stroke-[1.8]"
                    aria-hidden="true"
                  >
                    <path d="M3 8.5L12 4l9 4.5-9 4.5-9-4.5Z" />
                    <path d="M6.5 10.25v4.5c0 .9 2.46 2.25 5.5 2.25s5.5-1.35 5.5-2.25v-4.5" />
                  </svg>
                </div>
                <span className="text-3xl font-black tracking-tight text-[#381E25]">
                  DMDAS
                </span>
              </div>
            </Link>

            <h1 className="text-4xl font-black tracking-tight text-[#381E25] dark:text-white lg:text-5xl">
              Signin to DMDAS
            </h1>
            <p className="mx-auto mt-6 max-w-md text-lg leading-8 text-slate-900 dark:text-zinc-400">
              Secure campus gateway for academic resources.
            </p>
          </div>
        </section>

        <section className="flex min-w-0 items-center justify-center px-3 py-6 sm:px-8 sm:py-10 lg:px-12">
          <div className="w-full max-w-140 rounded-xl bg-white/90 p-4 ring-1 ring-slate-200/70 dark:bg-neutral-950 dark:ring-neutral-800 sm:p-7">
            <div className="mb-8">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-2xl font-extrabold tracking-tight text-[#0b1324] dark:text-white sm:text-3xl">
                  Access Portal
                </h2>
                <ThemeToggle compact />
              </div>
              <p className="mt-2 text-sm text-[#5d7597] dark:text-zinc-400">
                Enter your credentials to continue.
              </p>

              <p className="mt-2 text-sm text-[#F43F5E]">
                {" "}
                Do not have account yet?{" "}
                <Link href="/signup" className="font-semibold hover:underline">
                  Signup
                </Link>
              </p>
            </div>

            {successMessage ? (
              <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                {successMessage}
              </div>
            ) : null}

            {errorMessage ? (
              <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
                {errorMessage}
              </div>
            ) : null}

            {remainingAttempts !== null ? (
              <div
                className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
                role="status"
              >
                You have {remainingAttempts} sign-in{" "}
                {remainingAttempts === 1 ? "retry" : "retries"} remaining.
              </div>
            ) : null}

            {showPinMigrationPrompt ? (
              <div
                className="mb-5 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-4 text-sm text-blue-900"
                role="dialog"
                aria-labelledby="pin-migration-title"
              >
                <h3 id="pin-migration-title" className="font-bold">
                  Update your security PIN
                </h3>
                <p className="mt-1">
                  For improved security, all account PINs must now contain 6 digits.
                  Reset your PIN before signing in if you still use a 4-digit PIN.
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <Link
                    href="/forgotPassword"
                    className="rounded-lg bg-[#381E25] px-3 py-2 font-semibold text-white hover:bg-[#F43F5E]"
                  >
                    Reset PIN
                  </Link>
                  <button
                    type="button"
                    onClick={() => setShowPinMigrationPrompt(false)}
                    className="rounded-lg border border-blue-300 px-3 py-2 font-semibold text-blue-900 hover:bg-blue-100"
                  >
                    Continue
                  </button>
                </div>
              </div>
            ) : null}

            <Formik
              initialValues={initialValues}
              validationSchema={validationSchema}
              onSubmit={handleSubmit}
            >
              {({ values, setFieldValue, isSubmitting, touched, errors }) => (
                <Form className="space-y-6">
                  <div>
                    <label
                      className="mb-2 block text-sm font-semibold text-[#0b1324]"
                      htmlFor="matricNumber"
                    >
                      Matric Number
                    </label>
                    <Field
                      id="matricNumber"
                      name="matricNumber"
                      type="text"
                      placeholder="e.g., 2021_0451"
                      autoComplete="username"
                      className={`h-12 w-full rounded-xl border bg-white px-4 text-sm text-[#0b1324] outline-none transition placeholder:text-[#98a8bf] focus:border-[#2f68f6] focus:ring-4 focus:ring-[#dfeaff] ${
                        touched.matricNumber && errors.matricNumber
                          ? "border-rose-400"
                          : "border-[#d8e2f1]"
                      }`}
                    />
                    <InputError name="matricNumber" />
                  </div>

                  <div>
                    <label
                      className="mb-3 block text-sm font-semibold text-[#0b1324]"
                      htmlFor="pin-0"
                    >
                      6-Digit Account PIN
                    </label>
                    <div className="grid w-full min-w-0 grid-cols-6 gap-1.5 sm:gap-3">
                      {Array.from({ length: 6 }).map((_, index) => (
                        <input
                          key={index}
                          ref={(node) => {
                            pinInputRefs.current[index] = node;
                          }}
                          id={index === 0 ? "pin-0" : undefined}
                          type="password"
                          inputMode="numeric"
                          maxLength={1}
                          autoComplete={index === 0 ? "one-time-code" : "off"}
                          value={values.pin[index] ?? ""}
                          onChange={(event) => {
                            const nextDigit = event.target.value
                              .replace(/\D/g, "")
                              .slice(-1);
                              
                            const nextPin = values.pin.padEnd(6, " ").split("");
                            nextPin[index] = nextDigit;
                            setFieldValue(
                              "pin",
                              nextPin.join("").replace(/\s/g, "").slice(0, 6),
                            );

                            if (nextDigit && index < 5) {
                              pinInputRefs.current[index + 1]?.focus();
                            }
                          }}
                          onPaste={(event) => {
                            event.preventDefault();
                            const pastedDigits = event.clipboardData
                              .getData("text")
                              .replace(/\D/g, "")
                              .slice(0, 6 - index);

                            if (!pastedDigits) {
                              return;
                            }

                            const nextPin = values.pin.padEnd(6, " ").split("");
                            pastedDigits.split("").forEach((digit, offset) => {
                              nextPin[index + offset] = digit;
                            });
                            const updatedPin = nextPin
                              .join("")
                              .replace(/\s/g, "")
                              .slice(0, 6);

                            setFieldValue("pin", updatedPin);
                            pinInputRefs.current[
                              Math.min(index + pastedDigits.length, 5)
                            ]?.focus();
                          }}
                          onKeyDown={(event) => {
                            if (
                              event.key === "Backspace" &&
                              !values.pin[index] &&
                              index > 0
                            ) {
                              pinInputRefs.current[index - 1]?.focus();
                            }
                          }}
                          className={`h-11 w-full min-w-0 rounded-xl border bg-white text-center text-base font-semibold text-[#0b1324] outline-none transition focus:border-[#2f68f6] focus:ring-4 focus:ring-[#dfeaff] sm:h-12 ${
                            touched.pin && errors.pin
                              ? "border-rose-400"
                              : "border-[#d8e2f1]"
                          }`}
                        />
                      ))}
                    </div>
                    <InputError name="pin" />
                  </div>
                  <p className="mt-2 text-sm text-[#F43F5E]">
                    {" "}
                    Forgot pin?{" "}
                    <Link
                      href="/forgotPassword"
                      className="font-semibold hover:underline"
                    >
                      Reset pin
                    </Link>
                  </p>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="mt-2 flex h-12 w-full items-center justify-center rounded-xl bg-[#381E25] text-sm font-bold text-white transition hover:bg-[#F43F5E] disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {isSubmitting ? "Signing..." : "Initialize Signin"}
                  </button>
                </Form>
              )}
            </Formik>
          </div>
        </section>
      </div>
    </main>
  );
}
