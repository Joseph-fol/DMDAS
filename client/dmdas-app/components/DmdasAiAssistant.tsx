"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles, Send, X, Loader2, Bot, AlertCircle } from "lucide-react";
import { apiUrl } from "@/app/lib/apiUrl";

type ChatRole = "user" | "assistant";

interface ChatMessage {
  id: string;
  role: ChatRole;
  text: string;
  actionNotice?: string;
}

interface FillManualPayload {
  courseCode?: string;
  courseTitle?: string;
  price?: number;
  level?: string;
  department?: string;
}

interface AiChatResponse {
  reply?: string;
  message?: string;
  action?: {
    type?: string;
    data?: FillManualPayload;
  };
}

const REP_ROUTE_PREFIXES = [
  "/dashboard-rep",
  "/manuals",
  "/students",
  "/keycode-verification",
  "/settlement",
  "/reports",
  "/messages",
  "/settings",
];

const STUDENT_ROUTE_PREFIXES = [
  "/dashboard",
  "/available-manuals",
  "/purchase-manual",
  "/transaction-history",
  "/my-profile-settings",
];

const STUDENT_CHIPS = [
  "Check my Digital Keycode",
  "How does Interswitch payment work?",
  "What manuals have I purchased?",
];

const REP_CHIPS = [
  "Auto-fill a new manual",
  "Summarize my manual sales & balance",
  "How do settlements work?",
];

const DEFAULT_CHIPS = [
  "How does Interswitch payment work?",
  "How do I collect my physical manual?",
  "How do I check my Digital Keycode?",
];

let messageCounter = 0;

function nextMessageId(prefix: ChatRole): string {
  messageCounter += 1;
  return `${prefix}-${messageCounter}`;
}

function inferRoleFromPath(pathname: string | null): "rep" | "student" | "visitor" {
  if (!pathname) return "visitor";
  if (REP_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return "rep";
  }
  if (STUDENT_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return "student";
  }
  return "visitor";
}

function readStoredAuthContext(): {
  token: string | null;
  role?: string;
  userId?: string;
} {
  if (typeof window === "undefined") {
    return { token: null };
  }

  const token = sessionStorage.getItem("token");
  const rawStudent = sessionStorage.getItem("Student");
  if (!rawStudent) {
    return { token };
  }

  try {
    const parsed = JSON.parse(rawStudent) as {
      role?: string;
      _id?: string;
      id?: string;
    };
    return {
      token,
      role: typeof parsed.role === "string" ? parsed.role : undefined,
      userId:
        typeof parsed._id === "string"
          ? parsed._id
          : typeof parsed.id === "string"
            ? parsed.id
            : undefined,
    };
  } catch {
    return { token };
  }
}

export default function DmdasAiAssistant() {
  const pathname = usePathname();
  const inferredRole = inferRoleFromPath(pathname);
  const drawerId = useId();
  const titleId = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! I'm DMDAS Assistant. Ask me about Interswitch payments, Digital Keycodes, or course manual tracking.",
    },
  ]);

  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const starterChips =
    inferredRole === "rep"
      ? REP_CHIPS
      : inferredRole === "student"
        ? STUDENT_CHIPS
        : DEFAULT_CHIPS;

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen, isLoading]);

  useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 50);

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        launcherRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  const handleClose = () => {
    setIsOpen(false);
    window.setTimeout(() => {
      launcherRef.current?.focus();
    }, 0);
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = {
      id: nextMessageId("user"),
      role: "user",
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg]
      .filter((item) => item.id !== "welcome")
      .slice(-10)
      .map((item) => ({
        role: item.role,
        content: item.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setErrorMsg(null);
    setIsLoading(true);

    try {
      const auth = readStoredAuthContext();
      const roleForApi =
        auth.role || (inferredRole !== "visitor" ? inferredRole : undefined);

      const response = await fetch(apiUrl("/api/ai/chat"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(auth.token ? { Authorization: `Bearer ${auth.token}` } : {}),
        },
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory.slice(0, -1),
          ...(roleForApi ? { role: roleForApi } : {}),
          ...(auth.userId ? { userId: auth.userId } : {}),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as AiChatResponse;

      if (!response.ok) {
        throw new Error(
          data.message || `Request failed (${response.status}). Please try again.`
        );
      }

      let actionNotice: string | undefined;
      if (data.action?.type === "FILL_MANUAL_FORM" && data.action.data) {
        window.dispatchEvent(
          new CustomEvent("dmdas:fill-manual-form", {
            detail: data.action.data,
          })
        );
        actionNotice = "Auto-filled manual details into your Course Rep form.";
      }

      const replyText =
        data.reply?.trim() ||
        (actionNotice
          ? "I've filled the manual details into your form—please review and submit."
          : "Sorry, I didn't catch that. Please try asking again.");

      setMessages((prev) => [
        ...prev,
        {
          id: nextMessageId("assistant"),
          role: "assistant",
          text: replyText,
          actionNotice,
        },
      ]);
    } catch (error: unknown) {
      const fallback =
        error instanceof Error && error.message
          ? error.message
          : "Unable to connect to DMDAS Assistant right now.";
      setErrorMsg(fallback);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const handleChipClick = (chip: string) => {
    if (chip === "Auto-fill a new manual") {
      setInput("Fill a manual form for CSC 301 Data Structures, price 3000, 300 level");
      inputRef.current?.focus();
      return;
    }
    void sendMessage(chip);
  };

  return (
    <>
      {isOpen && (
        <section
          id={drawerId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          className="fixed bottom-44 right-4 sm:bottom-40 sm:right-6 z-40 flex h-[min(30rem,calc(100dvh-13rem))] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-950"
        >
          <header className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-[#E1193E] to-[#B81131] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 id={titleId} className="text-sm font-bold leading-tight">
                  DMDAS AI Assistant
                </h2>
                <p className="text-[11px] text-white/85">
                  Powered by Gemini • LAUTECH Support
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close DMDAS AI Assistant"
              className="rounded-lg p-1.5 text-white/85 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 px-3.5 py-3"
          >
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${isUser
                      ? "rounded-br-sm bg-[#E1193E] text-white"
                      : "rounded-bl-sm border border-slate-200 bg-white text-slate-800 shadow-xs"
                      }`}
                  >
                    {msg.text}
                  </div>
                  {msg.actionNotice && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      {msg.actionNotice}
                    </span>
                  )}
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500 shadow-xs">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E1193E]" aria-hidden="true" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-slate-100 bg-white px-3 pt-2.5 pb-1.5">
            <div className="flex gap-1.5 overflow-x-auto pb-1.5">
              {starterChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleChipClick(chip)}
                  className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#E1193E]/40 hover:bg-[#FFF0F3] hover:text-[#E1193E] disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-2 py-1.5">
              <label htmlFor={`${drawerId}-input`} className="sr-only">
                Ask DMDAS AI Assistant
              </label>
              <input
                id={`${drawerId}-input`}
                ref={inputRef}
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={
                  inferredRole === "rep"
                    ? "Ask anything or paste manual details..."
                    : "Ask about payments or keycodes..."
                }
                disabled={isLoading}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E1193E] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E1193E] text-white transition-colors hover:bg-[#B81131] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </section>
      )}

      <button
        ref={launcherRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? "Close DMDAS AI Assistant" : "Open DMDAS AI Assistant"}
        aria-expanded={isOpen}
        aria-controls={drawerId}
        className="fixed bottom-28 right-4 sm:bottom-24 sm:right-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#E1193E] px-4 py-3 text-xs font-semibold text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-[#B81131] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E1193E]"
      >
        {isOpen ? (
          <X className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{isOpen ? "Close AI" : "Ask DMDAS AI"}</span>
      </button>
    </>
  );
}
