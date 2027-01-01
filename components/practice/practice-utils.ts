import type { CardsByName } from "@/lib/learning/progress";
import { isRecitationComplete } from "@/lib/learning/recitation";
import { namesInScope, namesInSet, parseSetNumber } from "@/lib/learning/sets";
import {
  SET_NUMBERS,
  type RecitationDraft,
  type RecitationScope,
} from "@/lib/learning/types";

/** Said on every practice page, in the same words. */
export const SCHEDULE_NOTE =
  "Practise as often as you like. It doesn't change when your reviews are due.";

export const NOT_SAVED_NOTE =
  "You can still practise here, but this browser isn't allowing the app to store data, so nothing will be saved.";

/** "12–22", as numbered in the list. */
export function rangeOf(scope: RecitationScope): string {
  const names = namesInScope(scope);
  return `${names[0].order}–${names[names.length - 1].order}`;
}

/** For use within a sentence. */
export function scopeLabel(scope: RecitationScope): string {
  return scope === "all" ? "all 99 Names" : `Names ${rangeOf(scope)}`;
}

/** For use on its own, or to begin a sentence. */
export function scopeTitle(scope: RecitationScope): string {
  return scope === "all" ? "All 99 Names" : scopeLabel(scope);
}

export function reciteHref(scope: RecitationScope): string {
  return scope === "all"
    ? "/practice/recite?scope=all"
    : `/practice/recite?set=${scope}`;
}

export function parseScope(params: {
  get(name: string): string | null;
}): RecitationScope | null {
  if (params.get("scope") === "all") return "all";
  return parseSetNumber(params.get("set") ?? "");
}

/** A recitation worth resuming: at least one Name marked, and some left. */
export function unfinished(
  draft: RecitationDraft | null,
): RecitationDraft | null {
  return draft && draft.position > 0 && !isRecitationComplete(draft)
    ? draft
    : null;
}

/** The number, in the full list, of the next Name to recite. */
export function nextNumber(draft: RecitationDraft): number {
  return namesInScope(draft.scope)[draft.position].order;
}

/** Takes back the last mark, whichever it was. */
export function undoMark(draft: RecitationDraft): RecitationDraft {
  const last = namesInScope(draft.scope)[draft.position - 1];
  if (!last) return draft;
  return {
    ...draft,
    position: draft.position - 1,
    missed: draft.missed.filter((id) => id !== last.id),
  };
}

/**
 * All 99 once every Name has been met. Until then, the furthest set of which
 * the learner has met at least half, or the first set.
 */
export function suggestScope(met: CardsByName): RecitationScope {
  const metIn = (scope: RecitationScope) =>
    namesInScope(scope).filter((name) => met.has(name.id)).length;
  if (metIn("all") === namesInScope("all").length) return "all";
  return (
    SET_NUMBERS.findLast((set) => metIn(set) * 2 >= namesInSet(set).length) ?? 1
  );
}
