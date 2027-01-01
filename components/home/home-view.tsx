"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  MeasureSwitch,
  mosaicItems,
  mosaicLabel,
  StrongSummary,
  type Measure,
} from "@/components/progress/measure";
import { Mosaic, MosaicLegend } from "@/components/progress/mosaic";
import { ButtonLink } from "@/components/ui/button";
import { DecodeText } from "@/components/ui/decode-text";
import { Card, Page } from "@/components/ui/page";
import { Skeleton, SkeletonHandoff } from "@/components/ui/skeleton";
import { starPoints } from "@/components/ui/star";
import { useNow } from "@/hooks/use-now";
import { useProgress, type ProgressContextValue } from "@/hooks/use-progress";
import { getNameOfTheDay, NAMES, type DivineName } from "@/lib/content/names";
import { formatDue, localDayKey } from "@/lib/learning/dates";
import { nextDueDate, summarizeProgress } from "@/lib/learning/progress";
import {
  cardsInMode,
  remainingNewToday,
  REVIEW_SESSION_LIMIT,
  selectNewNames,
  selectReviewSteps,
} from "@/lib/learning/session";
import { NameModeSuggestion } from "./name-mode-suggestion";
import { TodaysNames } from "./todays-names";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Shown while progress loads, so the greeting paints immediately. */
const DEFAULT_SUBLINE = "Learn the Names, a few at a time.";

const HOME_GRID =
  "grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]";
const PROGRESS_COLUMN = "lg:col-start-2 lg:row-span-2 lg:row-start-1";

/** What Home needs to know, worked out from progress once per render. */
function planHome(progress: ProgressContextValue, now: Date) {
  const { cards, nameCards, preferences, lastActivityAt } = progress;
  const { reviewMode } = preferences;
  const today = localDayKey(now);
  const due = selectReviewSteps(
    cards,
    nameCards,
    reviewMode,
    preferences,
    now,
    Infinity,
  );
  const dueNames = due.filter((t) => t.cardType === "name").length;
  const nextDue = nextDueDate(cardsInMode(cards, nameCards, reviewMode));
  return {
    summary: summarizeProgress(NAMES, cards, nameCards),
    metToday: NAMES.filter((name) => {
      const card = cards.get(name.id);
      return card && localDayKey(new Date(card.introducedAt)) === today;
    }),
    newToday: selectNewNames(
      NAMES,
      cards,
      remainingNewToday(cards, preferences, now),
    ),
    due: due.length,
    dueNames,
    dueMeanings: due.length - dueNames,
    nextDue: nextDue ? formatDue(nextDue, now) : null,
    returning:
      lastActivityAt !== null &&
      localDayKey(new Date(lastActivityAt)) !== today,
  };
}

type HomePlan = ReturnType<typeof planHome>;

function sublineFor(status: ProgressContextValue["status"], plan: HomePlan) {
  if (status === "unavailable")
    return "Progress can't be saved in this browser.";
  if (plan.summary.introduced === 0) return DEFAULT_SUBLINE;
  const welcome = plan.returning ? "Welcome back. " : "";
  if (plan.due > 0) return `${welcome}Reviews are ready.`;
  if (plan.newToday.length > 0) return `${welcome}New Names are ready.`;
  return "You're all caught up for now.";
}

export function HomeView() {
  const progress = useProgress();
  const now = useNow();
  const plan = progress.status === "loading" ? null : planHome(progress, now);

  return (
    <Page width="wide">
      <header className="mb-7">
        <h1 className="font-serif text-[2.25rem] leading-[1.05] tracking-[-0.015em] text-ink sm:text-[2.875rem]">
          <DecodeText text="Assalamu alaikum" once="greeting" />
        </h1>
        {/* Short enough for one line on a phone, so changing it moves nothing. */}
        <p className="mt-2.5 text-[1.0625rem] leading-relaxed text-ink-2">
          {plan ? sublineFor(progress.status, plan) : DEFAULT_SUBLINE}
        </p>
      </header>
      <SkeletonHandoff
        ready={plan !== null}
        skeleton={<HomeSkeleton />}
        label="Loading your progress"
      >
        {plan && <HomeContent plan={plan} now={now} />}
      </SkeletonHandoff>
    </Page>
  );
}

function HomeContent({ plan, now }: { plan: HomePlan; now: Date }) {
  const { status, reviewsToday } = useProgress();
  const { summary, metToday, newToday, due } = plan;
  const available = status === "ready";
  const firstVisit = summary.introduced === 0;
  const todayParts = [
    metToday.length > 0 && `met ${plural(metToday.length, "new Name")}`,
    reviewsToday > 0 && `completed ${plural(reviewsToday, "review")}`,
  ].filter(Boolean);

  return (
    <div className={HOME_GRID}>
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        {available ? (
          <>
            <NextStep plan={plan} />
            {due > 0 && newToday.length > 0 && (
              <ButtonLink
                href="/learn"
                variant="secondary"
                size="lg"
                block
                className="mt-3"
              >
                Learn {plural(newToday.length, "new Name")}
              </ButtonLink>
            )}
            {!firstVisit && <NameModeSuggestion now={now} />}
            <TodaysNames met={metToday} ahead={newToday} />
            {todayParts.length > 0 && (
              <p className="mt-4 text-sm text-ink-2">
                Today you {todayParts.join(" and ")}.
              </p>
            )}
          </>
        ) : (
          <ButtonLink href="/explore" size="lg" block>
            Explore the Names
          </ButtonLink>
        )}
        {(!firstVisit || !available) && <PracticeLink />}
        {firstVisit && available && <HowItWorks />}
      </div>

      <div className={PROGRESS_COLUMN}>
        <ProgressCard plan={plan} />
      </div>

      <div className="lg:col-start-1 lg:row-start-2">
        <NameOfTheDay name={getNameOfTheDay(now)} />
      </div>
    </div>
  );
}

function ProgressCard({ plan }: { plan: HomePlan }) {
  const { cards, nameCards } = useProgress();
  const [measure, setMeasure] = useState<Measure>("names");
  const { summary } = plan;

  return (
    <Card as="section" className="p-5 sm:p-6">
      <ProgressCardHeading />
      <div className="mt-2">
        <StrongSummary summary={summary} />
        <p className="text-sm text-ink-2">
          {summary.introduced} of {summary.total} Names introduced
        </p>
      </div>
      <div className="mt-5">
        <MeasureSwitch value={measure} onChange={setMeasure} />
      </div>
      <Mosaic
        className="mt-5"
        items={mosaicItems(measure, cards, nameCards)}
        label={mosaicLabel(measure, summary[measure])}
      />
      <MosaicLegend counts={summary[measure].counts} className="mt-5" />
    </Card>
  );
}

function ProgressCardHeading() {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 className="text-base font-semibold text-ink">Your progress</h2>
      <Link
        href="/progress"
        className="-my-2 -mr-2 inline-flex h-11 items-center rounded-xl px-2 text-sm font-medium text-primary-soft-ink underline-offset-4 hover:underline"
      >
        See details
      </Link>
    </div>
  );
}

const HERO_STAR_OUTER = starPoints(200, 2);
const HERO_STAR_INNER = starPoints(200, 38);

/** What a review will ask for, the Names before their meanings. */
function describeDue({ due, dueNames, dueMeanings }: HomePlan) {
  const parts = [
    dueNames > 0 && plural(dueNames, "Name"),
    dueMeanings > 0 && plural(dueMeanings, "meaning"),
  ].filter(Boolean);
  const limit =
    due > REVIEW_SESSION_LIMIT
      ? ` Up to ${REVIEW_SESSION_LIMIT} at a time.`
      : "";
  return `Recall ${parts.join(", then ")}.${limit}`;
}

function NextStep({ plan }: { plan: HomePlan }) {
  const { summary, due, newToday, nextDue } = plan;
  const firstVisit = summary.introduced === 0;
  const allIntroduced = summary.introduced === summary.total;
  const count = newToday.length;

  let title: string;
  let body: string;
  let action: { href: string; label: string };

  if (due > 0) {
    title = `${plural(due, "review")} ready`;
    body = describeDue(plan);
    action = { href: "/review", label: "Start review" };
  } else if (count > 0) {
    title = firstVisit
      ? `Begin with ${plural(count, "Name")}`
      : `Learn ${plural(count, "new Name")}`;
    body = "Meet each Name and recall it, then learn its meaning.";
    action = {
      href: "/learn",
      label: firstVisit ? "Start learning" : "Continue learning",
    };
  } else if (allIntroduced) {
    title = "All caught up";
    body = nextDue
      ? `You've met all 99 Names. Your next review is ${nextDue}.`
      : "You've met all 99 Names.";
    action = { href: "/explore", label: "Explore the Names" };
  } else {
    title = "Today's Names are learned";
    body = nextDue
      ? `Your next review is ${nextDue}. New Names will be ready tomorrow.`
      : "New Names will be ready tomorrow.";
    action = { href: "/explore", label: "Explore the Names" };
  }

  return (
    <section
      aria-labelledby="next-step-title"
      className="relative isolate overflow-hidden rounded-[1.75rem] bg-hero p-6 text-hero-ink shadow-raised sm:p-8"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -top-20 -right-24 -z-10 size-56 text-hero-motif opacity-20 sm:-top-16 sm:-right-16 sm:size-64"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      >
        <polygon points={HERO_STAR_OUTER} />
        <polygon points={HERO_STAR_INNER} />
      </svg>
      <h2
        id="next-step-title"
        tabIndex={-1}
        className="max-w-[18ch] font-serif text-[2rem] leading-[1.08] tracking-[-0.01em] outline-none sm:text-[2.375rem]"
      >
        {title}
      </h2>
      <p className="mt-2.5 max-w-[34ch] text-[0.9375rem] leading-relaxed text-hero-ink-2">
        {body}
      </p>
      <ButtonLink
        href={action.href}
        variant="hero"
        size="lg"
        block
        className="mt-7"
      >
        {action.label}
      </ButtonLink>
      {!allIntroduced && due === 0 && count === 0 && (
        <Link
          href="/learn?more=1"
          className="mt-2 flex h-11 items-center justify-center rounded-xl text-sm font-medium text-hero-ink-2 underline-offset-4 hover:text-hero-ink hover:underline"
        >
          Learn more today
        </Link>
      )}
    </section>
  );
}

function PracticeLink() {
  return (
    <Link
      href="/practice"
      className="group mt-4 flex min-h-11 items-center gap-1 rounded-xl text-sm font-medium text-primary-soft-ink underline-offset-4 hover:underline"
    >
      Practise a set, or recite from memory
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 transition-transform duration-base group-hover:translate-x-0.5"
      />
    </Link>
  );
}

const HOW_IT_WORKS = [
  ["Meet a Name", "See it in Arabic, with its transliteration and meaning."],
  ["Recall the Name first", "From its meaning, bring the Name to mind."],
  ["Then its meaning", "From the Name, remember what it means."],
  [
    "Review at the right time",
    "What you find hard comes back sooner. What you know well comes back later.",
  ],
];

function HowItWorks() {
  return (
    <section
      aria-labelledby="how-it-works"
      className="mt-8 rounded-3xl border border-line bg-surface p-6 shadow-card"
    >
      <h2 id="how-it-works" className="font-serif text-xl text-ink">
        How it works
      </h2>
      <ol className="mt-4 space-y-4">
        {HOW_IT_WORKS.map(([title, text], i) => (
          <li key={title} className="flex gap-4">
            <span
              aria-hidden="true"
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gold-soft text-sm font-semibold text-gold-ink"
            >
              {i + 1}
            </span>
            <div>
              <p className="font-medium text-ink">{title}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-ink-2">
                {text}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-5 border-t border-line pt-4 text-sm text-ink-2">
        No account needed. Your progress is saved on this device.
      </p>
    </section>
  );
}

function NameOfTheDay({ name }: { name: DivineName }) {
  return (
    <Link
      href={`/names/${name.id}`}
      className="group block rounded-3xl border border-line bg-surface p-5 shadow-card transition-colors duration-base hover:border-line-strong sm:p-6"
    >
      <span className="flex items-center justify-between text-base font-semibold text-ink">
        Name of the day
        <ChevronRight
          aria-hidden="true"
          className="size-4 text-ink-3 transition-transform duration-base group-hover:translate-x-0.5"
        />
      </span>
      <span className="mt-3 flex items-end justify-between gap-4">
        <span className="min-w-0">
          <span className="block font-serif text-lg text-ink italic">
            {name.transliteration}
          </span>
          <span className="block text-sm text-ink-2">{name.shortMeaning}</span>
        </span>
        <span lang="ar" dir="rtl" className="shrink-0 text-arabic-md text-ink">
          {name.arabic}
        </span>
      </span>
    </Link>
  );
}

/** Takes the same space as the content it stands in for. */
function HomeSkeleton() {
  return (
    <div className={HOME_GRID}>
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <Skeleton className="h-[14.25rem] rounded-[1.75rem] sm:h-[15.75rem]" />
        <Skeleton className="mt-8 h-6 w-32 rounded-xl" />
        <Skeleton className="mt-3 h-20 w-56 rounded-2xl" />
      </div>
      <Card className={`p-5 sm:p-6 ${PROGRESS_COLUMN}`}>
        <Skeleton className="h-6 w-32 rounded-xl" />
        <Skeleton className="mt-3 h-10 w-60 max-w-full rounded-xl" />
        <Skeleton className="mt-2 h-5 w-44 rounded-xl" />
        <Skeleton className="mt-5 h-[3.25rem] rounded-2xl" />
        <Skeleton className="mt-5 aspect-[11/9] w-full rounded-2xl" />
        <Skeleton className="mt-5 h-12 rounded-xl" />
      </Card>
    </div>
  );
}
