"use client";

import { createContext, useContext } from "react";
import type { CardsByName } from "@/lib/learning/progress";
import type {
  AnswerStyle,
  CardType,
  NewRecitation,
  RecitationDraft,
  RecitationResult,
  ReviewEvent,
  SavedName,
  UserPreferences,
} from "@/lib/learning/types";
import type {
  RatingPreview,
  ReviewRating,
  ReviewResult,
} from "@/lib/srs/types";
import type {
  ProgressRepository,
  ProgressSnapshot,
} from "@/lib/storage/progress-repository";

export type ProgressStatus = "loading" | "ready" | "unavailable";

/** Everything the UI knows about the learner, and the only way it changes it. */
export interface ProgressContextValue {
  status: ProgressStatus;
  /** Meaning cards (Name → meaning), one per introduced Name. */
  cards: CardsByName;
  /** Name cards (meaning → Name): the main measure of progress. */
  nameCards: CardsByName;
  preferences: UserPreferences;
  reviewsToday: number;
  lastActivityAt: string | null;
  /** My list, without removed entries. */
  saved: ReadonlyMap<string, SavedName>;
  /** Finished recitations, newest first. */
  recitations: readonly RecitationResult[];
  recitationDraft: RecitationDraft | null;
  /** Meets a Name: its name and meaning cards are created together. */
  introduce(nameId: string): Promise<void>;
  review(
    nameId: string,
    rating: ReviewRating,
    cardType?: CardType,
    answerStyle?: AnswerStyle,
  ): Promise<ReviewResult>;
  preview(nameId: string, cardType?: CardType): RatingPreview | null;
  updatePreferences(patch: Partial<UserPreferences>): Promise<void>;
  /** Adds Names to My list, or removes them. */
  setSaved(nameIds: readonly string[], saved: boolean): Promise<void>;
  /** Saves a finished recitation and clears the unfinished one. */
  recordRecitation(result: NewRecitation): Promise<void>;
  saveRecitationDraft(draft: RecitationDraft | null): Promise<void>;
  loadHistory(): Promise<ReviewEvent[]>;
  exportSnapshot(): Promise<ProgressSnapshot>;
  /** Replaces all progress, keeping the previous progress for undo. */
  replaceProgress(snapshot: ProgressSnapshot): Promise<void>;
  getRollbackSavedAt(): Promise<string | null>;
  restoreRollback(): Promise<void>;
  /** Goes up whenever synced progress is saved on this device. */
  changeCount: number;
  sync: SyncStorage;
}

/** What the sync client needs from storage. Only hooks/use-sync uses it. */
export type SyncStorage = Pick<
  ProgressRepository,
  | "getSyncSettings"
  | "saveSyncSettings"
  | "patchSyncSettings"
  | "exportSnapshot"
  | "mergeSnapshot"
>;

export const ProgressContext = createContext<ProgressContextValue | null>(null);

export function useProgress(): ProgressContextValue {
  const value = useContext(ProgressContext);
  if (!value) {
    throw new Error("useProgress must be used inside ProgressProvider");
  }
  return value;
}
