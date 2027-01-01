"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useProgress } from "@/hooks/use-progress";
import { countReviews } from "@/lib/learning/session";

const DISMISSED_KEY = "khn-name-suggestion-dismissed";

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberDismissed() {
  try {
    localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Storage can be unavailable; the suggestion still closes for now.
  }
}

/** The button that had focus is about to go, so move to the next step. */
function focusNextStep() {
  document.getElementById("next-step-title")?.focus({ preventScroll: true });
}

/**
 * For learners who chose to review meanings only: one suggestion to practise
 * the Names too, then just a quiet count of what is waiting. Render it only
 * once progress has loaded, as it reads localStorage.
 */
export function NameModeSuggestion({ now }: { now: Date }) {
  const { cards, nameCards, preferences, updatePreferences } = useProgress();
  const { show } = useToast();
  const [dismissed, setDismissed] = useState(readDismissed);

  if (preferences.reviewMode !== "meaning") return null;

  const includeNames = () => {
    updatePreferences({ reviewMode: "mixed" }).then(
      () => {
        focusNextStep();
        show({
          title: "Reviews now include the Names",
          description: "You can change this whenever you review.",
          tone: "success",
        });
      },
      () =>
        show({
          title: "That change wasn't saved",
          description: "Please try again.",
          tone: "danger",
        }),
    );
  };

  if (!dismissed) {
    return (
      <section
        aria-labelledby="name-suggestion"
        className="mt-4 rounded-3xl border border-line bg-surface p-5 shadow-card"
      >
        <h2 id="name-suggestion" className="font-medium text-ink">
          Practise the Names too?
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          Your reviews ask only for meanings. Mixed reviews ask for each Name
          first, then its meaning.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={includeNames}>
            Include the Names
          </Button>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              rememberDismissed();
              setDismissed(true);
              focusNextStep();
            }}
          >
            Not now
          </Button>
        </div>
      </section>
    );
  }

  const waiting = countReviews(cards, nameCards, "name", preferences, now);
  if (waiting === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 text-sm text-ink-2">
      <p>
        {waiting} Name {waiting === 1 ? "review" : "reviews"} waiting
      </p>
      <Button variant="ghost" size="sm" onClick={includeNames}>
        Include the Names
      </Button>
    </div>
  );
}
