export const NIGERIAN_PHONE_ERROR =
  "Enter a valid Nigerian phone number (e.g., 08123456789 or +2348123456789)";

/**
 * Normalizes Nigerian phone inputs (`081...`, `+23481...`, `+234081...`, `23481...`)
 * into local 11-digit `0XXXXXXXXXX` format when valid, or strips formatting characters.
 */
export function normalizeNigerianPhone(rawValue: string): string {
  const cleaned = rawValue.trim().replace(/[\s()-]/g, "");

  if (/^0\d{10}$/.test(cleaned)) {
    return cleaned;
  }

  const withoutCountry = cleaned.replace(/^\+?2340?/, "");
  if (/^\+?2340?\d{10}$/.test(cleaned) && /^\d{10}$/.test(withoutCountry)) {
    return `0${withoutCountry}`;
  }

  return cleaned;
}

export function isValidNigerianPhone(value: string | undefined | null): boolean {
  if (!value) return false;
  return /^0\d{10}$/.test(normalizeNigerianPhone(value));
}
