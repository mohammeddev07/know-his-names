import { describe, expect, it } from "vitest";
import { NAMES } from "@/lib/content/names";
import {
  isRecitationComplete,
  markRecitation,
  scoreRecitation,
  startRecitation,
} from "@/lib/learning/recitation";
import {
  namesInScope,
  namesInSet,
  orderingGroups,
  parseSetNumber,
  shuffleForOrdering,
} from "@/lib/learning/sets";
import { SET_NUMBERS } from "@/lib/learning/types";

const now = new Date("2026-12-31T09:00:00.000Z");

describe("sets", () => {
  it("covers all 99 Names once, in order, eleven at a time", () => {
    const sets = SET_NUMBERS.map(namesInSet);
    expect(sets.every((names) => names.length === 11)).toBe(true);
    expect(sets.flat()).toEqual(NAMES);
  });

  it("accepts only real set numbers", () => {
    expect(parseSetNumber("9")).toBe(9);
    for (const value of ["0", "10", "1.0", "", "all"]) {
      expect(parseSetNumber(value)).toBeNull();
    }
  });

  it("splits a set into consecutive groups of six and five", () => {
    const groups = orderingGroups(3);
    expect(groups.map((g) => g.length)).toEqual([6, 5]);
    expect(groups.flat()).toEqual(namesInSet(3));
  });

  it("never starts the ordering exercise already solved", () => {
    const items = [1, 2, 3, 4];
    // This random function leaves a Fisher–Yates shuffle unchanged.
    const shuffled = shuffleForOrdering(items, () => 0.999);
    expect(shuffled).not.toEqual(items);
    expect([...shuffled].sort()).toEqual(items);
  });
});

describe("recitation", () => {
  it("walks through a set, collecting missed Names", () => {
    const names = namesInSet(2);
    let draft = startRecitation(2, now);
    names.forEach((_, i) => {
      expect(isRecitationComplete(draft)).toBe(false);
      draft = markRecitation(draft, i !== 3);
    });
    expect(isRecitationComplete(draft)).toBe(true);
    expect(draft.missed).toEqual([names[3].id]);
    expect(markRecitation(draft, false)).toBe(draft);
  });

  it("scores the count and the longest unbroken run", () => {
    const names = namesInSet(1);
    expect(scoreRecitation(1, [names[2].id, names[8].id])).toEqual({
      total: 11,
      known: 9,
      longestRun: 5,
    });
    expect(scoreRecitation("all", [])).toEqual({
      total: 99,
      known: 99,
      longestRun: 99,
    });
    expect(
      scoreRecitation(
        "all",
        namesInScope("all").map((n) => n.id),
      ),
    ).toMatchObject({ known: 0, longestRun: 0 });
  });
});
