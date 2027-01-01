import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { serializeBackup, createBackup } from "@/lib/storage/backup";
import { mergeSnapshots } from "@/lib/storage/merge";
import { createSyncCode } from "@/lib/sync/code";
import { deriveKeys, seal, type SyncKeys } from "@/lib/sync/crypto";
import {
  hasUnsyncedChanges,
  MAX_SEALED_BYTES,
  PayloadTooLargeError,
  sealProgress,
  unsealProgress,
} from "@/lib/sync/payload";
import { emptySnapshot, longHistory, makeCard, makeReview } from "./fixtures";

let keys: SyncKeys;
const now = new Date(Date.UTC(2026, 11, 31));

beforeAll(async () => {
  keys = await deriveKeys(createSyncCode());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const gzip = async (text: string) =>
  new Uint8Array(
    await new Response(
      new Response(text).body!.pipeThrough(new CompressionStream("gzip")),
    ).arrayBuffer(),
  );

async function sealRaw(flags: number, body: Uint8Array) {
  return seal(keys, Uint8Array.from([flags, ...body]));
}

describe("sync payload", () => {
  it("carries everything that syncs, but not the theme", async () => {
    const { card, event } = makeReview(makeCard("ar-rahman"), 5);
    const snapshot = emptySnapshot({
      cards: [card],
      reviews: [event],
      saved: [
        { nameId: "ar-rahim", saved: false, updatedAt: now.toISOString() },
      ],
      recitations: [
        {
          id: "r",
          completedAt: now.toISOString(),
          scope: "all",
          total: 99,
          missed: ["ar-rahim"],
        },
      ],
      preferences: { ...emptySnapshot().preferences, theme: "dark" },
      preferencesUpdatedAt: now.toISOString(),
    });
    const opened = await unsealProgress(
      keys,
      await sealProgress(keys, snapshot, now),
    );
    expect(opened).toEqual({
      trimmed: false,
      snapshot: {
        ...snapshot,
        preferences: { ...snapshot.preferences, theme: "system" },
      },
    });
    expect(hasUnsyncedChanges(snapshot, opened)).toBe(false);
  });

  it("works where the browser can't compress", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    const snapshot = longHistory(50);
    const sealed = await sealProgress(keys, snapshot, now);
    expect(sealed.byteLength).toBeGreaterThan(20_000);
    const opened = await unsealProgress(keys, sealed);
    expect(hasUnsyncedChanges(snapshot, opened)).toBe(false);
  });

  it("fits 6,000 reviews without leaving anything out", async () => {
    const snapshot = longHistory(6_000);
    const sealed = await sealProgress(keys, snapshot, now);
    expect(sealed.byteLength).toBeLessThanOrEqual(MAX_SEALED_BYTES);
    const opened = await unsealProgress(keys, sealed);
    expect(opened.trimmed).toBe(false);
    expect(opened.snapshot.reviews).toHaveLength(6_000);
  });

  it("leaves out only the oldest reviews when there are too many", async () => {
    const snapshot = longHistory(20_000);
    const sealed = await sealProgress(keys, snapshot, now);
    expect(sealed.byteLength).toBeLessThanOrEqual(MAX_SEALED_BYTES);
    const opened = await unsealProgress(keys, sealed);
    const kept = opened.snapshot.reviews;
    expect(opened.trimmed).toBe(true);
    expect(opened.snapshot.cards).toHaveLength(198);
    expect(kept.length).toBeGreaterThan(5_000);
    expect(kept.map((r) => r.id)).toEqual(
      snapshot.reviews.slice(-kept.length).map((r) => r.id),
    );

    // Holding more history than the vault isn't a change to upload...
    expect(hasUnsyncedChanges(snapshot, opened)).toBe(false);
    expect(
      hasUnsyncedChanges(mergeSnapshots(snapshot, opened.snapshot), opened),
    ).toBe(false);
    // ...but a new review is.
    const { card, event } = makeReview(snapshot.cards[0], 30_000);
    const answered = {
      ...snapshot,
      cards: [card, ...snapshot.cards.slice(1)],
      reviews: [...snapshot.reviews, event],
    };
    expect(hasUnsyncedChanges(answered, opened)).toBe(true);
  }, 30_000);

  it("gives up when even the cards don't fit", async () => {
    await expect(
      sealProgress(keys, longHistory(10), now, false, {
        sealedBytes: 500,
        textBytes: 1_000_000,
      }),
    ).rejects.toThrow(PayloadTooLargeError);
  });

  it("doesn't upload a review whose card is missing, or wait for it", async () => {
    const { event } = makeReview(makeCard("ar-rahman"), 1);
    const snapshot = emptySnapshot({ reviews: [event] });
    const opened = await unsealProgress(
      keys,
      await sealProgress(keys, snapshot, now),
    );
    expect(opened.snapshot.reviews).toEqual([]);
    expect(hasUnsyncedChanges(snapshot, opened)).toBe(false);
  });

  it("ignores the order records are stored in", async () => {
    const snapshot = longHistory(400);
    const reversed = {
      ...snapshot,
      cards: snapshot.cards.toReversed(),
      reviews: snapshot.reviews.toReversed(),
    };
    const opened = await unsealProgress(
      keys,
      await sealProgress(keys, snapshot, now),
    );
    expect(hasUnsyncedChanges(reversed, opened)).toBe(false);
  });

  it("stops a small upload from unpacking into a huge one", async () => {
    const bomb = await gzip(" ".repeat(40_000_000));
    expect(bomb.byteLength).toBeLessThan(100_000);
    await expect(
      unsealProgress(keys, await sealRaw(1, bomb)),
    ).rejects.toMatchObject({ reason: "unreadable" });
  });

  it("validates what it opens", async () => {
    const utf8 = (text: string) => new TextEncoder().encode(text);
    const backup = createBackup(emptySnapshot(), now);
    await expect(
      unsealProgress(keys, await sealRaw(0, utf8("{}"))),
    ).rejects.toMatchObject({ reason: "unreadable" });
    await expect(
      unsealProgress(
        keys,
        await sealRaw(0, utf8(JSON.stringify({ ...backup, schemaVersion: 3 }))),
      ),
    ).rejects.toMatchObject({ reason: "newer-version" });
    await expect(
      unsealProgress(keys, await sealRaw(8, utf8(serializeBackup(backup)))),
    ).rejects.toMatchObject({ reason: "newer-version" });
    await expect(
      unsealProgress(keys, await sealRaw(1, utf8("not gzip"))),
    ).rejects.toMatchObject({ reason: "unreadable" });
  });
});
