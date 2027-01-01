"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { NameDisplay } from "@/components/learning/name-display";
import { Ornament } from "@/components/learning/ornament";
import { ButtonLink, buttonStyles } from "@/components/ui/button";
import { DepthCarousel } from "@/components/ui/depth-carousel";
import { Page } from "@/components/ui/page";
import { useProgress } from "@/hooks/use-progress";
import { cn } from "@/lib/cn";
import { NAMES, type DivineName } from "@/lib/content/names";
import { namesInSet } from "@/lib/learning/sets";
import { SET_NUMBERS, type SetNumber } from "@/lib/learning/types";
import { HashLink } from "./hash-link";
import { NotSavedNote } from "./notes";
import { OrderExercise } from "./order-exercise";
import {
  nextNumber,
  rangeOf,
  reciteHref,
  SCHEDULE_NOTE,
  unfinished,
} from "./practice-utils";

/**
 * The ordering exercise lives in the address's hash: it survives a refresh
 * and the Back button, and stays on a page that is already saved offline.
 */
const ORDER_PARTS: Record<string, 0 | 1> = { "#order": 0, "#order-2": 1 };

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

const useHash = () =>
  useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => "",
  );

export function SetView({ set }: { set: SetNumber }) {
  const hash = useHash();
  const part = ORDER_PARTS[hash];
  const title = useRef<HTMLHeadingElement>(null);
  const previousHash = useRef(hash);

  // Moving between the set and its exercises replaces the page's content.
  useEffect(() => {
    if (previousHash.current === hash) return;
    previousHash.current = hash;
    window.scrollTo?.(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [hash]);

  return (
    <Page>
      <header className="mb-6">
        {part === undefined ? (
          <Link href="/practice" className={backClass}>
            <ArrowLeft aria-hidden="true" className="size-4" />
            Practice
          </Link>
        ) : (
          <HashLink href="#set" className={backClass}>
            <ArrowLeft aria-hidden="true" className="size-4" />
            Names {rangeOf(set)}
          </HashLink>
        )}
        <h1
          ref={title}
          tabIndex={-1}
          className="mt-3 font-serif text-[2rem] leading-[1.1] tracking-[-0.01em] text-ink outline-none sm:text-[2.5rem]"
        >
          {part === undefined ? `Names ${rangeOf(set)}` : "Put in order"}
        </h1>
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-2">
          Set {set} of {SET_NUMBERS.length}
          {part !== undefined && `, part ${part + 1} of 2`}
        </p>
      </header>
      {part === undefined ? (
        <SetOverview set={set} />
      ) : (
        <OrderExercise key={part} set={set} part={part} />
      )}
    </Page>
  );
}

const backClass =
  "-ml-3 inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-2 transition-colors duration-base hover:bg-surface-2 hover:text-ink";

function SetOverview({ set }: { set: SetNumber }) {
  const { status, recitationDraft } = useProgress();
  const [index, setIndex] = useState(0);
  const draft = unfinished(recitationDraft);
  const resume = draft?.scope === set ? draft : null;

  return (
    <>
      <DepthCarousel
        items={namesInSet(set)}
        getKey={(name) => name.id}
        getLabel={(name) =>
          `${name.order} of ${NAMES.length}, ${name.transliteration}`
        }
        label={`Names ${rangeOf(set)}`}
        index={index}
        onIndexChange={setIndex}
        renderItem={(name) => <NameCard name={name} />}
      />

      <div className="mx-auto mt-8 flex max-w-sm flex-col gap-3">
        <ButtonLink href={reciteHref(set)} size="lg" block>
          {resume ? `Resume at Name ${nextNumber(resume)}` : "Recite this set"}
        </ButtonLink>
        <HashLink
          href="#order"
          className={buttonStyles({
            variant: "secondary",
            size: "lg",
            block: true,
          })}
        >
          Put in order
        </HashLink>
        <p className="text-center text-sm leading-relaxed text-ink-2">
          {SCHEDULE_NOTE}
        </p>
      </div>

      {status === "unavailable" && <NotSavedNote className="mt-6" />}

      <nav
        aria-label="Neighbouring sets"
        className="mt-12 grid grid-cols-2 gap-3"
      >
        <SetNavLink
          set={SET_NUMBERS.find((n) => n === set - 1)}
          direction="previous"
        />
        <SetNavLink
          set={SET_NUMBERS.find((n) => n === set + 1)}
          direction="next"
        />
      </nav>
    </>
  );
}

function NameCard({ name }: { name: DivineName }) {
  return (
    <div className="flex min-h-72 flex-1 flex-col items-center justify-center rounded-[2rem] border border-line bg-surface px-4 py-7 text-center shadow-card">
      <p className="text-sm text-ink-3 tabular-nums">{name.order}</p>
      <NameDisplay name={name} size="lg" className="mt-2" />
      <Ornament className="my-4" />
      <p className="font-serif text-xl leading-snug text-balance text-ink">
        {name.shortMeaning}
      </p>
    </div>
  );
}

function SetNavLink({
  set,
  direction,
}: {
  set: SetNumber | undefined;
  direction: "previous" | "next";
}) {
  if (!set) return <span />;
  const next = direction === "next";
  return (
    <Link
      href={`/practice/${set}`}
      className={cn(
        "flex min-h-16 flex-col justify-center rounded-2xl border border-line bg-surface px-4 py-3 transition-colors duration-base hover:border-line-strong",
        next && "items-end text-right",
      )}
    >
      <span className="flex items-center gap-1 text-xs text-ink-3">
        {!next && <ArrowLeft aria-hidden="true" className="size-3.5" />}
        {next ? "Next set" : "Previous set"}
        {next && <ArrowRight aria-hidden="true" className="size-3.5" />}
      </span>
      <span className="mt-0.5 font-medium text-ink tabular-nums">
        Names {rangeOf(set)}
      </span>
    </Link>
  );
}
