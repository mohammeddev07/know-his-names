"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Odometer } from "@/components/ui/odometer";
import { Card, Page, PageHeader, Section } from "@/components/ui/page";
import { Skeleton, SkeletonHandoff } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/use-now";
import { useProgress } from "@/hooks/use-progress";
import { NAMES } from "@/lib/content/names";
import {
  reviewForecast,
  reviewsByDay,
  summarizeProgress,
} from "@/lib/learning/progress";
import { countReviews } from "@/lib/learning/session";
import { needsAttention } from "@/lib/learning/status";
import type { ReviewEvent } from "@/lib/learning/types";
import { ConsistencyStrip, ForecastBars } from "./activity";
import {
  MeasureSwitch,
  mosaicItems,
  mosaicLabel,
  StrongSummary,
  type Measure,
} from "./measure";
import { Mosaic, MosaicLegend } from "./mosaic";

const CONSISTENCY_DAYS = 14;
const FORECAST_DAYS = 7;
const OVERVIEW_GRID = "grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]";

export function ProgressView() {
  const { status } = useProgress();
  const ready = status !== "loading";

  return (
    <Page width="wide">
      <PageHeader
        title="Your journey"
        description="Each Name you meet takes its place in the pattern below."
      />
      <SkeletonHandoff
        ready={ready}
        skeleton={<ProgressSkeleton />}
        label="Loading your progress"
      >
        {ready && <ProgressContent />}
      </SkeletonHandoff>
    </Page>
  );
}

/** Every review so far, both card types. Null until it has loaded. */
function useHistory(): ReviewEvent[] | null {
  const { status, loadHistory, reviewsToday } = useProgress();
  const [history, setHistory] = useState<ReviewEvent[] | null>(null);

  useEffect(() => {
    if (status !== "ready") return;
    let active = true;
    loadHistory()
      .then((events) => active && setHistory(events))
      .catch(() => active && setHistory([]));
    return () => {
      active = false;
    };
  }, [status, loadHistory, reviewsToday]);

  // Without storage there is no history to wait for.
  return status === "unavailable" ? [] : history;
}

function ProgressContent() {
  const { cards, nameCards, preferences, reviewsToday, status } = useProgress();
  const now = useNow();
  const history = useHistory();
  const [measure, setMeasure] = useState<Measure>("names");

  const summary = summarizeProgress(NAMES, cards, nameCards);
  const dueNow = countReviews(
    cards,
    nameCards,
    preferences.reviewMode,
    preferences,
    now,
  );
  const measured = measure === "names" ? nameCards : cards;
  const attentionNames = NAMES.filter((name) =>
    needsAttention(measured.get(name.id)),
  );
  const forecast = reviewForecast(
    [...nameCards.values(), ...cards.values()],
    FORECAST_DAYS,
    now,
  );
  const recent = history ? reviewsByDay(history, CONSISTENCY_DAYS, now) : null;
  const activeDays = recent?.filter((d) => d.count > 0).length ?? 0;

  return (
    <>
      <div className={OVERVIEW_GRID}>
        <Card className="p-5 sm:p-7">
          <StrongSummary summary={summary} />
          <p className="text-sm text-ink-2">
            {summary.introduced} of {summary.total} Names introduced
          </p>
          <div className="mt-5">
            <MeasureSwitch value={measure} onChange={setMeasure} />
          </div>
          <Mosaic
            className="mt-5"
            items={mosaicItems(measure, cards, nameCards)}
            label={mosaicLabel(measure, summary[measure])}
          />
          <MosaicLegend counts={summary[measure].counts} className="mt-5" />
          {summary.introduced === 0 && status === "ready" && (
            <ButtonLink href="/learn" size="lg" block className="mt-6">
              Start learning
            </ButtonLink>
          )}
          {dueNow > 0 && (
            <ButtonLink href="/review" size="lg" block className="mt-6">
              Start review
            </ButtonLink>
          )}
        </Card>

        <div className="min-w-0">
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="Ready to review" value={dueNow} />
            <Stat
              label={
                measure === "names"
                  ? "Names needing attention"
                  : "Meanings needing attention"
              }
              value={summary[measure].attention}
            />
            <Stat label="Reviews today" value={reviewsToday} />
            <Stat
              label="Reviews completed"
              value={history ? history.length : null}
            />
          </dl>
          <Section
            title={
              measure === "names"
                ? "Names needing attention"
                : "Meanings needing attention"
            }
            className="lg:mt-7"
            description="Recently forgotten. They will come back more often."
          >
            {attentionNames.length > 0 ? (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {attentionNames.map((name) => (
                  <li key={name.id}>
                    <Link
                      href={`/names/${name.id}`}
                      className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-2 transition-colors duration-base hover:border-line-strong"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">
                          {name.transliteration}
                        </span>
                        <span className="block truncate text-sm text-ink-2">
                          {name.shortMeaning}
                        </span>
                      </span>
                      <span
                        lang="ar"
                        dir="rtl"
                        className="shrink-0 text-arabic-sm text-ink"
                      >
                        {name.arabic}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-dashed border-line-strong px-5 py-6 text-sm text-ink-2">
                Nothing needs extra attention right now.
              </p>
            )}
          </Section>
        </div>
      </div>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section
          title="Recent consistency"
          description={
            recent
              ? `You studied on ${activeDays} of the last ${CONSISTENCY_DAYS} days.`
              : "Looking back over your recent days."
          }
        >
          <Card className="p-5">
            {recent ? (
              <ConsistencyStrip days={recent} />
            ) : (
              <Skeleton className="aspect-[7/2] rounded-lg sm:aspect-[14/1]" />
            )}
            <p className="mt-4 text-sm text-ink-2">
              Missed a day? That&apos;s fine. Reviews simply wait for you.
            </p>
          </Card>
        </Section>

        <Section
          title="Coming up"
          description="Name and meaning reviews due over the next week."
        >
          <Card className="p-5">
            <ForecastBars days={forecast} />
          </Card>
        </Section>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col justify-between gap-1.5 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="font-serif text-[2rem] leading-none text-ink tabular-nums">
        {value === null ? "–" : <Odometer value={value} />}
      </dd>
    </div>
  );
}

/** Takes the same space as the overview it stands in for. */
function ProgressSkeleton() {
  return (
    <div className={OVERVIEW_GRID}>
      <Card className="p-5 sm:p-7">
        <Skeleton className="h-10 w-60 max-w-full rounded-xl" />
        <Skeleton className="mt-2 h-5 w-44 rounded-xl" />
        <Skeleton className="mt-5 h-[3.25rem] rounded-2xl" />
        <Skeleton className="mt-5 aspect-[11/9] w-full rounded-2xl" />
        <Skeleton className="mt-5 h-12 rounded-xl" />
      </Card>
      <div className="grid grid-cols-2 gap-3 self-start">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[6.25rem] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
