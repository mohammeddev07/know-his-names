"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ProgressContext,
  type ProgressContextValue,
  type ProgressStatus,
  type SyncStorage,
} from "@/hooks/use-progress";
import { getNameById } from "@/lib/content/names";
import { createId } from "@/lib/id";
import { startOfLocalDay } from "@/lib/learning/dates";
import { scoreRecitation } from "@/lib/learning/recitation";
import {
  cardIdFor,
  DEFAULT_PREFERENCES,
  type AnswerStyle,
  type CardState,
  type CardType,
  type NewRecitation,
  type RecitationDraft,
  type RecitationResult,
  type SavedName,
  type UserPreferences,
} from "@/lib/learning/types";
import { FsrsReviewScheduler } from "@/lib/srs/scheduler";
import type { ReviewRating, ReviewResult } from "@/lib/srs/types";
import { IndexedDbProgressRepository } from "@/lib/storage/indexeddb-progress-repository";
import type {
  ProgressRepository,
  ProgressSnapshot,
} from "@/lib/storage/progress-repository";
import { applyTheme, readStoredTheme } from "@/lib/theme";

const SYNC_CHANNEL = "khn-progress";

interface State {
  status: ProgressStatus;
  cards: Map<string, CardState>;
  nameCards: Map<string, CardState>;
  preferences: UserPreferences;
  reviewsToday: number;
  lastActivityAt: string | null;
  saved: Map<string, SavedName>;
  recitations: RecitationResult[];
  recitationDraft: RecitationDraft | null;
}

const mapKey = (cardType: CardType) =>
  cardType === "name" ? "nameCards" : "cards";

function latestActivity(cards: Iterable<CardState>): string | null {
  let latest: string | null = null;
  for (const card of cards) {
    for (const time of [card.introducedAt, card.schedule.lastReview]) {
      if (time && (!latest || time > latest)) latest = time;
    }
  }
  return latest;
}

/**
 * Cards by Name, one map per card type. Cards for Names missing from the
 * current content stay stored but are not shown.
 */
function splitByType(cards: CardState[]) {
  const meaning = new Map<string, CardState>();
  const name = new Map<string, CardState>();
  for (const card of cards) {
    if (!getNameById(card.nameId)) continue;
    (card.cardType === "name" ? name : meaning).set(card.nameId, card);
  }
  return { cards: meaning, nameCards: name };
}

const savedById = (entries: SavedName[]) =>
  new Map(
    entries
      .filter((entry) => entry.saved && getNameById(entry.nameId))
      .map((entry) => [entry.nameId, entry]),
  );

async function readState(repo: ProgressRepository): Promise<State> {
  const [cards, preferences, today, saved, recitations, recitationDraft] =
    await Promise.all([
      repo.getAllCardStates(),
      repo.getPreferences(),
      repo.getReviewHistory({ since: startOfLocalDay(new Date()) }),
      repo.getSaved(),
      repo.getRecitations(),
      repo.getRecitationDraft(),
    ]);
  return {
    status: "ready",
    ...splitByType(cards),
    preferences,
    reviewsToday: today.length,
    lastActivityAt: latestActivity(cards),
    saved: savedById(saved),
    recitations,
    recitationDraft,
  };
}

/** Asks the browser not to evict progress under storage pressure. Best effort. */
function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {});
}

/**
 * Owns the learner's progress for the UI. Components read it through
 * useProgress(); persistence goes through the repository and scheduling
 * through the ReviewScheduler, never directly from components.
 */
export function ProgressProvider({
  children,
  repository,
}: {
  children: ReactNode;
  repository?: ProgressRepository;
}) {
  const [{ repo, scheduler }] = useState(() => {
    const repo = repository ?? new IndexedDbProgressRepository();
    return { repo, scheduler: new FsrsReviewScheduler(repo) };
  });
  const [state, setState] = useState<State>(() => ({
    status: "loading",
    cards: new Map(),
    nameCards: new Map(),
    preferences: { ...DEFAULT_PREFERENCES, theme: readStoredThemeSafely() },
    reviewsToday: 0,
    lastActivityAt: null,
    saved: new Map(),
    recitations: [],
    recitationDraft: null,
  }));
  const [changeCount, setChangeCount] = useState(0);
  const channel = useRef<BroadcastChannel | null>(null);
  // Counts changes to the state, so that a slow read never replaces them.
  const edits = useRef(0);
  // Preferences show before they are saved, so a read meanwhile is out of date.
  const savingPreferences = useRef(0);

  const edit = useCallback((change: (prev: State) => State) => {
    edits.current += 1;
    setState(change);
  }, []);

  /** Shows what is stored, reading again if something changed meanwhile. */
  const load = useCallback(async () => {
    for (;;) {
      const before = edits.current;
      const next = await readState(repo);
      if (edits.current !== before) continue;
      if (savingPreferences.current > 0) {
        edit((prev) => ({ ...next, preferences: prev.preferences }));
      } else {
        applyTheme(next.preferences.theme);
        edit(() => next);
      }
      return;
    }
  }, [repo, edit]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      load().catch((error) => {
        if (!active) return;
        console.warn("Progress storage is unavailable.", error);
        setState((prev) => ({ ...prev, status: "unavailable" }));
      });
    };
    refresh();
    // Refresh when returning to the app: the day may have changed, or
    // another tab may have saved progress.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(SYNC_CHANNEL);
      channel.current.onmessage = refresh;
    }
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      channel.current?.close();
      channel.current = null;
    };
  }, [load]);

  const notifyOtherTabs = useCallback(() => {
    channel.current?.postMessage("changed");
  }, []);

  /** After saving something that syncs. */
  const changed = useCallback(() => {
    setChangeCount((count) => count + 1);
    notifyOtherTabs();
  }, [notifyOtherTabs]);

  /** Re-reads everything after a bulk change such as an import. */
  const reload = useCallback(async () => {
    await load();
    notifyOtherTabs();
  }, [load, notifyOtherTabs]);

  const introduce = useCallback(
    async (nameId: string) => {
      const created = splitByType(
        await scheduler.introduceName(nameId, new Date()),
      );
      edit((prev) => ({
        ...prev,
        cards: new Map([...prev.cards, ...created.cards]),
        nameCards: new Map([...prev.nameCards, ...created.nameCards]),
        lastActivityAt: new Date().toISOString(),
      }));
      changed();
      requestPersistentStorage();
    },
    [scheduler, changed, edit],
  );

  const review = useCallback(
    async (
      nameId: string,
      rating: ReviewRating,
      cardType: CardType = "meaning",
      answerStyle?: AnswerStyle,
    ): Promise<ReviewResult> => {
      const key = mapKey(cardType);
      // A name card is created by its first answer; scheduler.introduce is
      // idempotent, so this is safe if it already exists.
      const card =
        state[key].get(nameId) ??
        (cardType === "name"
          ? await scheduler.introduce(nameId, new Date(), cardType)
          : await repo.getCardState(cardIdFor(nameId, cardType)));
      if (!card) throw new Error(`No ${cardType} card for ${nameId}`);
      const result = await scheduler.recordReview(
        card.id,
        rating,
        new Date(),
        answerStyle,
      );
      edit((prev) => ({
        ...prev,
        [key]: new Map(prev[key]).set(nameId, {
          ...card,
          schedule: result.next,
        }),
        reviewsToday: prev.reviewsToday + 1,
        lastActivityAt: result.reviewedAt,
      }));
      changed();
      return result;
    },
    [repo, scheduler, state, changed, edit],
  );

  const preview = useCallback(
    (nameId: string, cardType: CardType = "meaning") => {
      const card = state[mapKey(cardType)].get(nameId);
      if (!card) return null;
      try {
        return scheduler.preview(card, new Date());
      } catch {
        return null;
      }
    },
    [scheduler, state],
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const previous = state.preferences;
      const next = { ...previous, ...patch };
      edit((prev) => ({ ...prev, preferences: next }));
      if (patch.theme) applyTheme(patch.theme);
      // Without storage, the theme still applies (it is mirrored locally).
      if (state.status !== "ready") return;
      savingPreferences.current += 1;
      try {
        await repo.savePreferences(next);
        changed();
      } catch (error) {
        edit((prev) => ({ ...prev, preferences: previous }));
        if (patch.theme) applyTheme(previous.theme);
        throw error;
      } finally {
        savingPreferences.current -= 1;
      }
    },
    [repo, state.preferences, state.status, changed, edit],
  );

  const setSaved = useCallback(
    async (nameIds: readonly string[], saved: boolean) => {
      const updatedAt = new Date().toISOString();
      const entries = await repo.putSaved(
        nameIds.map((nameId) => ({ nameId, saved, updatedAt })),
      );
      edit((prev) => {
        const next = new Map(prev.saved);
        for (const entry of entries) {
          if (saved) next.set(entry.nameId, entry);
          else next.delete(entry.nameId);
        }
        return { ...prev, saved: next };
      });
      changed();
    },
    [repo, changed, edit],
  );

  const recordRecitation = useCallback(
    async ({ scope, missed }: NewRecitation) => {
      const result: RecitationResult = {
        id: createId(),
        completedAt: new Date().toISOString(),
        scope,
        total: scoreRecitation(scope, missed).total,
        missed,
      };
      await repo.addRecitation(result);
      edit((prev) => ({
        ...prev,
        recitations: [result, ...prev.recitations],
        recitationDraft: null,
      }));
      changed();
    },
    [repo, changed, edit],
  );

  const saveRecitationDraft = useCallback(
    async (recitationDraft: RecitationDraft | null) => {
      await repo.saveRecitationDraft(recitationDraft);
      edit((prev) => ({ ...prev, recitationDraft }));
      notifyOtherTabs();
    },
    [repo, notifyOtherTabs, edit],
  );

  const sync = useMemo<SyncStorage>(
    () => ({
      getSyncSettings: () => repo.getSyncSettings(),
      saveSyncSettings: (settings) => repo.saveSyncSettings(settings),
      patchSyncSettings: (code, patch) => repo.patchSyncSettings(code, patch),
      exportSnapshot: () => repo.exportSnapshot(),
      mergeSnapshot: async (remote, code) => {
        const merged = await repo.mergeSnapshot(remote, code);
        if (merged) await reload();
        return merged;
      },
    }),
    [repo, reload],
  );

  const loadHistory = useCallback(() => repo.getReviewHistory(), [repo]);
  const exportSnapshot = useCallback(() => repo.exportSnapshot(), [repo]);
  const getRollbackSavedAt = useCallback(
    () => repo.getRollbackSavedAt(),
    [repo],
  );

  const replaceProgress = useCallback(
    async (snapshot: ProgressSnapshot) => {
      await repo.replaceAll(snapshot);
      await reload();
    },
    [repo, reload],
  );

  const restoreRollback = useCallback(async () => {
    await repo.restoreRollback();
    await reload();
  }, [repo, reload]);

  const value = useMemo<ProgressContextValue>(
    () => ({
      ...state,
      introduce,
      review,
      preview,
      updatePreferences,
      setSaved,
      recordRecitation,
      saveRecitationDraft,
      loadHistory,
      exportSnapshot,
      replaceProgress,
      getRollbackSavedAt,
      restoreRollback,
      changeCount,
      sync,
    }),
    [
      state,
      introduce,
      review,
      preview,
      updatePreferences,
      setSaved,
      recordRecitation,
      saveRecitationDraft,
      loadHistory,
      exportSnapshot,
      replaceProgress,
      getRollbackSavedAt,
      restoreRollback,
      changeCount,
      sync,
    ],
  );

  return <ProgressContext value={value}>{children}</ProgressContext>;
}

function readStoredThemeSafely() {
  return typeof window === "undefined" ? "system" : readStoredTheme();
}
