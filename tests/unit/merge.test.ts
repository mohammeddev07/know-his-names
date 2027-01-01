import { beforeEach, describe, expect, it } from "vitest";
import { createCard } from "@/lib/learning/cards";
import {
  DEFAULT_PREFERENCES,
  type CardState,
  type ReviewEvent,
} from "@/lib/learning/types";
import { createSchedule } from "@/lib/srs/fsrs-adapter";
import { IndexedDbProgressRepository } from "@/lib/storage/indexeddb-progress-repository";
import { canonical, mergeSnapshots } from "@/lib/storage/merge";
import type { ProgressSnapshot } from "@/lib/storage/progress-repository";

const at = (hour: number) =>
  new Date(Date.UTC(2026, 11, 31, hour)).toISOString();

function card(
  nameId: string,
  hour: number | null,
  reps = 1,
  introduced = 1,
): CardState {
  const base = createCard(
    nameId,
    createSchedule(new Date(at(0))),
    new Date(at(introduced)),
    "name",
  );
  return {
    ...base,
    schedule: {
      ...base.schedule,
      reps,
      lastReview: hour === null ? null : at(hour),
    },
  };
}

function review(id: string, hour: number): ReviewEvent {
  const { schedule } = card("a", null, 0);
  return {
    id,
    cardId: "a:name",
    reviewedAt: at(hour),
    rating: "good",
    previousState: schedule,
    resultingState: schedule,
  };
}

const snapshot = (part: Partial<ProgressSnapshot> = {}): ProgressSnapshot => ({
  cards: [],
  reviews: [],
  recitations: [],
  saved: [],
  preferences: DEFAULT_PREFERENCES,
  preferencesUpdatedAt: null,
  ...part,
});

/** Order of records doesn't matter, only their contents. */
function contents(s: ProgressSnapshot) {
  const sorted = (items: readonly unknown[]) => items.map(canonical).sort();
  return {
    ...s,
    cards: sorted(s.cards),
    reviews: sorted(s.reviews),
    recitations: sorted(s.recitations),
    saved: sorted(s.saved),
  };
}

const phone = snapshot({
  cards: [card("a", 9, 3, 2), card("b", 5), card("tie", 7, 2)],
  reviews: [review("r1", 9), review("r0", 3)],
  saved: [
    { nameId: "a", saved: true, updatedAt: at(4) },
    { nameId: "b", saved: true, updatedAt: at(2) },
  ],
  preferences: { ...DEFAULT_PREFERENCES, newNamesPerDay: 5 },
  preferencesUpdatedAt: at(6),
});
const laptop = snapshot({
  cards: [card("a", 8, 7, 1), card("c", 5), card("tie", 7, 4)],
  reviews: [review("r2", 8), review("r0", 3)],
  recitations: [
    { id: "x", completedAt: at(5), scope: 1, total: 11, missed: [] },
  ],
  saved: [{ nameId: "a", saved: false, updatedAt: at(5) }],
  preferences: { ...DEFAULT_PREFERENCES, newNamesPerDay: 1 },
  preferencesUpdatedAt: at(3),
});
const tablet = snapshot({
  cards: [card("a", 9, 3, 3), card("tie", 7, 4)],
  saved: [{ nameId: "b", saved: false, updatedAt: at(2) }],
  preferences: { ...DEFAULT_PREFERENCES, newNamesPerDay: 2 },
  preferencesUpdatedAt: at(6),
});

describe("mergeSnapshots", () => {
  it("keeps everything from both devices and the newest of each conflict", () => {
    const merged = mergeSnapshots(phone, laptop);
    const byName = new Map(merged.cards.map((c) => [c.nameId, c]));
    expect([...byName.keys()].sort()).toEqual(["a", "b", "c", "tie"]);
    expect(byName.get("a")?.schedule.lastReview).toBe(at(9));
    expect(byName.get("a")?.introducedAt).toBe(at(1));
    expect(byName.get("tie")?.schedule.reps).toBe(4);
    expect(merged.reviews.map((r) => r.id)).toEqual(["r0", "r2", "r1"]);
    expect(merged.recitations).toHaveLength(1);
    expect(merged.saved.find((s) => s.nameId === "a")?.saved).toBe(false);
    expect(merged.preferences.newNamesPerDay).toBe(5);
  });

  it("gives the same result in any order and when repeated", () => {
    const ab = mergeSnapshots(phone, laptop);
    expect(contents(ab)).toEqual(contents(mergeSnapshots(laptop, phone)));
    expect(contents(mergeSnapshots(ab, laptop))).toEqual(contents(ab));
    expect(contents(mergeSnapshots(ab, tablet))).toEqual(
      contents(mergeSnapshots(phone, mergeSnapshots(laptop, tablet))),
    );
  });

  it("prefers an undated choice over defaults", () => {
    const chosen = snapshot({
      preferences: { ...DEFAULT_PREFERENCES, newNamesPerDay: 1 },
    });
    for (const merged of [
      mergeSnapshots(chosen, snapshot()),
      mergeSnapshots(snapshot(), chosen),
    ]) {
      expect(merged.preferences.newNamesPerDay).toBe(1);
    }
  });

  it("keeps this device's theme", () => {
    const dark = snapshot({
      preferences: { ...DEFAULT_PREFERENCES, theme: "dark" },
      preferencesUpdatedAt: at(9),
    });
    expect(mergeSnapshots(phone, dark).preferences.theme).toBe("system");
  });
});

describe("repository sync storage", () => {
  let repo: IndexedDbProgressRepository;
  const on = {
    code: "CODE",
    enabled: true,
    revision: 0,
    lastSyncedAt: null,
  };

  beforeEach(() => {
    repo = new IndexedDbProgressRepository(`merge-${crypto.randomUUID()}`);
  });

  it("merges once, then reports nothing changed", async () => {
    await repo.saveSyncSettings(on);
    await repo.saveCardState(card("a", 9, 3));
    expect(await repo.mergeSnapshot(laptop, "CODE")).toBe(true);
    expect((await repo.getAllCardStates()).length).toBe(3);
    expect((await repo.getCardState("a:name"))?.schedule.lastReview).toBe(
      at(9),
    );
    expect(await repo.mergeSnapshot(laptop, "CODE")).toBe(false);
  });

  it("does nothing once sync is turned off or uses another code", async () => {
    expect(await repo.mergeSnapshot(laptop, "CODE")).toBeNull();
    await repo.saveSyncSettings({ ...on, enabled: false });
    expect(await repo.mergeSnapshot(laptop, "CODE")).toBeNull();
    expect(await repo.patchSyncSettings("CODE", { revision: 4 })).toBe(false);
    await repo.saveSyncSettings(on);
    expect(await repo.mergeSnapshot(laptop, "OTHER")).toBeNull();
    expect(await repo.getAllCardStates()).toEqual([]);
  });

  it("turns sync off when progress is replaced, and leaves it off on undo", async () => {
    await repo.saveSyncSettings(on);
    await repo.putSaved(phone.saved);
    await repo.replaceAll(snapshot());
    expect(await repo.getSyncSettings()).toMatchObject({
      enabled: false,
      offReason: "import",
    });
    expect(await repo.getSaved()).toEqual([]);
    await repo.restoreRollback();
    expect(await repo.getSaved()).toHaveLength(2);
    expect((await repo.getSyncSettings())?.enabled).toBe(false);
  });

  it("turns sync off when going back, so the two aren't mixed", async () => {
    await repo.replaceAll(snapshot());
    await repo.saveSyncSettings(on);
    await repo.restoreRollback();
    expect(await repo.getSyncSettings()).toMatchObject({
      enabled: false,
      offReason: "import",
    });
  });

  it("dates a change after the one it replaces, whatever the clock says", async () => {
    const ahead = new Date(Date.now() + 300_000).toISOString();
    const entry = { nameId: "a", saved: true, updatedAt: ahead };
    await repo.putSaved([entry]);
    const [removed] = await repo.putSaved([
      { ...entry, saved: false, updatedAt: new Date().toISOString() },
    ]);
    expect(removed.updatedAt > ahead).toBe(true);
    const merged = mergeSnapshots(
      await repo.exportSnapshot(),
      snapshot({ saved: [entry] }),
    );
    expect(merged.saved[0].saved).toBe(false);
  });

  it("dates only preference changes that sync", async () => {
    await repo.savePreferences({ ...DEFAULT_PREFERENCES, theme: "dark" });
    expect((await repo.exportSnapshot()).preferencesUpdatedAt).toBeNull();
    await repo.savePreferences({ ...DEFAULT_PREFERENCES, newNamesPerDay: 7 });
    const { preferencesUpdatedAt } = await repo.exportSnapshot();
    expect(preferencesUpdatedAt).toEqual(expect.any(String));
  });
});

describe("database upgrade from version 1", () => {
  it("keeps existing progress and adds the new stores", async () => {
    const name = `v1-${crypto.randomUUID()}`;
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open(name, 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore("cards", { keyPath: "id" });
        const reviews = open.result.createObjectStore("reviews", {
          keyPath: "id",
        });
        reviews.createIndex("cardId", "cardId");
        reviews.createIndex("reviewedAt", "reviewedAt");
        open.result.createObjectStore("meta", { keyPath: "key" });
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction(["cards", "reviews"], "readwrite");
        tx.objectStore("cards").put(card("a", 9));
        tx.objectStore("reviews").put(review("r1", 9));
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
      };
    });
    const upgraded = new IndexedDbProgressRepository(name);
    const stored = await upgraded.exportSnapshot();
    expect(stored.cards).toHaveLength(1);
    expect(stored.reviews).toHaveLength(1);
    expect(stored.recitations).toEqual([]);
    await upgraded.putSaved(phone.saved);
    expect(await upgraded.getSaved()).toHaveLength(2);
  });
});
