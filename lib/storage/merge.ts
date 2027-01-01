import {
  DEFAULT_PREFERENCES,
  type CardState,
  type ReviewEvent,
  type SavedName,
  type UserPreferences,
} from "@/lib/learning/types";
import type { ProgressSnapshot } from "./progress-repository";

/**
 * Combines the progress of two devices. The result is the same whichever side
 * starts and however often it runs, so devices always converge. The one
 * exception is the theme, which belongs to the device and is kept from `local`.
 */
export function mergeSnapshots(
  local: ProgressSnapshot,
  remote: ProgressSnapshot,
): ProgressSnapshot {
  const preferences = newerPreferences(local, remote);
  return {
    cards: mergeBy(local.cards, remote.cards, (card) => card.id, mergeCard),
    reviews: mergeBy(
      local.reviews,
      remote.reviews,
      (review) => review.id,
      larger,
    ).sort(byReview),
    recitations: mergeBy(
      local.recitations,
      remote.recitations,
      (result) => result.id,
      larger,
    ),
    saved: mergeBy(
      local.saved,
      remote.saved,
      (entry) => entry.nameId,
      newerSaved,
    ),
    preferences: {
      ...preferences.preferences,
      theme: local.preferences.theme,
    },
    preferencesUpdatedAt: preferences.preferencesUpdatedAt,
  };
}

function mergeBy<T>(
  local: readonly T[],
  remote: readonly T[],
  keyOf: (item: T) => string,
  combine: (a: T, b: T) => T,
): T[] {
  const merged = new Map(local.map((item) => [keyOf(item), item]));
  for (const item of remote) {
    const existing = merged.get(keyOf(item));
    merged.set(keyOf(item), existing ? combine(existing, item) : item);
  }
  return [...merged.values()];
}

/** JSON with sorted keys, so equal records always compare as equal. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );
}

/** An arbitrary but consistent choice between two versions of a record. */
function larger<T>(a: T, b: T): T {
  return canonical(a) >= canonical(b) ? a : b;
}

/** Later review wins, then more repetitions. Both reviews stay in the history. */
function mergeCard(a: CardState, b: CardState): CardState {
  const introducedAt =
    a.introducedAt < b.introducedAt ? a.introducedAt : b.introducedAt;
  const aReview = a.schedule.lastReview ?? "";
  const bReview = b.schedule.lastReview ?? "";
  let schedule = larger(a.schedule, b.schedule);
  if (aReview !== bReview) {
    schedule = aReview > bReview ? a.schedule : b.schedule;
  } else if (a.schedule.reps !== b.schedule.reps) {
    schedule = a.schedule.reps > b.schedule.reps ? a.schedule : b.schedule;
  }
  return { ...a, introducedAt, schedule };
}

function newerSaved(a: SavedName, b: SavedName): SavedName {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return larger(a, b);
}

type Preferences = Pick<
  ProgressSnapshot,
  "preferences" | "preferencesUpdatedAt"
>;

function newerPreferences(a: Preferences, b: Preferences): Preferences {
  const aTime = a.preferencesUpdatedAt ?? "";
  const bTime = b.preferencesUpdatedAt ?? "";
  if (aTime !== bTime) return aTime > bTime ? a : b;
  // Neither is dated, so they predate sync: a learner's choice beats defaults.
  const aDefault = !sharedPreferencesDiffer(a.preferences, DEFAULT_PREFERENCES);
  const bDefault = !sharedPreferencesDiffer(b.preferences, DEFAULT_PREFERENCES);
  if (aDefault !== bDefault) return aDefault ? b : a;
  const shared = ({ preferences }: Preferences) =>
    canonical({ ...preferences, theme: null });
  return shared(a) >= shared(b) ? a : b;
}

/** Whether any preference that syncs differs (the theme does not sync). */
export function sharedPreferencesDiffer(
  a: UserPreferences,
  b: UserPreferences,
): boolean {
  return canonical({ ...a, theme: null }) !== canonical({ ...b, theme: null });
}

function byReview(a: ReviewEvent, b: ReviewEvent) {
  if (a.reviewedAt !== b.reviewedAt)
    return a.reviewedAt < b.reviewedAt ? -1 : 1;
  return a.id < b.id ? -1 : 1;
}
