"use client";

import { useDeferredValue, useMemo, useRef, useState } from "react";
import { StatusGlyph } from "@/components/learning/status-badge";
import { useSaveName } from "@/components/names/use-save-name";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton, SkeletonHandoff } from "@/components/ui/skeleton";
import { useProgress } from "@/hooks/use-progress";
import { cn } from "@/lib/cn";
import { NAMES } from "@/lib/content/names";
import { matchesQuery } from "@/lib/content/search";
import {
  getNameStatus,
  LEARNING_STATUSES,
  STATUS_LABELS,
  type LearningStatus,
} from "@/lib/learning/status";
import { NameRow } from "./name-row";

type Filter = LearningStatus | "all";
const FILTERS: readonly Filter[] = ["all", ...LEARNING_STATUSES];

export function ExploreView() {
  const { cards, nameCards, saved, status: loadStatus } = useProgress();
  const saveName = useSaveName();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [searchKey, setSearchKey] = useState(0);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const deferredQuery = useDeferredValue(query);
  const ready = loadStatus === "ready";
  const loading = loadStatus === "loading";

  const statuses = useMemo(
    () =>
      new Map(
        NAMES.map(({ id }) => [
          id,
          getNameStatus(nameCards.get(id), cards.get(id)),
        ]),
      ),
    [cards, nameCards],
  );

  const counts = useMemo(() => {
    const tally = { all: NAMES.length } as Record<Filter, number>;
    for (const status of LEARNING_STATUSES) tally[status] = 0;
    for (const status of statuses.values()) tally[status] += 1;
    return tally;
  }, [statuses]);

  const visible = NAMES.filter(
    (name) =>
      (filter === "all" || statuses.get(name.id) === filter) &&
      matchesQuery(name, deferredQuery),
  );

  const showAll = () => {
    setQuery("");
    setFilter("all");
    // A fresh field is closed again, which brings the filters back.
    setSearchKey((key) => key + 1);
    // The button pressed is about to go.
    resultRef.current?.focus({ preventScroll: true });
  };

  return (
    <div>
      {/* The open field takes the row and the filters slide out beside it;
          wide screens have room for both, so there the field gives way. */}
      <div className="group flex items-center gap-2 max-lg:[&>[data-expanded=true]]:shrink-0! lg:[&>[data-expanded=true]]:shrink!">
        <SearchField
          key={searchKey}
          label="Search the Names"
          placeholder="Name, meaning or number"
          value={query}
          onChange={setQuery}
          expandable={loadStatus !== "unavailable"}
        />
        {loadStatus !== "unavailable" && (
          <div
            className={cn(
              "min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto p-1 pr-8 transition-[opacity,visibility] duration-base ease-calm",
              "[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] lg:flex-none lg:overflow-visible lg:[mask-image:none] lg:pr-1",
              "max-lg:group-has-data-[expanded=true]:invisible max-lg:group-has-data-[expanded=true]:opacity-0",
            )}
          >
            <SkeletonHandoff
              ready={ready}
              skeleton={<FiltersSkeleton />}
              label="Loading your progress"
            >
              <Filters value={filter} counts={counts} onChange={setFilter} />
            </SkeletonHandoff>
          </div>
        )}
      </div>

      <p
        ref={resultRef}
        tabIndex={-1}
        role="status"
        className="mt-4 text-sm text-ink-2 tabular-nums outline-none"
      >
        {visible.length} {visible.length === 1 ? "Name" : "Names"}
        {filter !== "all" && ` · ${STATUS_LABELS[filter]}`}
      </p>

      {visible.length > 0 ? (
        <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3">
          {visible.map((name) => (
            <NameRow
              key={name.id}
              name={name}
              status={ready ? statuses.get(name.id) : undefined}
              introduced={cards.has(name.id)}
              saved={saved.has(name.id)}
              loading={loading}
              onSavedChange={saveName}
            />
          ))}
        </ul>
      ) : (
        <div className="mt-3 rounded-3xl border border-dashed border-line-strong px-6 py-10 text-center">
          <p className="font-serif text-xl text-ink">No Names match</p>
          <p className="mx-auto mt-2 max-w-xs text-sm text-ink-2">
            {query
              ? "Try a meaning such as “mercy”, a Name such as “Rahman”, or a number."
              : "No Names have this status yet."}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-5"
            onClick={showAll}
          >
            Show all Names
          </Button>
        </div>
      )}
    </div>
  );
}

function Filters({
  value,
  counts,
  onChange,
}: {
  value: Filter;
  counts: Record<Filter, number>;
  onChange: (filter: Filter) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filter by how well you know the Name"
      className="flex w-max gap-2"
    >
      {FILTERS.map((filter) => {
        const active = value === filter;
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(filter)}
            className={cn(
              "inline-flex h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-[background-color,border-color,color,transform] duration-base ease-calm active:scale-[0.97]",
              active
                ? "border-transparent bg-ink text-bg"
                : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            {filter !== "all" && (
              <StatusGlyph status={filter} className="size-3.5" />
            )}
            {filter === "all" ? "All" : STATUS_LABELS[filter]}
            <span
              className={cn(
                "tabular-nums",
                active ? "text-bg/70" : "text-ink-3",
              )}
            >
              {counts[filter]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const FILTER_WIDTHS = ["w-[4.25rem]", "w-36", "w-28", "w-[7.5rem]", "w-24"];

function FiltersSkeleton() {
  return (
    <div className="flex w-max gap-2">
      {FILTER_WIDTHS.map((width) => (
        <Skeleton key={width} className={cn("h-11 rounded-full!", width)} />
      ))}
    </div>
  );
}
