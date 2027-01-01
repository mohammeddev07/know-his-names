import type { DivineName } from "@/lib/content/names";
import type { ReviewRating } from "@/lib/srs/types";
import { countIntroducedOn, getDueCards, type CardsByName } from "./progress";
import { localDayKey } from "./dates";
import type {
  AnswerStyle,
  CardState,
  CardType,
  NameAnswerStyle,
  ReviewMode,
  UserPreferences,
} from "./types";

/**
 * Pure learning-session logic. Components render a SessionState and call
 * these functions; they never decide ordering or scheduling themselves.
 */

export type SessionStep =
  | { kind: "introduce"; nameId: string }
  | { kind: "recall"; nameId: string; cardType: CardType };

/** One card to review: which Name, and which direction of it. */
export interface ReviewTarget {
  nameId: string;
  cardType: CardType;
}

export type SessionMode = "learn" | "review";

export interface SessionState {
  mode: SessionMode;
  queue: SessionStep[];
  completed: number;
  introduced: string[];
  recalled: string[];
  ratings: Record<ReviewRating, number>;
}

/** Keeps sessions short and focused. */
export const REVIEW_SESSION_LIMIT = 20;

/**
 * A card whose next review falls within this window is shown again before the
 * session ends, so a forgotten Name is practised until it is recalled.
 */
export const LEARN_AHEAD_MS = 20 * 60_000;

const emptyRatings = (): Record<ReviewRating, number> => ({
  again: 0,
  hard: 0,
  good: 0,
  easy: 0,
});

/** Names not yet introduced, in list order. */
export function selectNewNames(
  names: readonly DivineName[],
  cards: CardsByName,
  limit: number,
): DivineName[] {
  if (limit <= 0) return [];
  return names.filter((name) => !cards.has(name.id)).slice(0, limit);
}

/** How many new Names the daily limit still allows today. */
export function remainingNewToday(
  cards: CardsByName,
  preferences: UserPreferences,
  now: Date,
): number {
  const learnedToday = countIntroducedOn(cards.values(), localDayKey(now));
  return Math.max(0, preferences.newNamesPerDay - learnedToday);
}

/**
 * Names first, meanings second. Each Name is introduced, then recalled from
 * its meaning after the next introduction, so the first retrieval is soon but
 * not immediate; the meanings follow once every Name has been recalled:
 * meet A, meet B, Name A, meet C, Name B, Name C, meanings A, B, C.
 */
export function startLearnSession(nameIds: readonly string[]): SessionState {
  const recall = (nameId: string, cardType: CardType): SessionStep => ({
    kind: "recall",
    nameId,
    cardType,
  });
  const queue: SessionStep[] = [];
  nameIds.forEach((nameId, i) => {
    queue.push({ kind: "introduce", nameId });
    if (i > 0) queue.push(recall(nameIds[i - 1], "name"));
  });
  const last = nameIds.at(-1);
  if (last) queue.push(recall(last, "name"));
  queue.push(...nameIds.map((nameId) => recall(nameId, "meaning")));
  return {
    mode: "learn",
    queue,
    completed: 0,
    introduced: [],
    recalled: [],
    ratings: emptyRatings(),
  };
}

export function startReviewSession(
  targets: readonly ReviewTarget[],
): SessionState {
  return {
    mode: "review",
    queue: targets.map(({ nameId, cardType }) => ({
      kind: "recall",
      nameId,
      cardType,
    })),
    completed: 0,
    introduced: [],
    recalled: [],
    ratings: emptyRatings(),
  };
}

/**
 * How many more Names from the backlog (met for their meaning before Name
 * practice existed) may start Name practice today. Names met in Learn get both
 * cards at once and have their own limit, so learning never blocks the backlog.
 */
export function remainingBacklogToday(
  cards: CardsByName,
  nameCards: CardsByName,
  preferences: UserPreferences,
  now: Date,
): number {
  const fromBacklog = [...nameCards.values()].filter((nameCard) => {
    const meaning = cards.get(nameCard.nameId);
    return meaning && meaning.introducedAt < nameCard.introducedAt;
  });
  const startedToday = countIntroducedOn(fromBacklog, localDayKey(now));
  return Math.max(0, preferences.newNamesPerDay - startedToday);
}

/**
 * Cards for a review session in the chosen mode: due Names, then due meanings,
 * most overdue first within each. In "name" and "mixed" modes, Names without a
 * name card follow (it is created by the first answer). Places are reserved
 * for them, so a long queue of due cards can't hold them back for ever.
 */
export function selectReviewSteps(
  cards: CardsByName,
  nameCards: CardsByName,
  mode: ReviewMode,
  preferences: UserPreferences,
  now: Date,
  limit = REVIEW_SESSION_LIMIT,
): ReviewTarget[] {
  const dueTargets = (pool: CardsByName) =>
    getDueCards(pool.values(), now).map(
      ({ nameId, cardType }): ReviewTarget => ({ nameId, cardType }),
    );
  const due = [
    ...(mode === "meaning" ? [] : dueTargets(nameCards)),
    ...(mode === "name" ? [] : dueTargets(cards)),
  ];
  const backlog =
    mode === "meaning"
      ? []
      : [...cards.keys()]
          .filter((nameId) => !nameCards.has(nameId))
          .slice(
            0,
            Math.min(
              limit,
              remainingBacklogToday(cards, nameCards, preferences, now),
            ),
          )
          .map((nameId): ReviewTarget => ({ nameId, cardType: "name" }));
  return [...due.slice(0, limit - backlog.length), ...backlog];
}

/** Everything a review in this mode would work through today, without the session limit. */
export function countReviews(
  cards: CardsByName,
  nameCards: CardsByName,
  mode: ReviewMode,
  preferences: UserPreferences,
  now: Date,
): number {
  return selectReviewSteps(cards, nameCards, mode, preferences, now, Infinity)
    .length;
}

/** The cards a review mode schedules. */
export function cardsInMode(
  cards: CardsByName,
  nameCards: CardsByName,
  mode: ReviewMode,
): CardState[] {
  return [
    ...(mode === "meaning" ? [] : nameCards.values()),
    ...(mode === "name" ? [] : cards.values()),
  ];
}

/** Whether this answer offers choices or asks for unaided recall. */
export function resolveAnswerStyle(
  preference: NameAnswerStyle,
  nameCard: CardState | undefined,
): AnswerStyle {
  if (preference !== "auto") return preference;
  return nameCard?.schedule.phase === "review" ? "reveal" : "choice";
}

/** Practises one Name both ways, the Name first. */
export function bothCards(nameId: string): ReviewTarget[] {
  return [
    { nameId, cardType: "name" },
    { nameId, cardType: "meaning" },
  ];
}

export function currentStep(state: SessionState): SessionStep | undefined {
  return state.queue[0];
}

export function isSessionComplete(state: SessionState): boolean {
  return state.queue.length === 0;
}

export function completeIntroduction(state: SessionState): SessionState {
  const [step, ...rest] = state.queue;
  if (step?.kind !== "introduce") return state;
  return {
    ...state,
    queue: rest,
    completed: state.completed + 1,
    introduced: [...state.introduced, step.nameId],
  };
}

export function shouldRepeatInSession(nextDue: Date, now: Date): boolean {
  return nextDue.getTime() - now.getTime() <= LEARN_AHEAD_MS;
}

/**
 * In Learn, only a forgotten or hard card comes round again. One answered well
 * returns in a later review, which keeps the first session short.
 */
export function shouldRepeatInLearn(
  rating: ReviewRating,
  nextDue: Date,
  now: Date,
): boolean {
  return (
    (rating === "again" || rating === "hard") &&
    shouldRepeatInSession(nextDue, now)
  );
}

export function completeRecall(
  state: SessionState,
  rating: ReviewRating,
  repeat: boolean,
): SessionState {
  const [step, ...rest] = state.queue;
  if (step?.kind !== "recall") return state;
  return {
    ...state,
    queue: repeat ? [...rest, step] : rest,
    completed: state.completed + 1,
    recalled: state.recalled.includes(step.nameId)
      ? state.recalled
      : [...state.recalled, step.nameId],
    ratings: { ...state.ratings, [rating]: state.ratings[rating] + 1 },
  };
}

/** Steps shown so far plus steps remaining, for the progress indicator. */
export function sessionLength(state: SessionState): number {
  return state.completed + state.queue.length;
}
