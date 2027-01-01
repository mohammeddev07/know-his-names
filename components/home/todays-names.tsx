import { FanStack } from "@/components/ui/fan-stack";
import type { DivineName } from "@/lib/content/names";
import { cn } from "@/lib/cn";

/** What fits side by side on a 320px phone with each Name still whole. */
const MAX_TILES = 4;

/**
 * Today's Names as a small stack, in order: those just met, then those ahead.
 * When there are too many, the ones still ahead come first.
 */
export function TodaysNames({
  met,
  ahead,
}: {
  met: readonly DivineName[];
  ahead: readonly DivineName[];
}) {
  const next = ahead.slice(0, MAX_TILES);
  const room = MAX_TILES - next.length;
  const names = [...met.slice(Math.max(0, met.length - room)), ...next];
  if (names.length === 0) return null;
  const metIds = new Set(met.map((name) => name.id));

  return (
    <section aria-labelledby="todays-names" className="mt-8">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="todays-names" className="text-base font-semibold text-ink">
          Today&apos;s Names
        </h2>
        <p className="text-sm text-ink-2 tabular-nums">
          {met.length} of {met.length + ahead.length} met
        </p>
      </div>
      <div className="mt-3">
        <FanStack
          label="Today's Names"
          items={names.map((name) => ({
            id: name.id,
            href: `/names/${name.id}`,
            label: `${name.transliteration}, ${metIds.has(name.id) ? "met today" : "still to meet"}`,
            node: <NameTile name={name} met={metIds.has(name.id)} />,
          }))}
        />
      </div>
    </section>
  );
}

function NameTile({ name, met }: { name: DivineName; met: boolean }) {
  return (
    <span
      lang="ar"
      dir="rtl"
      className={cn(
        "flex h-20 w-24 max-w-full items-center justify-center rounded-2xl border px-1 text-center text-[1.3125rem] leading-snug shadow-card sm:text-arabic-sm",
        met
          ? "border-primary/30 bg-primary-soft text-primary-soft-ink"
          : "border-line-strong bg-surface text-ink",
      )}
    >
      <span>{name.arabic}</span>
    </span>
  );
}
