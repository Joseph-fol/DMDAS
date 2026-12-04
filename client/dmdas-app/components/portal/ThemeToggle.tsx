"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

type ThemeOption = "light" | "dark" | "system";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

const OPTIONS: Array<{
  value: ThemeOption;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

const emptySubscribe = () => () => {};

export default function ThemeToggle({
  compact = false,
  className = "",
}: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const activeTheme: ThemeOption =
    isMounted && (theme === "light" || theme === "dark" || theme === "system")
      ? theme
      : "system";

  return (
    <div
      role="group"
      aria-label="Color theme switcher"
      className={`inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-100/90 p-0.5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900 ${className}`}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const isActive = isMounted && activeTheme === value;

        return (
          <button
            key={value}
            type="button"
            onClick={() => setTheme(value)}
            aria-label={`${label} theme`}
            aria-pressed={isActive}
            title={`${label} theme`}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E1193E] ${
              compact
                ? "px-2 py-1.5 text-[11px]"
                : "px-2.5 py-1.5 text-xs"
            } ${
              isActive
                ? "bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white"
                : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!compact && <span className="hidden sm:inline">{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
