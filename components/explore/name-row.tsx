"use client";

import { Bookmark, BookmarkX } from "lucide-react";
import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { StatusGlyph } from "@/components/learning/status-badge";
import { NameMenu } from "@/components/names/name-menu";
import { SwipeRow } from "@/components/ui/swipe-row";
import { cn } from "@/lib/cn";
import type { DivineName } from "@/lib/content/names";
import { STATUS_LABELS, type LearningStatus } from "@/lib/learning/status";

interface NameRowProps {
  name: DivineName;
  /** Undefined until progress has loaded, and when it can't be saved. */
  status?: LearningStatus;
  introduced: boolean;
  saved: boolean;
  loading: boolean;
  onSavedChange: (name: DivineName, saved: boolean) => void;
}

/**
 * One Name in the list. Memoised, because typing in the search re-renders the
 * list; the link and the menu sit side by side, never one inside the other.
 */
export const NameRow = memo(function NameRow({
  name,
  status,
  introduced,
  saved,
  loading,
  onSavedChange,
}: NameRowProps) {
  const ref = useRef<HTMLLIElement>(null);
  const swipeable = useSwipeable(ref, status !== undefined);

  const row = (
    <div className="flex min-h-[4.75rem] items-center rounded-2xl border border-line bg-surface pr-1 shadow-card transition-[border-color] duration-base hover:border-line-strong">
      <Link
        href={`/names/${name.id}`}
        className="flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-2xl py-3 pr-1 pl-3 transition-colors duration-base hover:bg-surface-2/40 sm:gap-4 sm:pl-4"
      >
        <span className="w-6 shrink-0 text-center text-xs text-ink-3 tabular-nums sm:text-sm">
          {String(name.order).padStart(2, "0")}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium text-ink">{name.transliteration}</span>
            {status && <RowStatus status={status} />}
            {saved && (
              <span className="inline-flex text-gold-ink" title="In My list">
                <Bookmark
                  aria-hidden="true"
                  fill="currentColor"
                  className="size-3.5"
                />
                <span className="sr-only">In My list</span>
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-sm leading-snug text-ink-2">
            {name.shortMeaning}
          </span>
        </span>
        <span
          lang="ar"
          dir="rtl"
          className="max-w-[42%] shrink-0 text-right text-arabic-sm leading-snug text-ink"
        >
          {name.arabic}
        </span>
      </Link>
      {status ? (
        <NameMenu
          name={name}
          introduced={introduced}
          saved={saved}
          onSavedChange={onSavedChange}
          withOpen
        />
      ) : (
        loading && <span aria-hidden="true" className="size-11 shrink-0" />
      )}
    </div>
  );

  return (
    <li ref={ref}>
      {swipeable ? (
        <SwipeRow
          action={{
            label: saved ? "Remove" : "Save",
            icon: saved ? (
              <BookmarkX aria-hidden="true" className="size-5" />
            ) : (
              <Bookmark aria-hidden="true" className="size-5" />
            ),
            tone: saved ? "danger" : "primary",
            onAction: () => onSavedChange(name, !saved),
          }}
        >
          {row}
        </SwipeRow>
      ) : (
        row
      )}
    </li>
  );
});

function RowStatus({ status }: { status: LearningStatus }) {
  return (
    <span
      title={STATUS_LABELS[status]}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs",
        status === "not-started" && "text-ink-3",
        status === "learning" && "text-gold-ink",
        (status === "reviewing" || status === "strong") &&
          "text-primary-soft-ink",
      )}
    >
      <StatusGlyph status={status} className="size-3.5" />
      <span className="sr-only sm:not-sr-only">{STATUS_LABELS[status]}</span>
    </span>
  );
}

/**
 * Drag handling is costly to mount 99 times, so a row gets it only on touch
 * screens and only once it is about to come into view.
 */
function useSwipeable(
  ref: React.RefObject<HTMLLIElement | null>,
  enabled: boolean,
) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!enabled || near || !ref.current) return;
    if (typeof IntersectionObserver === "undefined") return;
    if (!window.matchMedia?.("(any-pointer: coarse)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setNear(true),
      { rootMargin: "300px 0px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, enabled, near]);
  return enabled && near;
}
