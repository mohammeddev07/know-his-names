"use client";

import { useEffect, useRef, useState } from "react";
import { SessionMessage } from "@/components/learning/session-states";
import { Button, ButtonLink } from "@/components/ui/button";
import { Checkmark } from "@/components/ui/checkmark";
import { Odometer } from "@/components/ui/odometer";
import { useProgress } from "@/hooks/use-progress";
import { getNameById } from "@/lib/content/names";
import { scoreRecitation } from "@/lib/learning/recitation";
import type { RecitationScope } from "@/lib/learning/types";
import { scopeTitle } from "./practice-utils";

export type ResultSave = "saving" | "saved" | "failed" | "unavailable";

interface ReciteResultProps {
  scope: RecitationScope;
  missed: readonly string[];
  save: ResultSave;
  onRetry: () => void;
  onAgain: () => void;
}

export function ReciteResult({
  scope,
  missed,
  save,
  onRetry,
  onAgain,
}: ReciteResultProps) {
  const { known, total, longestRun } = scoreRecitation(scope, missed);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo?.(0, 0);
    ref.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label="Recitation result"
      className="outline-none"
    >
      <SessionMessage
        exitHref="/practice"
        title="Recitation complete"
        icon={<Checkmark size={56} />}
        actions={
          <>
            {save === "failed" ? (
              <Button key="retry" size="lg" block onClick={onRetry}>
                Save the result again
              </Button>
            ) : (
              <Button
                key="again"
                size="lg"
                block
                disabled={save === "saving"}
                onClick={(event) => {
                  // The second half of a double click on the button it
                  // replaces would throw this result away unseen.
                  if (event.detail > 1) return;
                  onAgain();
                }}
              >
                Recite again
              </Button>
            )}
            <ButtonLink href="/practice" variant="quiet" size="lg" block>
              Back to practice
            </ButtonLink>
          </>
        }
      >
        <p>{scopeTitle(scope)}</p>
        <p className="mt-5 flex items-baseline justify-center gap-2 text-lg">
          <span className="font-serif text-[3.5rem] leading-none text-ink tabular-nums">
            <Odometer value={known} />
          </span>{" "}
          of {total} recalled
        </p>
        {longestRun > 0 && (
          <p className="mt-3 tabular-nums">
            {longestRun === total
              ? "Every Name, without a break."
              : `Longest run: ${longestRun} ${longestRun === 1 ? "Name" : "Names in a row"}.`}
          </p>
        )}
        {save === "failed" && (
          <p role="alert" className="mt-5 font-medium text-danger">
            This result wasn&apos;t saved. Please try again before you leave.
          </p>
        )}
        {save === "unavailable" && (
          <p className="mt-5">
            This result isn&apos;t kept, because this browser isn&apos;t
            allowing the app to store data.
          </p>
        )}
        {missed.length > 0 && (
          <MissedNames ids={missed} canSave={save !== "unavailable"} />
        )}
      </SessionMessage>
    </div>
  );
}

function MissedNames({
  ids,
  canSave,
}: {
  ids: readonly string[];
  canSave: boolean;
}) {
  const { saved, setSaved } = useProgress();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">(
    "idle",
  );
  const unsaved = ids.filter((id) => !saved.has(id));
  const done = state === "done" || unsaved.length === 0;

  const saveAll = () => {
    if (done || state === "busy") return;
    setState("busy");
    setSaved(unsaved, true).then(
      () => setState("done"),
      () => setState("failed"),
    );
  };

  return (
    <section aria-labelledby="missed-names" className="mt-8 text-left">
      <h2 id="missed-names" className="text-base font-semibold text-ink">
        {ids.length === 1 ? "The Name" : `The ${ids.length} Names`} to return to
      </h2>
      <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
        {ids.map((id) => {
          const name = getNameById(id);
          return (
            name && (
              <li key={id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="w-6 shrink-0 text-center text-sm text-ink-3 tabular-nums">
                  {name.order}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">
                    {name.transliteration}
                  </span>
                  <span className="block text-sm leading-snug">
                    {name.shortMeaning}
                  </span>
                </span>
                <span
                  lang="ar"
                  dir="rtl"
                  className="max-w-[42%] shrink-0 text-arabic-sm text-ink"
                >
                  {name.arabic}
                </span>
              </li>
            )
          );
        })}
      </ul>
      {canSave && (
        <>
          {/* Stays focusable when done, so keyboard focus isn't lost. */}
          <Button
            variant="secondary"
            block
            aria-disabled={done || state === "busy"}
            onClick={saveAll}
            className="mt-3"
          >
            {done
              ? "Saved in My list"
              : ids.length === 1
                ? "Save to My list"
                : "Save all to My list"}
          </Button>
          <p
            role="status"
            className={
              state === "failed"
                ? "mt-2 text-center text-sm font-medium text-danger"
                : "sr-only"
            }
          >
            {state === "failed" && "That wasn't saved. Please try again."}
            {state === "done" && "Saved in My list."}
          </p>
        </>
      )}
    </section>
  );
}
