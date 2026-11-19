"use client";

import { useEffect, useState } from "react";

export type RepProfile = {
  firstName: string;
  tierName: string;
  feePercentage: number;
  isFree: boolean;
};

const defaultProfile: RepProfile = {
  firstName: "Rep",
  tierName: "Free tier",
  feePercentage: 0,
  isFree: true,
};

function readRepProfile(): RepProfile {
  if (typeof window === "undefined") return defaultProfile;

  const storedUser = sessionStorage.getItem("Student");
  if (!storedUser) return defaultProfile;

  try {
    const user = JSON.parse(storedUser) as {
      firstName?: string;
      fullName?: string;
      name?: string;
      subscriptionTier?: {
        name?: string;
        feePercentage?: number;
        isFree?: boolean;
      };
    };
    const fullName = (user.firstName || user.fullName || user.name || "").trim();
    return {
      firstName: fullName ? fullName.split(/\s+/)[0] : defaultProfile.firstName,
      tierName: user.subscriptionTier?.name || defaultProfile.tierName,
      feePercentage: user.subscriptionTier?.feePercentage ?? 0,
      isFree: user.subscriptionTier?.isFree ?? true,
    };
  } catch {
    return defaultProfile;
  }
}

export function useRepProfile(): RepProfile {
  const [profile, setProfile] = useState<RepProfile>(defaultProfile);

  useEffect(() => {
    setProfile(readRepProfile());
  }, []);

  return profile;
}
