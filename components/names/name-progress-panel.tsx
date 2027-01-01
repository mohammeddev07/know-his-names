"use client";

import { StatusBadge } from "@/components/learning/status-badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/use-now";
import { useProgress } from "@/hooks/use-progress";
import { formatDue } from "@/lib/learning/dates";
import { isDue } from "@/lib/learning/progress";
import {
  getNameStatus,
  getStatus,
  needsAttention,
  type LearningStatus,
} from "@/lib/learning/status";
import type { CardState } from "@/lib/learning/types";
import { practiseHref } from "./name-menu";

/** The learner's progress with one Name and its meaning, and a way to practise. */
export function NameProgressPanel({ nameId }: { nameId: string }) {
  const progress = useProgress();
  const now = useNow();

  if (progress.status === "loading") {
    return <Skeleton className="h-[16.25rem] rounded-3xl!" />;
  }
  if (progress.status === "unavailable") {
    return (
      <Card className="p-5 text-sm text-ink-2">
        Progress can&apos;t be saved in this browser, so practice isn&apos;t
        available here.
      </Card>
    );
  }

  const meaningCard = progress.cards.get(nameId);
  const nameCard = progress.nameCards.get(nameId);
  const introduced = meaningCard !== undefined;

  return (
    <Card className="p-5 sm:p-6">
      <dl className="divide-y divide-line">
        <Side
          term="The Name"
          status={getNameStatus(nameCard, meaningCard)}
          card={nameCard}
          fallback={
            introduced
              ? "Not practised on its own yet."
              : "You haven't met this Name yet."
          }
          now={now}
        />
        <Side
          term="Its meaning"
          status={getStatus(meaningCard)}
          card={meaningCard}
          fallback="Comes after the Name."
          now={now}
        />
      </dl>
      <ButtonLink
        href={practiseHref(nameId, introduced)}
        size="lg"
        block
        className="mt-5"
      >
        {introduced ? "Practise this Name" : "Learn this Name"}
      </ButtonLink>
    </Card>
  );
}

function Side({
  term,
  status,
  card,
  fallback,
  now,
}: {
  term: string;
  status: LearningStatus;
  card: CardState | undefined;
  fallback: string;
  now: Date;
}) {
  const reps = card?.schedule.reps ?? 0;
  const detail = !card
    ? fallback
    : isDue(card, now)
      ? "Ready for review now."
      : `Next review ${formatDue(new Date(card.schedule.due), now)}.`;

  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-4 first:pt-0 last:pb-0">
      <dt className="font-medium text-ink">{term}</dt>
      <dd className="flex flex-wrap items-center justify-end gap-2">
        {needsAttention(card) && (
          <span className="inline-flex h-7 items-center rounded-full bg-danger-soft px-2.5 text-xs font-medium text-danger">
            Needs attention
          </span>
        )}
        <StatusBadge status={status} />
      </dd>
      <dd className="col-span-2 text-sm text-ink-2">
        {detail}
        {reps > 0 && ` Reviewed ${reps} ${reps === 1 ? "time" : "times"}.`}
      </dd>
    </div>
  );
}
