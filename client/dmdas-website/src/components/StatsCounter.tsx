"use client";

import { useEffect, useState } from "react";
import { GraduationCap, Users, BookOpen, ShieldCheck } from "lucide-react";

interface StatsCounterProps {
  variant?: "full" | "compact";
}

interface PublicStats {
  institutions: number;
  students: number;
  manualsPurchased: number;
  verifiedStudents: number;
}

function isPublicStats(value: unknown): value is PublicStats {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const stats = value as Record<string, unknown>;
  return (
    ["institutions", "students", "manualsPurchased", "verifiedStudents"].every(
      (key) =>
        typeof stats[key] === "number" &&
        Number.isFinite(stats[key]) &&
        stats[key] >= 0
    )
  );
}

export default function StatsCounter({ variant = "full" }: StatsCounterProps) {
  const [publicStats, setPublicStats] = useState<PublicStats | null>(null);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
    const apiBaseUrl = (configuredApiUrl || "https://dmdas.vercel.app")
      .replace(/\/+$/, "")
      .replace(/\/api$/, "");

    fetch(`${apiBaseUrl}/api/public/stats`, { cache: "no-store" })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (
          !response.ok ||
          typeof payload !== "object" ||
          payload === null ||
          !("success" in payload) ||
          payload.success !== true ||
          !("data" in payload) ||
          !isPublicStats(payload.data)
        ) {
          throw new Error("Unable to fetch public statistics.");
        }
        return payload.data;
      })
      .then((data) => {
        if (isCurrent) {
          setPublicStats(data);
        }
      })
      .catch(() => {
        if (isCurrent) {
          setStatsError(true);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const statDefinitions = [
    {
      key: "institutions" as const,
      label: variant === "full" ? "Institutions Using DMDAS" : "Institutions",
      icon: GraduationCap,
    },
    {
      key: "students" as const,
      label: variant === "full" ? "Students Registered" : "Students",
      icon: Users,
    },
    {
      key: "manualsPurchased" as const,
      label: variant === "full" ? "Manuals Purchased" : "Manuals",
      icon: BookOpen,
    },
    {
      key: "verifiedStudents" as const,
      label: variant === "full" ? "Verified Students" : "Verified",
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="bg-[#FFF5F7] border border-pink-100/80 rounded-2xl sm:rounded-3xl p-6 sm:p-8 lg:py-8 lg:px-12">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
          {statDefinitions.map((stat) => {
            const Icon = stat.icon;
            const value = statsError
              ? "N/A"
              : publicStats?.[stat.key].toLocaleString() ?? "...";
            return (
              <div
                key={stat.key}
                className="flex items-center gap-3.5 sm:gap-4 p-2"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#FFE4E9] flex items-center justify-center flex-shrink-0 text-[#E1193E]">
                  <Icon className="w-6 h-6 sm:w-7 sm:h-7 stroke-[1.75]" />
                </div>
                <div>
                  <div className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#E1193E] tracking-tight">
                    {value}
                  </div>
                  <div className="text-xs sm:text-sm font-medium text-gray-600 leading-tight mt-0.5">
                    {stat.label}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {statsError && (
          <p className="mt-5 text-center text-sm text-red-600" role="alert">
            Statistics are temporarily unavailable.
          </p>
        )}
      </div>
    </div>
  );
}
