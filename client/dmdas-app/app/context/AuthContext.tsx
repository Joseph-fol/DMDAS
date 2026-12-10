"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import type { AuthUser } from "@/app/(rep)/types/portal";

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isHydrated: boolean;
  login: (user: AuthUser, token?: string) => void;
  setAuthSession: (user: AuthUser, token?: string) => void;
  updateUser: (partial: Partial<AuthUser>) => AuthUser | null;
  clearAuthSession: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readInitialAuthState(): { user: AuthUser | null; token: string | null } {
  if (typeof window === "undefined") {
    return { user: null, token: null };
  }

  const storedToken = sessionStorage.getItem("token");
  const rawUser = sessionStorage.getItem("Student");
  if (!rawUser) {
    return { user: null, token: storedToken };
  }

  try {
    const parsed = JSON.parse(rawUser) as AuthUser;
    return { user: parsed, token: storedToken };
  } catch {
    return { user: null, token: storedToken };
  }
}

export function isStudentVerified(user?: Partial<AuthUser> | null): boolean {
  if (!user) return false;
  return user.verificationStatus === "verified" && Boolean(user.faceCaptureUrl);
}

export function resolvePostAuthRedirect(user?: Partial<AuthUser> | null): string {
  switch (user?.role) {
    case "super_rep":
      return "/super-rep/dashboard";
    case "admin":
      return "/admin";
    case "rep":
    case "superRep":
      return "/dashboard-rep";
    case "student":
    default:
      if (!user || user.verificationStatus !== "verified" || !user.faceCaptureUrl) {
        return "/verify-account";
      }
      return "/dashboard";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<{
    user: AuthUser | null;
    token: string | null;
  }>(() => readInitialAuthState());

  const setAuthSession = useCallback((nextUser: AuthUser, nextToken?: string) => {
    const resolvedToken =
      nextToken || nextUser.token || (typeof window !== "undefined" ? sessionStorage.getItem("token") : null);

    if (typeof window !== "undefined") {
      if (resolvedToken) {
        sessionStorage.setItem("token", resolvedToken);
      }
      sessionStorage.setItem("Student", JSON.stringify(nextUser));
    }

    setAuthState({
      user: nextUser,
      token: resolvedToken || null,
    });
  }, []);

  const updateUser = useCallback((partial: Partial<AuthUser>) => {
    let mergedUser: AuthUser | null = null;
    setAuthState((prev) => {
      const base = prev.user || readInitialAuthState().user;
      if (!base) {
        mergedUser = null;
        return prev;
      }
      mergedUser = { ...base, ...partial };
      if (typeof window !== "undefined") {
        sessionStorage.setItem("Student", JSON.stringify(mergedUser));
      }
      return {
        ...prev,
        user: mergedUser,
      };
    });
    return mergedUser;
  }, []);

  const clearAuthSession = useCallback(() => {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("Student");
    }
    setAuthState({ user: null, token: null });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user: authState.user,
        token: authState.token,
        isHydrated: true,
        login: setAuthSession,
        setAuthSession,
        updateUser,
        clearAuthSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
