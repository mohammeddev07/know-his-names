"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useShortcuts } from "@/hooks/use-shortcuts";
import type { DivineName } from "@/lib/content/names";
import { cn } from "@/lib/cn";
import {
  REVIEW_RATINGS,
  type RatingPreview,
  type ReviewRating,
} from "@/lib/srs/types";
import { Explanation } from "./explanation";
import { NameDisplay } from "./name-display";
import { Ornament } from "./ornament";
import { PairingNote } from "./pairing-note";
import { RatingControls } from "./rating-controls";
import {
  AskingFor,
  SessionFrame,
  sessionCardClass,
  type SessionFrameProps,
} from "./session-frame";
import { SwipeToRate } from "./swipe-to-rate";

interface RecallStepProps {
  name: DivineName;
  frame: Omit<SessionFrameProps, "children" | "footer">;
  showTransliteration: boolean;
  preview: RatingPreview | null;
  now: Date;
  busy: boolean;
  onRate: (rating: ReviewRating) => void;
  /** The learner has seen the answer, so the card must now stay. */
  onAnswer?: () => void;
}

/** Active recall: attempt the meaning, reveal it, then rate the recall. */
export function RecallStep({
  name,
  frame,
  showTransliteration,
  preview,
  now,
  busy,
  onRate,
  onAnswer,
}: RecallStepProps) {
  const [revealed, setRevealed] = useState(false);
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => cardRef.current?.focus({ preventScroll: true }), [revealed]);

  const reveal = useCallback(() => {
    setRevealed(true);
    onAnswer?.();
  }, [onAnswer]);

  const shortcuts = useMemo(() => {
    const map: Record<string, () => void> = {};
    if (!revealed) {
      map.Enter = map[" "] = reveal;
    } else {
      REVIEW_RATINGS.forEach((rating, i) => {
        map[String(i + 1)] = () => onRate(rating);
      });
    }
    return map;
  }, [revealed, reveal, onRate]);
  useShortcuts(shortcuts, !busy);

  return (
    <SessionFrame
      {...frame}
      footer={
        revealed ? (
          <RatingControls
            preview={preview}
            now={now}
            onRate={onRate}
            disabled={busy}
            swipeable
          />
        ) : (
          <div>
            <Button
              size="lg"
              block
              onClick={(event) => {
                // The second half of a double click on a rating, which would
                // otherwise reveal the next answer.
                if (event.detail <= 1) reveal();
              }}
            >
              Reveal meaning
            </Button>
            <p className="mt-3 text-center text-xs text-ink-3">
              Try to recall it before you reveal.
              <span className="hidden [@media(hover:hover)]:inline">
                {" "}
                Press Space to reveal.
              </span>
            </p>
          </div>
        )
      }
    >
      <SwipeToRate revealed={revealed} busy={busy} onRate={onRate}>
        <article
          ref={cardRef}
          tabIndex={-1}
          aria-roledescription="recall card"
          className={cn(sessionCardClass, "animate-reveal")}
        >
          <AskingFor cardType="meaning" />
          <NameDisplay
            as="h1"
            name={name}
            showTransliteration={showTransliteration}
          />
          <Ornament className="my-6" />
          {revealed ? (
            <div className="animate-reveal">
              <p className="font-serif text-[1.75rem] leading-[1.15] text-balance text-ink sm:text-[2rem]">
                {name.shortMeaning}
              </p>
              <div className="mt-6">
                <Explanation text={name.explanation} />
                <PairingNote name={name} centered />
              </div>
            </div>
          ) : (
            <p className="py-2 font-serif text-xl text-ink-2 italic">
              What does this Name mean?
            </p>
          )}
        </article>
      </SwipeToRate>
    </SessionFrame>
  );
}
