import { NAMES, type DivineName } from "@/lib/content/names";
import { SET_NUMBERS, type RecitationScope, type SetNumber } from "./types";

/** Nine sets of eleven, in list order: 1–11, 12–22, … 89–99. */
export const SET_SIZE = 11;

export function parseSetNumber(value: string): SetNumber | null {
  return SET_NUMBERS.find((n) => String(n) === value) ?? null;
}

export function namesInSet(set: SetNumber): DivineName[] {
  return NAMES.slice((set - 1) * SET_SIZE, set * SET_SIZE);
}

export function namesInScope(scope: RecitationScope): readonly DivineName[] {
  return scope === "all" ? NAMES : namesInSet(scope);
}

/** The groups of six and five that the ordering exercise uses. */
export function orderingGroups(set: SetNumber): DivineName[][] {
  const names = namesInSet(set);
  return [names.slice(0, 6), names.slice(6)];
}

/** Shuffled, and never already in the right order. */
export function shuffleForOrdering<T>(
  items: readonly T[],
  random: () => number = Math.random,
): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  if (result.length > 1 && result.every((item, i) => item === items[i])) {
    result.push(result.shift()!);
  }
  return result;
}
