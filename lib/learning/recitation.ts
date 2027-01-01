import { namesInScope } from "./sets";
import type { RecitationDraft, RecitationScope } from "./types";

/** Pure recitation logic. Reciting never changes the review schedule. */

export function startRecitation(
  scope: RecitationScope,
  now: Date,
): RecitationDraft {
  return { scope, position: 0, missed: [], startedAt: now.toISOString() };
}

export function isRecitationComplete(draft: RecitationDraft): boolean {
  return draft.position >= namesInScope(draft.scope).length;
}

/** Records the current Name as known or missed and moves to the next. */
export function markRecitation(
  draft: RecitationDraft,
  knewIt: boolean,
): RecitationDraft {
  const name = namesInScope(draft.scope)[draft.position];
  if (!name) return draft;
  return {
    ...draft,
    position: draft.position + 1,
    missed: knewIt ? draft.missed : [...draft.missed, name.id],
  };
}

export interface RecitationScore {
  total: number;
  known: number;
  /** Most Names known in a row. */
  longestRun: number;
}

export function scoreRecitation(
  scope: RecitationScope,
  missed: readonly string[],
): RecitationScore {
  const names = namesInScope(scope);
  const missedIds = new Set(missed);
  let known = 0;
  let run = 0;
  let longestRun = 0;
  for (const name of names) {
    run = missedIds.has(name.id) ? 0 : run + 1;
    if (run > 0) known += 1;
    longestRun = Math.max(longestRun, run);
  }
  return { total: names.length, known, longestRun };
}
