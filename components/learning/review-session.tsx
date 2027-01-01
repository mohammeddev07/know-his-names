"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ButtonLink, Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { useProgress, type ProgressContextValue } from "@/hooks/use-progress";
import { getNameById, NAMES } from "@/lib/content/names";
import { formatDue } from "@/lib/learning/dates";
import { getDueCards, nextDueDate } from "@/lib/learning/progress";
import {
  bothCards,
  cardsInMode,
  completeRecall,
  countReviews,
  currentStep,
  isSessionComplete,
  remainingNewToday,
  resolveAnswerStyle,
  selectNewNames,
  selectReviewSteps,
  sessionLength,
  shouldRepeatInSession,
  startReviewSession,
  type ReviewTarget,
  type SessionState,
} from "@/lib/learning/session";
import type { AnswerStyle, ReviewMode } from "@/lib/learning/types";
import type { ReviewRating } from "@/lib/srs/types";
import { ModePicker } from "./mode-picker";
import { NameRecallStep } from "./name-recall-step";
import { RecallStep } from "./recall-step";
import { SessionLoading, SessionMessage } from "./session-states";
import { SessionSummary } from "./session-summary";
import { StorageUnavailable } from "./storage-unavailable";

const SAVE_ERROR =
  "That rating wasn't saved. Your earlier progress is safe. Please try again.";
const MODE_ERROR = "That change wasn't saved. Please try again.";

function planSession(
  progress: ProgressContextValue,
  now: Date,
  requestedId: string | null,
): SessionState {
  if (requestedId) {
    return startReviewSession(
      progress.cards.has(requestedId) ? bothCards(requestedId) : [],
    );
  }
  return startReviewSession(planSteps(progress, now));
}

function planSteps(progress: ProgressContextValue, now: Date) {
  return selectReviewSteps(
    progress.cards,
    progress.nameCards,
    progress.preferences.reviewMode,
    progress.preferences,
    now,
  );
}

export function ReviewSession() {
  const params = useSearchParams();
  const requestedId = params.get("name");
  const progress = useProgress();
  const now = useNow();
  const [session, setSession] = useState<SessionState | null>(null);
  const [practised, setPractised] = useState<ReviewTarget[]>([]);
  // A tap, a key and a swipe can all arrive before the busy state renders, so
  // the first one holds this until the screen has moved on or can be retried.
  const answering = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!busy) answering.current = false;
  });

  const active =
    session ??
    (progress.status === "ready"
      ? planSession(progress, now, requestedId)
      : null);
  const step = active ? currentStep(active) : undefined;

  const onRate = (rating: ReviewRating, answerStyle?: AnswerStyle) => {
    if (!active || step?.kind !== "recall") return;
    if (answering.current) return;
    answering.current = true;
    setBusy(true);
    setError(null);
    progress
      .review(step.nameId, rating, step.cardType, answerStyle)
      .then((result) => {
        const at = new Date();
        const nextDue = new Date(result.next.due);
        const repeat = shouldRepeatInSession(nextDue, at);
        setSession(completeRecall(active, rating, repeat));
        setPractised((prev) => [...prev, step]);
        setStatus(
          repeat
            ? "You'll see this Name again shortly."
            : `Next review ${formatDue(nextDue, at)}.`,
        );
      })
      .catch(() => setError(SAVE_ERROR))
      .finally(() => setBusy(false));
  };

  // Until an answer is seen, the plan follows progress and preferences, so a
  // sync or a mode change simply re-plans the session. Seeing one fixes it.
  const onModeChange = (reviewMode: ReviewMode) => {
    setError(null);
    setSession(null);
    progress
      .updatePreferences({ reviewMode })
      .catch(() => setError(MODE_ERROR));
  };

  if (progress.status === "loading") return <SessionLoading />;
  if (progress.status === "unavailable") return <StorageUnavailable />;
  if (!active) return <SessionLoading />;

  if (isSessionComplete(active)) {
    if (!session) return <NothingToReview requestedId={requestedId} />;
    const { reviewMode } = progress.preferences;
    const moreDue = countReviews(
      progress.cards,
      progress.nameCards,
      reviewMode,
      progress.preferences,
      now,
    );
    return (
      <SessionSummary
        session={active}
        practised={practised}
        nextDue={nextDueDate(
          cardsInMode(progress.cards, progress.nameCards, reviewMode),
        )}
        now={now}
        actions={
          <>
            {moreDue > 0 && !requestedId ? (
              <Button
                size="lg"
                block
                onClick={() => {
                  setSession(null);
                  setPractised([]);
                  setStatus("");
                }}
              >
                Review {moreDue} more
              </Button>
            ) : (
              <ButtonLink href="/" size="lg" block>
                Back to home
              </ButtonLink>
            )}
            <ButtonLink href="/progress" variant="quiet" size="lg" block>
              See your progress
            </ButtonLink>
          </>
        }
      />
    );
  }

  const name = step?.kind === "recall" ? getNameById(step.nameId) : undefined;
  if (step?.kind !== "recall" || !name) return <SessionLoading />;

  const frame = {
    label: requestedId ? "Practice" : "Review",
    step: active.completed,
    total: sessionLength(active),
    status,
    error,
    controls:
      active.completed === 0 && !requestedId ? (
        <ModePicker
          value={progress.preferences.reviewMode}
          onChange={onModeChange}
          disabled={busy}
        />
      ) : undefined,
  };
  const common = {
    name,
    frame,
    showTransliteration: progress.preferences.showTransliteration,
    preview: progress.preview(step.nameId, step.cardType),
    now,
    busy,
    onAnswer: () => setSession(active),
  };
  const key = `${active.completed}-${step.nameId}-${step.cardType}`;

  return step.cardType === "name" ? (
    <NameRecallStep
      key={key}
      {...common}
      introduced={NAMES.filter((n) => progress.cards.has(n.id))}
      answerStyle={resolveAnswerStyle(
        progress.preferences.nameAnswerStyle,
        progress.nameCards.get(step.nameId),
      )}
      onRate={onRate}
    />
  ) : (
    <RecallStep
      key={key}
      {...common}
      onRate={(rating) => onRate(rating, "reveal")}
    />
  );
}

function NothingToReview({ requestedId }: { requestedId: string | null }) {
  const progress = useProgress();
  const now = useNow();
  const requested = requestedId ? getNameById(requestedId) : undefined;

  if (requested) {
    return (
      <SessionMessage
        title={`${requested.transliteration} isn't started yet`}
        actions={
          <ButtonLink href={`/learn?name=${requested.id}`} size="lg" block>
            Learn this Name
          </ButtonLink>
        }
      >
        <p>Meet it first, then it will join your reviews.</p>
      </SessionMessage>
    );
  }

  // Only the cards this mode schedules count towards "next review". In Name
  // mode, meaning reviews may still be waiting, so say so rather than "now".
  const { reviewMode } = progress.preferences;
  const nextDue = nextDueDate(
    cardsInMode(progress.cards, progress.nameCards, reviewMode),
  );
  const meaningWaiting =
    reviewMode === "name"
      ? getDueCards(progress.cards.values(), now).length
      : 0;
  const newAvailable = selectNewNames(
    NAMES,
    progress.cards,
    remainingNewToday(progress.cards, progress.preferences, now),
  ).length;

  return (
    <SessionMessage
      title="Nothing to review right now"
      actions={
        newAvailable > 0 ? (
          <ButtonLink href="/learn" size="lg" block>
            Learn {newAvailable} new {newAvailable === 1 ? "Name" : "Names"}
          </ButtonLink>
        ) : (
          <ButtonLink href="/" size="lg" block>
            Back to home
          </ButtonLink>
        )
      }
    >
      <p>
        {meaningWaiting > 0
          ? `${meaningWaiting} meaning ${meaningWaiting === 1 ? "review is" : "reviews are"} waiting. Switch to Meaning or Mixed to do ${meaningWaiting === 1 ? "it" : "them"}.`
          : nextDue
            ? `Your next review is ${formatDue(nextDue, now)}. Reviews wait for you, so there's no need to rush.`
            : "Once you learn a Name, it will come back here for review."}
      </p>
      <div className="mt-6 text-left">
        <ModePicker
          value={progress.preferences.reviewMode}
          onChange={(reviewMode) => {
            // updatePreferences restores the previous value if saving fails.
            progress.updatePreferences({ reviewMode }).catch(() => {});
          }}
        />
      </div>
    </SessionMessage>
  );
}
