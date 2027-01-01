"use client";

import { Bookmark, ChevronRight, ListOrdered } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { StatusGlyph } from "@/components/learning/status-badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, Page, PageHeader, Section } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { useProgress, type ProgressContextValue } from "@/hooks/use-progress";
import { cn } from "@/lib/cn";
import { scoreRecitation } from "@/lib/learning/recitation";
import { namesInSet } from "@/lib/learning/sets";
import { getNameStatus } from "@/lib/learning/status";
import {
  SET_NUMBERS,
  type RecitationResult,
  type SetNumber,
} from "@/lib/learning/types";
import { NotSavedNote } from "./notes";
import {
  nextNumber,
  rangeOf,
  reciteHref,
  SCHEDULE_NOTE,
  scopeLabel,
  scopeTitle,
  suggestScope,
  unfinished,
} from "./practice-utils";

const RECENT_RESULTS = 5;

const rowClass =
  "group flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card transition-colors duration-base hover:border-line-strong";

export function PracticeView() {
  const progress = useProgress();
  const { status, saved, recitations } = progress;
  const ready = status === "ready";

  return (
    <Page width="wide">
      <PageHeader
        title="Practice"
        description={`Learn the Names by heart, in order. ${SCHEDULE_NOTE}`}
      />

      {status === "unavailable" && <NotSavedNote className="mb-6" />}

      {status === "loading" ? (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading your practice
          </span>
          <Skeleton className="h-60 rounded-[1.75rem]" />
        </div>
      ) : (
        <NextPractice progress={progress} />
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <PracticeLink
          href={reciteHref("all")}
          icon={<ListOrdered aria-hidden="true" className="size-5" />}
          title="Recite all 99"
          detail="From the first Name to the last"
        />
        <PracticeLink
          href="/practice/list"
          icon={<Bookmark aria-hidden="true" className="size-5" />}
          title="My list"
          detail={
            ready
              ? `${saved.size} ${saved.size === 1 ? "Name" : "Names"}`
              : "Names you've saved"
          }
        />
      </div>

      <Section
        title="Sets"
        description="Nine sets of eleven Names. Begin with any of them."
      >
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SET_NUMBERS.map((set) => (
            <li key={set}>
              <SetLink set={set} progress={progress} />
            </li>
          ))}
        </ul>
      </Section>

      {ready && recitations.length > 0 && (
        <Section title="Recent recitations">
          <Card>
            <ul className="divide-y divide-line">
              {recitations.slice(0, RECENT_RESULTS).map((result) => (
                <ResultRow key={result.id} result={result} />
              ))}
            </ul>
          </Card>
        </Section>
      )}
    </Page>
  );
}

/** The one thing to do next: finish a recitation, or begin a fitting one. */
function NextPractice({ progress }: { progress: ProgressContextValue }) {
  const draft = unfinished(progress.recitationDraft);
  const scope = draft?.scope ?? suggestScope(progress.cards);

  return (
    <section
      aria-labelledby="next-practice"
      className="rounded-[1.75rem] bg-hero p-6 text-hero-ink shadow-raised sm:p-8"
    >
      <h2
        id="next-practice"
        className="font-serif text-[2rem] leading-[1.08] tracking-[-0.01em] sm:text-[2.375rem]"
      >
        {draft ? "Continue your recitation" : `Recite ${scopeLabel(scope)}`}
      </h2>
      <p className="mt-2.5 max-w-[40ch] text-[0.9375rem] leading-relaxed text-hero-ink-2">
        {draft
          ? `${scopeTitle(scope)}. You stopped before Name ${nextNumber(draft)}.`
          : "Say each Name from memory, then reveal it to check."}
      </p>
      <ButtonLink
        href={reciteHref(scope)}
        variant="hero"
        size="lg"
        block
        className="mt-7 sm:max-w-sm"
      >
        {draft ? "Resume recitation" : "Start reciting"}
      </ButtonLink>
    </section>
  );
}

function PracticeLink({
  href,
  icon,
  title,
  detail,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <Link href={href} className={rowClass}>
      <span className="text-primary-soft-ink">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-ink">{title}</span>
        <span className="block text-sm text-ink-2 tabular-nums">{detail}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 text-ink-3" />
    </Link>
  );
}

function SetLink({
  set,
  progress: { status, cards, nameCards },
}: {
  set: SetNumber;
  progress: ProgressContextValue;
}) {
  const ready = status === "ready";
  const statuses = namesInSet(set).map((name) => ({
    id: name.id,
    status: getNameStatus(nameCards.get(name.id), cards.get(name.id)),
  }));
  const count = (wanted: string) =>
    statuses.filter((entry) => entry.status === wanted).length;
  const learning = count("learning");
  const known = [
    count("reviewing") > 0 && `${count("reviewing")} reviewing`,
    count("strong") > 0 && `${count("strong")} strong`,
  ].filter(Boolean);
  const detail =
    known.length > 0
      ? known.join(", ")
      : learning > 0
        ? `${learning} being learned`
        : "Not started";

  return (
    <Link href={`/practice/${set}`} className={rowClass}>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-medium text-ink tabular-nums">
            <span className="sr-only">Set {set},</span> Names {rangeOf(set)}
          </span>
          {ready && (
            <span className="text-sm text-ink-2 tabular-nums">{detail}</span>
          )}
        </span>
        <span aria-hidden="true" className="mt-2 flex gap-1">
          {statuses.map((entry) => {
            const shown = ready ? entry.status : "not-started";
            return (
              <StatusGlyph
                key={entry.id}
                status={shown}
                className={cn(
                  "size-3.5",
                  shown === "not-started" && "text-ink-3/60",
                  shown === "learning" && "text-gold",
                  (shown === "reviewing" || shown === "strong") &&
                    "text-primary",
                )}
              />
            );
          })}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-3" />
    </Link>
  );
}

function ResultRow({ result }: { result: RecitationResult }) {
  const { known, total } = scoreRecitation(result.scope, result.missed);
  return (
    <li className="flex items-center justify-between gap-4 px-5 py-3.5">
      <span>
        <span className="block font-medium text-ink tabular-nums">
          {scopeTitle(result.scope)}
        </span>
        <time
          dateTime={result.completedAt}
          className="block text-sm text-ink-2"
        >
          {new Date(result.completedAt).toLocaleDateString("en", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </time>
      </span>
      <span className="text-sm text-ink-2 tabular-nums">
        {known} of {total}
      </span>
    </li>
  );
}
