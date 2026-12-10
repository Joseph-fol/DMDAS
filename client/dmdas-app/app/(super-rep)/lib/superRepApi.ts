import axios from "axios";
import { apiUrl } from "@/app/lib/apiUrl";
import type {
  SuperRepAuditItem,
  SuperRepCourseRepItem,
  SuperRepDisputeItem,
  SuperRepManualItem,
  SuperRepOverviewData,
} from "../types";

interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
}

function authHeaders() {
  const token =
    typeof window !== "undefined" ? sessionStorage.getItem("token") : null;
  if (!token) {
    throw new Error("Authentication token missing. Please sign in again.");
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

function extractError(err: unknown, fallback: string): Error {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string } | undefined)?.message;
    return new Error(msg || err.message || fallback);
  }
  return err instanceof Error ? err : new Error(fallback);
}

export function triggerSuperRepSidebarRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("dmdas:super-rep-refresh"));
  }
}

export async function fetchSuperRepOverview(): Promise<SuperRepOverviewData> {
  try {
    const res = await axios.get<ApiEnvelope<SuperRepOverviewData>>(
      apiUrl("/api/super-rep/overview"),
      { headers: authHeaders() }
    );
    return res.data.data;
  } catch (err) {
    throw extractError(err, "Unable to fetch department overview.");
  }
}

export async function fetchSuperRepReps(): Promise<SuperRepCourseRepItem[]> {
  try {
    const res = await axios.get<ApiEnvelope<SuperRepCourseRepItem[]>>(
      apiUrl("/api/super-rep/reps"),
      { headers: authHeaders() }
    );
    return res.data.data || [];
  } catch (err) {
    throw extractError(err, "Unable to load departmental Course Reps.");
  }
}

export async function updateSuperRepApprovalStatus(
  repId: string,
  repApprovalStatus: "approved" | "suspended" | "pending"
): Promise<{ id: string; repApprovalStatus: string }> {
  try {
    const res = await axios.patch<
      ApiEnvelope<{ id: string; repApprovalStatus: string }>
    >(
      apiUrl(`/api/super-rep/reps/${encodeURIComponent(repId)}/status`),
      { repApprovalStatus },
      { headers: authHeaders() }
    );
    triggerSuperRepSidebarRefresh();
    return res.data.data;
  } catch (err) {
    throw extractError(err, "Unable to update Course Rep status.");
  }
}

export async function fetchSuperRepManuals(filters?: {
  level?: string;
  status?: string;
}): Promise<SuperRepManualItem[]> {
  try {
    const params = new URLSearchParams();
    if (filters?.level && filters.level !== "all") {
      params.set("level", filters.level);
    }
    if (filters?.status && filters.status !== "all") {
      params.set("status", filters.status);
    }
    const qs = params.toString();
    const res = await axios.get<ApiEnvelope<SuperRepManualItem[]>>(
      apiUrl(`/api/super-rep/manuals${qs ? `?${qs}` : ""}`),
      { headers: authHeaders() }
    );
    return res.data.data || [];
  } catch (err) {
    throw extractError(err, "Unable to load departmental manuals.");
  }
}

export async function moderateSuperRepManual(
  manualId: string,
  payload: {
    action: "pause" | "restore";
    moderationReason: string;
  }
): Promise<{ id: string; status: "active" | "paused"; isPaused: boolean }> {
  try {
    const res = await axios.patch<
      ApiEnvelope<{ id: string; status: "active" | "paused"; isPaused: boolean }>
    >(
      apiUrl(`/api/super-rep/manuals/${encodeURIComponent(manualId)}/moderation`),
      payload,
      { headers: authHeaders() }
    );
    triggerSuperRepSidebarRefresh();
    return res.data.data;
  } catch (err) {
    throw extractError(err, "Unable to update manual moderation state.");
  }
}

export async function fetchSuperRepAudit(filters?: {
  courseCode?: string;
  matricNumber?: string;
  keycode?: string;
  collectionStatus?: "all" | "collected" | "pending";
}): Promise<SuperRepAuditItem[]> {
  try {
    const params = new URLSearchParams();
    if (filters?.courseCode) params.set("courseCode", filters.courseCode);
    if (filters?.matricNumber) params.set("matricNumber", filters.matricNumber);
    if (filters?.keycode) params.set("keycode", filters.keycode);
    if (filters?.collectionStatus) {
      params.set("collectionStatus", filters.collectionStatus);
    }
    const qs = params.toString();
    const res = await axios.get<ApiEnvelope<SuperRepAuditItem[]>>(
      apiUrl(`/api/super-rep/audit${qs ? `?${qs}` : ""}`),
      { headers: authHeaders() }
    );
    return res.data.data || [];
  } catch (err) {
    throw extractError(err, "Unable to load handover audit ledger.");
  }
}

export async function fetchSuperRepDisputes(
  status?: string
): Promise<SuperRepDisputeItem[]> {
  try {
    const params = new URLSearchParams();
    if (status && status !== "all") params.set("status", status);
    const qs = params.toString();
    const res = await axios.get<ApiEnvelope<SuperRepDisputeItem[]>>(
      apiUrl(`/api/super-rep/disputes${qs ? `?${qs}` : ""}`),
      { headers: authHeaders() }
    );
    return res.data.data || [];
  } catch (err) {
    throw extractError(err, "Unable to load departmental disputes.");
  }
}

export async function resolveSuperRepDispute(
  disputeId: string,
  payload: {
    status: "resolved" | "escalated" | "open";
    resolutionNote: string;
  }
): Promise<{ id: string; status: string }> {
  try {
    const res = await axios.patch<ApiEnvelope<{ id: string; status: string }>>(
      apiUrl(`/api/super-rep/disputes/${encodeURIComponent(disputeId)}`),
      payload,
      { headers: authHeaders() }
    );
    triggerSuperRepSidebarRefresh();
    return res.data.data;
  } catch (err) {
    throw extractError(err, "Unable to update dispute.");
  }
}
