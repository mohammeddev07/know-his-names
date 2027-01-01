"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useProgress } from "@/hooks/use-progress";
import { applyThemeWithInk, getAppliedTheme } from "@/lib/theme";
import { IconButton } from "./button";
import { useToast } from "./toast";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

/** Switches between light and dark. Settings also offers the system theme. */
export function ThemeToggle() {
  const { updatePreferences } = useProgress();
  const toast = useToast();
  // Unknown in static HTML, where only CSS can tell which icon to show.
  const applied = useSyncExternalStore(subscribe, getAppliedTheme, () => null);

  return (
    <IconButton
      aria-label={
        applied
          ? `Switch to ${applied === "dark" ? "light" : "dark"} theme`
          : "Switch theme"
      }
      onClick={(event) => {
        const theme = getAppliedTheme() === "dark" ? "light" : "dark";
        applyThemeWithInk(theme, event.currentTarget);
        updatePreferences({ theme }).catch(() => {
          toast.show({
            title: "Theme not saved",
            description: "This device could not store the change.",
            tone: "danger",
          });
        });
      }}
    >
      <Moon
        aria-hidden="true"
        className="size-5 dark:hidden"
        strokeWidth={1.75}
      />
      <Sun
        aria-hidden="true"
        className="hidden size-5 dark:block"
        strokeWidth={1.75}
      />
    </IconButton>
  );
}
