"use client";

import { Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink, buttonStyles } from "@/components/ui/button";
import { Checkmark } from "@/components/ui/checkmark";
import { ReorderList } from "@/components/ui/reorder-list";
import { useProgress } from "@/hooks/use-progress";
import { cn } from "@/lib/cn";
import type { DivineName } from "@/lib/content/names";
import { orderingGroups, shuffleForOrdering } from "@/lib/learning/sets";
import type { SetNumber } from "@/lib/learning/types";
import { HashLink } from "./hash-link";
import { reciteHref, SCHEDULE_NOTE } from "./practice-utils";

type Phase = "arranging" | "checked" | "solved" | "answer";

/**
 * Consecutive Names from a set, to put back in order. Mounted only once the
 * address's hash is known, so the shuffle never runs on the server.
 */
export function OrderExercise({ set, part }: { set: SetNumber; part: 0 | 1 }) {
  const { preferences } = useProgress();
  const group = orderingGroups(set)[part];
  const [names, setNames] = useState(() => shuffleForOrdering(group));
  const [phase, setPhase] = useState<Phase>("arranging");
  const introRef = useRef<HTMLParagraphElement>(null);
  const nextRef = useRef<HTMLDivElement>(null);
  const wasFinished = useRef(false);
  const finished = phase === "solved" || phase === "answer";
  const isRight = (name: DivineName, index: number) =>
    name.id === group[index].id;
  const right = names.filter(isRight).length;

  // The buttons that led here are gone, so move focus to the next step.
  useEffect(() => {
    if (wasFinished.current === finished) return;
    wasFinished.current = finished;
    if (finished) {
      nextRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    } else {
      introRef.current?.focus();
    }
  }, [finished]);

  const check = () => setPhase(names.every(isRight) ? "solved" : "checked");

  const status = {
    arranging: "",
    checked: `${right} of ${group.length} ${right === 1 ? "is" : "are"} in the right place. Move the others, then check again.`,
    solved: "That's the right order.",
    answer: "This is the right order.",
  }[phase];

  return (
    <div>
      <p
        ref={introRef}
        tabIndex={-1}
        className="mb-5 text-[0.9375rem] leading-relaxed text-ink-2 outline-none"
      >
        Arrange Names {group[0].order}–{group[group.length - 1].order}, with the
        earliest at the top. Drag a Name by its handle, or use the arrows.
      </p>

      <ReorderList
        items={names}
        getKey={(name) => name.id}
        getLabel={(name) => name.transliteration}
        disabled={finished}
        onReorder={(next) => {
          setNames(next);
          // Earlier marks describe places the Names may have left.
          setPhase("arranging");
        }}
        renderItem={(name, index) => (
          <OrderRow
            name={name}
            // Only beside a Name known to belong there, so that no one learns
            // a Name with the wrong number.
            number={
              finished || (phase === "checked" && isRight(name, index))
                ? name.order
                : null
            }
            showTransliteration={preferences.showTransliteration || finished}
            mark={
              phase === "checked" || phase === "solved"
                ? isRight(name, index)
                : null
            }
          />
        )}
      />

      <div className="mt-6 flex min-h-12 items-center justify-center gap-3 text-center">
        {phase === "solved" && <Checkmark size={40} />}
        <p
          role="status"
          className={cn(
            "text-[0.9375rem] text-ink-2",
            finished && "font-serif text-xl text-ink",
          )}
        >
          {status}
        </p>
      </div>

      <div ref={nextRef} className="mx-auto mt-4 flex max-w-sm flex-col gap-3">
        {finished ? (
          <>
            {part === 0 ? (
              <HashLink
                href="#order-2"
                className={buttonStyles({ size: "lg", block: true })}
              >
                Continue to the next Names
              </HashLink>
            ) : (
              <ButtonLink href={reciteHref(set)} size="lg" block>
                Recite this set
              </ButtonLink>
            )}
            <Button
              key="again"
              variant="secondary"
              size="lg"
              block
              onClick={(event) => {
                // The second half of a double click on "Show the answer".
                if (event.detail > 1) return;
                setNames(shuffleForOrdering(group));
                setPhase("arranging");
              }}
            >
              Shuffle and try again
            </Button>
          </>
        ) : (
          <>
            <Button size="lg" block onClick={check}>
              Check order
            </Button>
            {/* Kept in place while fixing, so the page doesn't jump. */}
            <Button
              key="answer"
              variant="quiet"
              size="lg"
              block
              onClick={() => {
                setNames(group);
                setPhase("answer");
              }}
            >
              Show the answer
            </Button>
          </>
        )}
        <p className="text-center text-sm leading-relaxed text-ink-2">
          {SCHEDULE_NOTE}
        </p>
      </div>
    </div>
  );
}

function OrderRow({
  name,
  number,
  showTransliteration,
  mark,
}: {
  name: DivineName;
  number: number | null;
  showTransliteration: boolean;
  mark: boolean | null;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-6 shrink-0 text-center text-sm text-ink-3 tabular-nums">
        {number}
      </span>
      <span className="min-w-0 flex-1">
        <span
          lang="ar"
          dir="rtl"
          className="block text-left text-arabic-sm text-ink"
        >
          {name.arabic}
        </span>
        <span
          className={cn(
            showTransliteration
              ? "block font-serif text-base leading-snug text-ink-2 italic"
              : "sr-only",
          )}
        >
          {name.transliteration}
        </span>
        {mark !== null && (
          <span
            className={cn(
              "mt-1 flex items-center gap-1 text-xs font-medium",
              mark ? "text-success" : "text-danger",
            )}
          >
            {mark ? (
              <Check aria-hidden="true" className="size-3.5" />
            ) : (
              <X aria-hidden="true" className="size-3.5" />
            )}
            {mark ? "Right place" : "Not here"}
          </span>
        )}
      </span>
    </div>
  );
}
