"use client";

import { Odometer } from "@/components/ui/odometer";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { NAMES } from "@/lib/content/names";
import type {
  CardsByName,
  Mastery,
  ProgressSummary,
} from "@/lib/learning/progress";
import { getNameStatus, getStatus } from "@/lib/learning/status";
import type { MosaicItem } from "./mosaic";

/** Which side of a Name is being measured. Names are always the default. */
export type Measure = "names" | "meanings";

const MEASURE_OPTIONS = [
  { value: "names", label: "Names" },
  { value: "meanings", label: "Meanings" },
] as const satisfies readonly { value: Measure; label: string }[];

export function MeasureSwitch({
  value,
  onChange,
}: {
  value: Measure;
  onChange: (measure: Measure) => void;
}) {
  return (
    <SegmentedControl<Measure>
      legend="Show progress for"
      hideLegend
      options={MEASURE_OPTIONS}
      value={value}
      onChange={onChange}
    />
  );
}

export function mosaicItems(
  measure: Measure,
  cards: CardsByName,
  nameCards: CardsByName,
): MosaicItem[] {
  return NAMES.map(({ id, order, transliteration }) => ({
    id,
    order,
    label: transliteration,
    status:
      measure === "names"
        ? getNameStatus(nameCards.get(id), cards.get(id))
        : getStatus(cards.get(id)),
  }));
}

export function mosaicLabel(measure: Measure, { counts }: Mastery): string {
  return `${measure === "names" ? "Names" : "Meanings"}: ${counts.strong} strong, ${counts.reviewing} reviewing, ${counts.learning} learning, ${counts["not-started"]} not started.`;
}

const STRONG_COUNT = "font-serif text-[1.625rem] text-ink sm:text-[2rem]";

/** "24 Names · 18 meanings strong": both sides at a glance, the Names first. */
export function StrongSummary({ summary }: { summary: ProgressSummary }) {
  const names = summary.names.counts.strong;
  const meanings = summary.meanings.counts.strong;
  return (
    <p className="text-sm text-ink-2 sm:text-[0.9375rem]">
      <Odometer value={names} className={STRONG_COUNT} />{" "}
      {names === 1 ? "Name" : "Names"} <span aria-hidden="true">·</span>{" "}
      <Odometer value={meanings} className={STRONG_COUNT} />{" "}
      {meanings === 1 ? "meaning" : "meanings"} strong
    </p>
  );
}
