import type { ReviewRating, ScheduleState } from "@/lib/srs/types";
import type { ThemePreference } from "@/lib/theme";

/**
 * "meaning": Arabic/transliteration → meaning.
 * "name": meaning → Arabic/transliteration.
 * Each is scheduled independently, since knowing one is not knowing the other.
 */
export const CARD_TYPES = ["meaning", "name"] as const;
export type CardType = (typeof CARD_TYPES)[number];

export const REVIEW_MODES = ["name", "meaning", "mixed"] as const;
export type ReviewMode = (typeof REVIEW_MODES)[number];

/** How a single answer was given: picked from a few, or recalled unaided. */
export const ANSWER_STYLES = ["choice", "reveal"] as const;
export type AnswerStyle = (typeof ANSWER_STYLES)[number];

/** "auto": choices while a name card is being learned, then unaided recall. */
export const NAME_ANSWER_STYLES = ["auto", ...ANSWER_STYLES] as const;
export type NameAnswerStyle = (typeof NAME_ANSWER_STYLES)[number];

export interface LearningCard {
  id: string;
  nameId: string;
  cardType: CardType;
}

export interface CardState extends LearningCard {
  introducedAt: string;
  schedule: ScheduleState;
}

/** Append-only record of a single review. */
export interface ReviewEvent {
  id: string;
  cardId: string;
  reviewedAt: string;
  rating: ReviewRating;
  previousState: ScheduleState;
  resultingState: ScheduleState;
  /** Missing on reviews saved before answer styles were recorded. */
  answerStyle?: AnswerStyle;
}

/** A recitation covers one of the nine sets, or all 99 Names. */
export const SET_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type SetNumber = (typeof SET_NUMBERS)[number];
export type RecitationScope = SetNumber | "all";

/** A finished recitation. Append-only, like review events. */
export interface RecitationResult {
  id: string;
  completedAt: string;
  scope: RecitationScope;
  total: number;
  /** Ids of the Names marked missed, in list order. */
  missed: string[];
}

export type NewRecitation = Pick<RecitationResult, "scope" | "missed">;

/** An unfinished recitation. Stays on this device. */
export interface RecitationDraft {
  scope: RecitationScope;
  /** How many Names have been marked so far. */
  position: number;
  missed: string[];
  startedAt: string;
}

/** An entry in My list. Removals are kept so that they sync. */
export interface SavedName {
  nameId: string;
  saved: boolean;
  updatedAt: string;
}

export const NEW_NAMES_PER_DAY_OPTIONS = [1, 2, 3, 5, 7] as const;
export type NewNamesPerDay = (typeof NEW_NAMES_PER_DAY_OPTIONS)[number];

export interface UserPreferences {
  newNamesPerDay: NewNamesPerDay;
  theme: ThemePreference;
  showTransliteration: boolean;
  reviewMode: ReviewMode;
  nameAnswerStyle: NameAnswerStyle;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  newNamesPerDay: 3,
  theme: "system",
  showTransliteration: true,
  reviewMode: "mixed",
  nameAnswerStyle: "auto",
};

/** Stable card identifier, e.g. "ar-rahman:meaning". */
export function cardIdFor(nameId: string, cardType: CardType = "meaning") {
  return `${nameId}:${cardType}`;
}
