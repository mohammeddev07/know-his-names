import { Checkmark } from "@/components/ui/checkmark";
import { DecodeText } from "@/components/ui/decode-text";
import { formatDue } from "@/lib/learning/dates";
import type { ReviewTarget, SessionState } from "@/lib/learning/session";
import type { CardType } from "@/lib/learning/types";
import { REVIEW_RATINGS } from "@/lib/srs/types";
import type { ReactNode } from "react";
import { RATING_META } from "./rating-controls";
import { SessionMessage } from "./session-states";

interface SessionSummaryProps {
  session: SessionState;
  /** Every card answered, in order. Repeats are counted once. */
  practised: readonly ReviewTarget[];
  nextDue: Date | null;
  now: Date;
  actions: ReactNode;
}

function describe(session: SessionState, practised: readonly ReviewTarget[]) {
  const learned = session.introduced.length;
  if (learned === 1)
    return "You met 1 new Name, and practised recalling it and its meaning.";
  if (learned > 1)
    return `You met ${learned} new Names, and practised recalling each one and its meaning.`;

  const count = (type: CardType) =>
    new Set(practised.filter((t) => t.cardType === type).map((t) => t.nameId))
      .size;
  const names = count("name");
  const meanings = count("meaning");
  const parts = [
    names > 0 && `${names} ${names === 1 ? "Name" : "Names"}`,
    meanings > 0 && `${meanings} ${meanings === 1 ? "meaning" : "meanings"}`,
  ].filter(Boolean);
  return `You practised recalling ${parts.join(" and ")}.`;
}

export function SessionSummary({
  session,
  practised,
  nextDue,
  now,
  actions,
}: SessionSummaryProps) {
  return (
    <SessionMessage
      title={<DecodeText text="Session complete" />}
      icon={<Checkmark size={56} />}
      actions={actions}
    >
      <p>{describe(session, practised)}</p>
      <dl className="mt-8 grid grid-cols-4 overflow-hidden rounded-2xl border border-line bg-surface text-center shadow-card">
        {REVIEW_RATINGS.map((rating) => (
          <div key={rating} className="border-line px-2 py-3 not-last:border-r">
            <dt className="flex items-center justify-center gap-1.5 text-xs text-ink-2">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${RATING_META[rating].dot}`}
              />
              {RATING_META[rating].label}
            </dt>
            <dd className="mt-1 font-serif text-2xl text-ink tabular-nums">
              {session.ratings[rating]}
            </dd>
          </div>
        ))}
      </dl>
      {nextDue && (
        <p className="mt-6 text-sm">
          Your next review is {formatDue(nextDue, now)}.
        </p>
      )}
    </SessionMessage>
  );
}
