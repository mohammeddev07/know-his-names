import {
  DEFAULT_PREFERENCES,
  type CardState,
  type RecitationDraft,
  type RecitationResult,
  type ReviewEvent,
  type SavedName,
  type UserPreferences,
} from "@/lib/learning/types";
import { canonical, mergeSnapshots, sharedPreferencesDiffer } from "./merge";
import {
  StorageUnavailableError,
  type ProgressRepository,
  type ProgressSnapshot,
  type ReviewHistoryQuery,
  type SyncSettings,
} from "./progress-repository";
import {
  cardStateSchema,
  preferencesSchema,
  recitationDraftSchema,
  recitationSchema,
  reviewEventSchema,
  savedNameSchema,
  syncSettingsSchema,
} from "./records";

/** v2 added recitations and saved Names; existing stores are unchanged. */
const DB_VERSION = 2;
const CARDS = "cards";
const REVIEWS = "reviews";
const META = "meta";
const RECITATIONS = "recitations";
const SAVED = "saved";
const PROGRESS_STORES = [CARDS, REVIEWS, META, RECITATIONS, SAVED];
const PREFERENCES_KEY = "preferences";
const ROLLBACK_KEY = "rollback";
const DRAFT_KEY = "recitation-draft";
const SYNC_KEY = "sync";

interface RollbackRecord {
  key: typeof ROLLBACK_KEY;
  savedAt: string;
  snapshot: StoredProgress;
}

/** Progress as stored. Fields added in v2 are missing from older rollbacks. */
interface StoredProgress {
  cards: unknown[];
  reviews: unknown[];
  preferences: unknown;
  preferencesUpdatedAt?: string | null;
  recitations?: unknown[];
  saved?: unknown[];
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () =>
      reject(tx.error ?? new DOMException("Transaction aborted", "AbortError"));
  });
}

function openDatabase(name: string): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new StorageUnavailableError());
  }
  return new Promise((resolve, reject) => {
    let open: IDBOpenDBRequest;
    try {
      open = indexedDB.open(name, DB_VERSION);
    } catch (error) {
      reject(new StorageUnavailableError(error));
      return;
    }
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(CARDS)) {
        db.createObjectStore(CARDS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(REVIEWS)) {
        const reviews = db.createObjectStore(REVIEWS, { keyPath: "id" });
        reviews.createIndex("cardId", "cardId");
        reviews.createIndex("reviewedAt", "reviewedAt");
      }
      if (!db.objectStoreNames.contains(META)) {
        db.createObjectStore(META, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(RECITATIONS)) {
        db.createObjectStore(RECITATIONS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(SAVED)) {
        db.createObjectStore(SAVED, { keyPath: "nameId" });
      }
    };
    open.onsuccess = () => {
      const db = open.result;
      // Let a newer version of the app upgrade the database in another tab.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    open.onerror = () => reject(new StorageUnavailableError(open.error));
  });
}

/** Keeps valid records and reports how many were unreadable. */
function keepValid<T>(
  records: unknown[],
  parse: (value: unknown) => { success: boolean; data?: T },
  label: string,
): T[] {
  const valid: T[] = [];
  for (const record of records) {
    const result = parse(record);
    if (result.success) valid.push(result.data as T);
  }
  if (valid.length < records.length) {
    console.warn(
      `Skipped ${records.length - valid.length} unreadable ${label} record(s).`,
    );
  }
  return valid;
}

const parseCard = (value: unknown) => cardStateSchema.safeParse(value);
const parseReview = (value: unknown) => reviewEventSchema.safeParse(value);
const parseRecitation = (value: unknown) => recitationSchema.safeParse(value);
const parseSaved = (value: unknown) => savedNameSchema.safeParse(value);

const newestFirst = (a: RecitationResult, b: RecitationResult) =>
  a.completedAt < b.completedAt ? 1 : a.completedAt > b.completedAt ? -1 : 0;

function readPreferences(raw: unknown): UserPreferences {
  const stored = raw && typeof raw === "object" ? raw : {};
  const result = preferencesSchema.safeParse({
    ...DEFAULT_PREFERENCES,
    ...stored,
  });
  return result.success ? result.data : DEFAULT_PREFERENCES;
}

function byReviewedAt(a: ReviewEvent, b: ReviewEvent) {
  return a.reviewedAt < b.reviewedAt ? -1 : a.reviewedAt > b.reviewedAt ? 1 : 0;
}

/** Validates a record before it is written, so bad data never reaches storage. */
function assertValid<T>(
  schema: { parse(value: unknown): T },
  value: unknown,
): T {
  return schema.parse(value);
}

export const DEFAULT_DB_NAME = "know-his-names";

export class IndexedDbProgressRepository implements ProgressRepository {
  private connection: Promise<IDBDatabase> | null = null;

  constructor(private readonly dbName: string = DEFAULT_DB_NAME) {}

  private db(): Promise<IDBDatabase> {
    this.connection ??= openDatabase(this.dbName).catch((error) => {
      this.connection = null;
      throw error;
    });
    return this.connection;
  }

  /** Runs `work` in one transaction; resolves only after the transaction commits. */
  private async run<T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    const db = await this.db();
    const tx = db.transaction(stores, mode);
    const committed = transactionDone(tx);
    committed.catch(() => {});
    try {
      const result = await work(tx);
      await committed;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // Already finished or aborted.
      }
      throw error;
    }
  }

  async getCardState(cardId: string): Promise<CardState | null> {
    const raw = await this.run([CARDS], "readonly", (tx) =>
      request(tx.objectStore(CARDS).get(cardId)),
    );
    const result = parseCard(raw);
    return result.success ? result.data : null;
  }

  async getAllCardStates(): Promise<CardState[]> {
    const raw = await this.run([CARDS], "readonly", (tx) =>
      request(tx.objectStore(CARDS).getAll()),
    );
    return keepValid(raw, parseCard, "card");
  }

  async saveCardState(state: CardState): Promise<void> {
    await this.saveCardStates([state]);
  }

  async saveCardStates(states: readonly CardState[]): Promise<void> {
    const records = states.map((s) => assertValid(cardStateSchema, s));
    await this.run([CARDS], "readwrite", async (tx) => {
      const store = tx.objectStore(CARDS);
      await Promise.all(records.map((record) => request(store.put(record))));
    });
  }

  async saveReview(state: CardState, event: ReviewEvent): Promise<void> {
    const card = assertValid(cardStateSchema, state);
    const review = assertValid(reviewEventSchema, event);
    await this.run([CARDS, REVIEWS], "readwrite", async (tx) => {
      await request(tx.objectStore(CARDS).put(card));
      // add(), not put(): an event id can never be overwritten.
      await request(tx.objectStore(REVIEWS).add(review));
    });
  }

  async getReviewHistory(
    query: ReviewHistoryQuery = {},
  ): Promise<ReviewEvent[]> {
    const raw = await this.run([REVIEWS], "readonly", (tx) => {
      const store = tx.objectStore(REVIEWS);
      if (query.cardId)
        return request(store.index("cardId").getAll(query.cardId));
      if (query.since) {
        return request(
          store
            .index("reviewedAt")
            .getAll(IDBKeyRange.lowerBound(query.since.toISOString())),
        );
      }
      return request(store.getAll());
    });
    const since = query.since?.toISOString();
    return keepValid(raw, parseReview, "review")
      .filter((event) => !since || event.reviewedAt >= since)
      .sort(byReviewedAt);
  }

  async getPreferences(): Promise<UserPreferences> {
    const record = await this.run([META], "readonly", (tx) =>
      request(tx.objectStore(META).get(PREFERENCES_KEY)),
    );
    return readPreferences(record?.value);
  }

  async savePreferences(preferences: UserPreferences): Promise<void> {
    const value = assertValid(preferencesSchema, preferences);
    await this.run([META], "readwrite", async (tx) => {
      const store = tx.objectStore(META);
      const current = await request(store.get(PREFERENCES_KEY));
      const changed = sharedPreferencesDiffer(
        readPreferences(current?.value),
        value,
      );
      await request(
        store.put({
          key: PREFERENCES_KEY,
          value,
          updatedAt: changed
            ? stampAfter(current?.updatedAt, new Date().toISOString())
            : (current?.updatedAt ?? null),
        }),
      );
    });
  }

  async getRecitations(): Promise<RecitationResult[]> {
    const raw = await this.run([RECITATIONS], "readonly", (tx) =>
      request(tx.objectStore(RECITATIONS).getAll()),
    );
    return keepValid(raw, parseRecitation, "recitation").sort(newestFirst);
  }

  async addRecitation(result: RecitationResult): Promise<void> {
    const record = assertValid(recitationSchema, result);
    await this.run([RECITATIONS, META], "readwrite", async (tx) => {
      await request(tx.objectStore(RECITATIONS).add(record));
      await request(tx.objectStore(META).delete(DRAFT_KEY));
    });
  }

  async getRecitationDraft(): Promise<RecitationDraft | null> {
    const record = await this.run([META], "readonly", (tx) =>
      request(tx.objectStore(META).get(DRAFT_KEY)),
    );
    const result = recitationDraftSchema.safeParse(record?.value);
    return result.success ? result.data : null;
  }

  async saveRecitationDraft(draft: RecitationDraft | null): Promise<void> {
    const value = draft && assertValid(recitationDraftSchema, draft);
    await this.run([META], "readwrite", async (tx) => {
      await putMeta(tx, DRAFT_KEY, value);
    });
  }

  async getSaved(): Promise<SavedName[]> {
    const raw = await this.run([SAVED], "readonly", (tx) =>
      request(tx.objectStore(SAVED).getAll()),
    );
    return keepValid(raw, parseSaved, "saved Name");
  }

  async putSaved(entries: readonly SavedName[]): Promise<SavedName[]> {
    return this.run([SAVED], "readwrite", (tx) => {
      const store = tx.objectStore(SAVED);
      return Promise.all(
        entries.map(async (entry) => {
          const current = parseSaved(await request(store.get(entry.nameId)));
          const record = assertValid(savedNameSchema, {
            ...entry,
            updatedAt: stampAfter(current.data?.updatedAt, entry.updatedAt),
          });
          await request(store.put(record));
          return record;
        }),
      );
    });
  }

  async getSyncSettings(): Promise<SyncSettings | null> {
    return this.run([META], "readonly", readSync);
  }

  async saveSyncSettings(settings: SyncSettings | null): Promise<void> {
    const value = settings && assertValid(syncSettingsSchema, settings);
    await this.run([META], "readwrite", async (tx) => {
      await putMeta(tx, SYNC_KEY, value);
    });
  }

  async patchSyncSettings(
    code: string,
    patch: Partial<Omit<SyncSettings, "code">>,
  ): Promise<boolean> {
    return this.run([META], "readwrite", async (tx) => {
      const current = await readSync(tx);
      if (!current?.enabled || current.code !== code) return false;
      const value = assertValid(syncSettingsSchema, { ...current, ...patch });
      await putMeta(tx, SYNC_KEY, value);
      return true;
    });
  }

  async mergeSnapshot(
    remote: ProgressSnapshot,
    syncCode: string,
  ): Promise<boolean | null> {
    return this.run(PROGRESS_STORES, "readwrite", async (tx) => {
      const sync = await readSync(tx);
      if (!sync?.enabled || sync.code !== syncCode) return null;

      const local = await readSnapshot(tx);
      const merged = mergeSnapshots(local, remote);
      // Only records that changed are written, so an unreadable local record
      // is left where it is rather than lost.
      const writes: Promise<unknown>[] = [];
      const putChanged = <T>(
        store: string,
        before: readonly T[],
        after: readonly T[],
        keyOf: (item: T) => string,
        schema: { parse(value: unknown): T },
      ) => {
        const known = new Map(before.map((i) => [keyOf(i), canonical(i)]));
        for (const item of after) {
          if (known.get(keyOf(item)) === canonical(item)) continue;
          const record = assertValid(schema, item);
          writes.push(request(tx.objectStore(store).put(record)));
        }
      };
      putChanged(
        CARDS,
        local.cards,
        merged.cards,
        (c) => c.id,
        cardStateSchema,
      );
      putChanged(
        REVIEWS,
        local.reviews,
        merged.reviews,
        (r) => r.id,
        reviewEventSchema,
      );
      putChanged(
        RECITATIONS,
        local.recitations,
        merged.recitations,
        (r) => r.id,
        recitationSchema,
      );
      putChanged(
        SAVED,
        local.saved,
        merged.saved,
        (s) => s.nameId,
        savedNameSchema,
      );
      if (
        merged.preferencesUpdatedAt !== local.preferencesUpdatedAt ||
        sharedPreferencesDiffer(merged.preferences, local.preferences)
      ) {
        writes.push(
          request(
            tx.objectStore(META).put({
              key: PREFERENCES_KEY,
              value: assertValid(preferencesSchema, merged.preferences),
              updatedAt: merged.preferencesUpdatedAt,
            }),
          ),
        );
      }
      await Promise.all(writes);
      return writes.length > 0;
    });
  }

  async exportSnapshot(): Promise<ProgressSnapshot> {
    return this.run(PROGRESS_STORES, "readonly", readSnapshot);
  }

  async replaceAll(snapshot: ProgressSnapshot): Promise<void> {
    const next: StoredProgress = {
      cards: snapshot.cards.map((c) => assertValid(cardStateSchema, c)),
      reviews: snapshot.reviews.map((r) => assertValid(reviewEventSchema, r)),
      preferences: assertValid(preferencesSchema, snapshot.preferences),
      preferencesUpdatedAt: snapshot.preferencesUpdatedAt,
      recitations: snapshot.recitations.map((r) =>
        assertValid(recitationSchema, r),
      ),
      saved: snapshot.saved.map((s) => assertValid(savedNameSchema, s)),
    };

    await this.run(PROGRESS_STORES, "readwrite", (tx) => swapIn(tx, next));
  }

  async getRollbackSavedAt(): Promise<string | null> {
    const record = (await this.run([META], "readonly", (tx) =>
      request(tx.objectStore(META).get(ROLLBACK_KEY)),
    )) as RollbackRecord | undefined;
    return record?.savedAt ?? null;
  }

  async restoreRollback(): Promise<void> {
    await this.run(PROGRESS_STORES, "readwrite", async (tx) => {
      const record = (await request(tx.objectStore(META).get(ROLLBACK_KEY))) as
        RollbackRecord | undefined;
      if (!record) throw new Error("There is no previous progress to restore.");
      await swapIn(tx, record.snapshot);
    });
  }
}

/**
 * Replaces all progress, keeping what it replaces so that it can be restored,
 * and turns sync off, because merging would mix the two.
 */
async function swapIn(tx: IDBTransaction, next: StoredProgress) {
  const metaStore = tx.objectStore(META);
  const [cards, reviews, recitations, saved, prefs, sync] = await Promise.all([
    request(tx.objectStore(CARDS).getAll()),
    request(tx.objectStore(REVIEWS).getAll()),
    request(tx.objectStore(RECITATIONS).getAll()),
    request(tx.objectStore(SAVED).getAll()),
    request(metaStore.get(PREFERENCES_KEY)),
    readSync(tx),
  ]);
  const rollback: RollbackRecord = {
    key: ROLLBACK_KEY,
    savedAt: new Date().toISOString(),
    snapshot: {
      cards,
      reviews,
      recitations,
      saved,
      preferences: prefs?.value ?? null,
      preferencesUpdatedAt: prefs?.updatedAt ?? null,
    },
  };
  await request(metaStore.put(rollback));
  await writeAll(tx, next);
  if (sync) {
    await putMeta(tx, SYNC_KEY, {
      ...sync,
      enabled: false,
      offReason: "import",
    } satisfies SyncSettings);
  }
}

/**
 * The time to record for a change. Another device's clock may be ahead, and
 * the newest change must still win when the two are merged.
 */
function stampAfter(previous: string | null | undefined, now: string): string {
  if (!previous || previous < now) return now;
  return new Date(Date.parse(previous) + 1).toISOString();
}

async function readSnapshot(tx: IDBTransaction): Promise<ProgressSnapshot> {
  const [cards, reviews, recitations, saved, prefs] = await Promise.all([
    request(tx.objectStore(CARDS).getAll()),
    request(tx.objectStore(REVIEWS).getAll()),
    request(tx.objectStore(RECITATIONS).getAll()),
    request(tx.objectStore(SAVED).getAll()),
    request(tx.objectStore(META).get(PREFERENCES_KEY)),
  ]);
  return {
    cards: keepValid(cards, parseCard, "card"),
    reviews: keepValid(reviews, parseReview, "review").sort(byReviewedAt),
    recitations: keepValid(recitations, parseRecitation, "recitation").sort(
      newestFirst,
    ),
    saved: keepValid(saved, parseSaved, "saved Name"),
    preferences: readPreferences(prefs?.value),
    preferencesUpdatedAt: prefs?.updatedAt ?? null,
  };
}

async function readSync(tx: IDBTransaction): Promise<SyncSettings | null> {
  const record = await request(tx.objectStore(META).get(SYNC_KEY));
  const result = syncSettingsSchema.safeParse(record?.value);
  return result.success ? result.data : null;
}

/** Saves a value under a meta key, or removes the key when it is null. */
async function putMeta(tx: IDBTransaction, key: string, value: unknown) {
  const store = tx.objectStore(META);
  if (value === null) await request(store.delete(key));
  else await request(store.put({ key, value }));
}

async function writeAll(tx: IDBTransaction, data: StoredProgress) {
  const replace = async (name: string, records: unknown[] | undefined) => {
    if (!records) return;
    const store = tx.objectStore(name);
    await request(store.clear());
    await Promise.all(records.map((record) => request(store.put(record))));
  };
  const metaStore = tx.objectStore(META);
  await Promise.all([
    replace(CARDS, data.cards),
    replace(REVIEWS, data.reviews),
    replace(RECITATIONS, data.recitations),
    replace(SAVED, data.saved),
    data.preferences
      ? request(
          metaStore.put({
            key: PREFERENCES_KEY,
            value: data.preferences,
            updatedAt: data.preferencesUpdatedAt ?? null,
          }),
        )
      : request(metaStore.delete(PREFERENCES_KEY)),
  ]);
}
