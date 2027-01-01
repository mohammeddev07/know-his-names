import type {
  CardState,
  RecitationDraft,
  RecitationResult,
  ReviewEvent,
  SavedName,
  UserPreferences,
} from "@/lib/learning/types";

/** Everything the learner has, in a storage-independent shape. */
export interface ProgressSnapshot {
  cards: CardState[];
  reviews: ReviewEvent[];
  preferences: UserPreferences;
  /** When a synced preference (anything but the theme) last changed. */
  preferencesUpdatedAt: string | null;
  recitations: RecitationResult[];
  /** My list, including removed entries. */
  saved: SavedName[];
}

export interface SyncSettings {
  code: string;
  enabled: boolean;
  revision: number;
  lastSyncedAt: string | null;
  offReason?: "manual" | "import" | "deleted";
}

export interface ReviewHistoryQuery {
  cardId?: string;
  since?: Date;
}

/**
 * Application-owned persistence contract. V1 stores progress in IndexedDB;
 * a V2 cloud repository would implement the same interface.
 */
export interface ProgressRepository {
  getCardState(cardId: string): Promise<CardState | null>;
  getAllCardStates(): Promise<CardState[]>;
  saveCardState(state: CardState): Promise<void>;
  /** Saves several cards in one atomic write. */
  saveCardStates(states: readonly CardState[]): Promise<void>;
  /** Saves the card's new state and appends its review event in one atomic write. */
  saveReview(state: CardState, event: ReviewEvent): Promise<void>;
  /** Review events, oldest first. Events are append-only. */
  getReviewHistory(query?: ReviewHistoryQuery): Promise<ReviewEvent[]>;
  getPreferences(): Promise<UserPreferences>;
  savePreferences(preferences: UserPreferences): Promise<void>;
  /** Finished recitations, newest first. */
  getRecitations(): Promise<RecitationResult[]>;
  addRecitation(result: RecitationResult): Promise<void>;
  getRecitationDraft(): Promise<RecitationDraft | null>;
  saveRecitationDraft(draft: RecitationDraft | null): Promise<void>;
  /** My list, including removed entries. */
  getSaved(): Promise<SavedName[]>;
  /** Returns the entries as saved, each dated after the one it replaces. */
  putSaved(entries: readonly SavedName[]): Promise<SavedName[]>;
  getSyncSettings(): Promise<SyncSettings | null>;
  saveSyncSettings(settings: SyncSettings | null): Promise<void>;
  /**
   * Updates the sync settings only while sync is still on with this code, so
   * a sync in flight can't undo turning it off. Returns whether it applied.
   */
  patchSyncSettings(
    code: string,
    patch: Partial<Omit<SyncSettings, "code">>,
  ): Promise<boolean>;
  /**
   * Merges another device's progress in one transaction that re-reads local
   * data, so nothing saved meanwhile is lost. Returns whether anything
   * changed, or null if sync with this code was turned off meanwhile.
   */
  mergeSnapshot(
    remote: ProgressSnapshot,
    syncCode: string,
  ): Promise<boolean | null>;
  exportSnapshot(): Promise<ProgressSnapshot>;
  /**
   * Atomically replaces all progress. The progress being replaced is kept so
   * it can be restored with restoreRollback(). Turns sync off, because merging
   * would bring the replaced progress back.
   */
  replaceAll(snapshot: ProgressSnapshot): Promise<void>;
  /** When the progress kept by the last replaceAll() was saved, if any. */
  getRollbackSavedAt(): Promise<string | null>;
  /**
   * Swaps the kept progress with the current progress, so this can be undone
   * too. Turns sync off, for the same reason as replaceAll().
   */
  restoreRollback(): Promise<void>;
}

/** The browser won't let the app store data (e.g. storage disabled). */
export class StorageUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("Local storage is unavailable in this browser", { cause });
    this.name = "StorageUnavailableError";
  }
}
