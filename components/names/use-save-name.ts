"use client";

import { useCallback } from "react";
import { useToast } from "@/components/ui/toast";
import { useProgress } from "@/hooks/use-progress";
import type { DivineName } from "@/lib/content/names";

/** Adds a Name to My list or removes it, confirming with a toast and Undo. */
export function useSaveName() {
  const { setSaved } = useProgress();
  const { show } = useToast();

  return useCallback(
    async (name: DivineName, saved: boolean) => {
      const change = async (next: boolean) => {
        try {
          await setSaved([name.id], next);
          return true;
        } catch {
          show({
            title: "My list wasn't changed",
            description: "Please try again.",
            tone: "danger",
          });
          return false;
        }
      };
      if (!(await change(saved))) return;
      show({
        title: saved ? "Saved to My list" : "Removed from My list",
        description: name.transliteration,
        action: { label: "Undo", onAction: () => void change(!saved) },
      });
    },
    [setSaved, show],
  );
}
