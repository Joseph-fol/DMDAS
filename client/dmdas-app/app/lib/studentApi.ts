import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import { apiBaseUrl } from "./apiUrl";

export const studentApiBaseUrl = apiBaseUrl;

export const studentAxios = axios.create({
  baseURL: studentApiBaseUrl || undefined,
});

export function studentApiPath(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return normalizedPath.startsWith("/api/")
    ? normalizedPath
    : `/api${normalizedPath}`;
}

export function studentApiUrl(path: string): string {
  return `${studentApiBaseUrl}${studentApiPath(path)}`;
}

export function studentRequestConfig(token: string | null): AxiosRequestConfig {
  return {
    headers: {
      Authorization: token ? `Bearer ${token}` : "",
      "Content-Type": "application/json",
      "Idempotency-Key": typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,
    },
  };
}

export function responseRecords(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return [];

  for (const key of ["data", "manuals", "transactions", "payments", "results"]) {
    const records = responseRecords(value[key]);
    if (records.length || Array.isArray(value[key])) return records;
  }

  return [value];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function getString(
  record: Record<string, unknown>,
  keys: string[],
  fallback = "",
): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" || typeof value === "number") return String(value);
  }
  return fallback;
}

export function toAmount(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value.replace(/[^0-9.-]+/g, "")) || 0;
  return 0;
}

export async function getStudentRecords(
  path: string,
  token: string | null,
): Promise<Record<string, unknown>[]> {
  const response = await studentAxios.get(
    studentApiPath(path),
    studentRequestConfig(token),
  );
  return responseRecords(response.data);
}

// Active Squad (by GTCO) checkout helpers
export function initiateStudentPayment<T = Record<string, unknown>>(
  manualId: string,
  token: string | null,
  quantity = 1,
): Promise<AxiosResponse<T>> {
  return studentAxios.post<T>(
    studentApiPath("/api/payments/squad/initiate"),
    { manualId, quantity },
    studentRequestConfig(token),
  );
}

export function verifyStudentPayment<T = Record<string, unknown>>(
  transactionRef: string,
  token: string | null,
): Promise<AxiosResponse<T>> {
  return studentAxios.get<T>(
    studentApiPath(`/api/payments/squad/verify/${encodeURIComponent(transactionRef)}`),
    studentRequestConfig(token),
  );
}

// Preserved Interswitch fallback helpers
export function initiateInterswitchPayment<T = Record<string, unknown>>(
  manualId: string,
  token: string | null,
): Promise<AxiosResponse<T>> {
  return studentAxios.post<T>(
    studentApiPath("/api/payments/initiate"),
    { manualId },
    studentRequestConfig(token),
  );
}

export function verifyInterswitchPayment<T = Record<string, unknown>>(
  transactionRef: string,
  token: string | null,
): Promise<AxiosResponse<T>> {
  return studentAxios.get<T>(
    studentApiPath(`/api/payments/verify/${encodeURIComponent(transactionRef)}`),
    studentRequestConfig(token),
  );
}

export function getStudentTransactions(
  token: string | null,
): Promise<Record<string, unknown>[]> {
  return getStudentRecords("/api/student/transactionHistory", token);
}

export type StudentTransactionPage = {
  records: Record<string, unknown>[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export async function getStudentTransactionPage(
  token: string | null,
  page: number,
  limit: number,
  status?: string,
): Promise<StudentTransactionPage> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (status && status !== "All") params.set("status", status.toUpperCase());

  const response = await studentAxios.get(
    studentApiPath(`/api/student/transactionHistory?${params.toString()}`),
    studentRequestConfig(token),
  );
  const data = isRecord(response.data) ? response.data : {};
  const pagination = isRecord(data.pagination) ? data.pagination : {};

  return {
    records: responseRecords(data.transactions),
    page: typeof pagination.page === "number" ? pagination.page : page,
    limit: typeof pagination.limit === "number" ? pagination.limit : limit,
    total: typeof pagination.total === "number" ? pagination.total : 0,
    totalPages:
      typeof pagination.totalPages === "number" ? pagination.totalPages : 0,
  };
}