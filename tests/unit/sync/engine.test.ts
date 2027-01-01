import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IndexedDbProgressRepository } from "@/lib/storage/indexeddb-progress-repository";
import { canonical } from "@/lib/storage/merge";
import { createSyncCode } from "@/lib/sync/code";
import { deriveKeys } from "@/lib/sync/crypto";
import {
  deleteVault,
  enableSync,
  joinVault,
  runSync,
  type SyncDeps,
} from "@/lib/sync/engine";
import * as payload from "@/lib/sync/payload";
import {
  emptySnapshot,
  FakeVaults,
  longHistory,
  makeCard,
  makeReview,
} from "./fixtures";

/** One learner's device: a real repository that shares a vault with others. */
class Device {
  readonly repo = new IndexedDbProgressRepository(crypto.randomUUID());
  readonly deps: SyncDeps;
  private minute = 0;

  constructor(vaults: FakeVaults) {
    this.deps = {
      storage: this.repo,
      client: vaults,
      now: () => new Date(Date.UTC(2026, 11, 31)),
    };
  }

  enable = (code: string) => enableSync(this.repo, code);
  sync = () => runSync(this.deps);
  settings = () => this.repo.getSyncSettings();

  async answer(nameId: string, minute = ++this.minute) {
    const id = `${nameId}:name`;
    const card = (await this.repo.getCardState(id)) ?? makeCard(nameId);
    const next = makeReview(card, minute);
    await this.repo.saveReview(next.card, next.event);
    return next.event.id;
  }

  /** Everything that syncs, in a comparable form. */
  async contents() {
    const all = await this.repo.exportSnapshot();
    const sorted = (items: readonly unknown[]) => items.map(canonical).sort();
    return {
      cards: sorted(all.cards),
      reviews: sorted(all.reviews),
      saved: sorted(all.saved),
      recitations: sorted(all.recitations),
      preferences: { ...all.preferences, theme: null },
    };
  }

  reviewIds = async () =>
    (await this.repo.getReviewHistory()).map((review) => review.id);
}

let vaults: FakeVaults;
let code: string;
let phone: Device;
let laptop: Device;

beforeEach(() => {
  vaults = new FakeVaults();
  code = createSyncCode();
  phone = new Device(vaults);
  laptop = new Device(vaults);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function pair() {
  await phone.enable(code);
  expect(await phone.sync()).toEqual({ status: "synced", uploaded: true });
  expect(await joinVault(laptop.deps, code)).toEqual({ status: "joined" });
  await laptop.sync();
}

async function expectSame() {
  expect(await laptop.contents()).toEqual(await phone.contents());
}

describe("two devices", () => {
  it("combine their progress, then stop uploading", async () => {
    await phone.answer("ar-rahman");
    await laptop.answer("al-malik");
    await laptop.repo.putSaved([
      {
        nameId: "ar-rahim",
        saved: true,
        updatedAt: new Date(0).toISOString(),
      },
    ]);
    await pair();
    await phone.sync();
    await expectSame();
    expect(await phone.reviewIds()).toHaveLength(2);

    const uploads = vaults.uploads();
    for (const device of [phone, laptop, phone, laptop]) {
      expect(await device.sync()).toEqual({
        status: "synced",
        uploaded: false,
      });
    }
    expect(vaults.uploads()).toBe(uploads);
    expect(await phone.settings()).toMatchObject({
      revision: 2,
      lastSyncedAt: "2026-12-31T00:00:00.000Z",
    });
  });

  it("keep both answers when both reviewed the same card offline", async () => {
    await pair();
    await phone.answer("ar-rahman", 10);
    await laptop.answer("ar-rahman", 20);
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    await expectSame();
    expect(await phone.reviewIds()).toHaveLength(2);
  });

  it("don't share a theme", async () => {
    await pair();
    const preferences = await phone.repo.getPreferences();
    await phone.repo.savePreferences({
      ...preferences,
      theme: "dark",
      newNamesPerDay: 7,
    });
    await phone.sync();
    await laptop.sync();
    expect(await laptop.repo.getPreferences()).toMatchObject({
      theme: "system",
      newNamesPerDay: 7,
    });
  });

  it("merge and retry when the other saves first", async () => {
    await pair();
    await phone.answer("ar-rahman");
    await laptop.answer("al-malik");
    // The laptop uploads between the phone's download and its upload.
    vaults.before = () => {
      vaults.before = () => laptop.sync();
    };
    expect(await phone.sync()).toEqual({ status: "synced", uploaded: true });
    await laptop.sync();
    await expectSame();
    expect(await phone.reviewIds()).toHaveLength(2);
  });

  it("give up quietly after three retries, and catch up later", async () => {
    await pair();
    await phone.answer("ar-rahman");
    const { put } = vaults;
    const conflict = vi.fn<typeof put>(async () => ({
      ok: false,
      error: { kind: "conflict" },
    }));
    vaults.put = conflict;
    expect(await phone.sync()).toEqual({
      status: "failed",
      problem: { kind: "busy" },
    });
    expect(conflict).toHaveBeenCalledTimes(4);
    vaults.put = put;
    expect(await phone.sync()).toEqual({ status: "synced", uploaded: true });
  });

  it("catch up after being offline", async () => {
    await pair();
    vaults.offline = true;
    await phone.answer("ar-rahman");
    await laptop.answer("al-malik");
    expect(await phone.sync()).toEqual({
      status: "failed",
      problem: { kind: "offline" },
    });
    vaults.offline = false;
    for (const device of [phone, laptop, phone]) await device.sync();
    await expectSame();
    expect(await laptop.reviewIds()).toHaveLength(2);
  });

  it("keep an answer saved while a sync is running", async () => {
    await pair();
    await phone.answer("ar-rahman");
    await laptop.sync();
    let during = "";
    vaults.before = async () => {
      during = await laptop.answer("al-malik");
    };
    await laptop.sync();
    await phone.sync();
    await laptop.sync();
    await expectSame();
    expect(await phone.reviewIds()).toContain(during);
  });

  it("recover when an upload fails after the merge", async () => {
    await phone.answer("ar-rahman");
    await laptop.answer("al-malik");
    await pair();
    await laptop.answer("al-quddus");
    await phone.answer("as-salam");
    await phone.sync();
    vaults.before = () => {
      vaults.before = () => {
        vaults.offline = true;
      };
    };
    expect((await laptop.sync()).status).toBe("failed");
    expect(await laptop.reviewIds()).toHaveLength(4);
    vaults.offline = false;
    expect(await laptop.sync()).toEqual({ status: "synced", uploaded: true });
    await phone.sync();
    await expectSame();
  });

  it("don't upload twice when only the response was lost", async () => {
    await pair();
    await phone.answer("ar-rahman");
    vaults.loseNextResponse = true;
    expect((await phone.sync()).status).toBe("failed");
    expect(await phone.sync()).toEqual({ status: "synced", uploaded: false });
  });
});

describe("a history longer than a vault", () => {
  it("doesn't make devices upload in turns forever", async () => {
    const real = payload.sealProgress;
    // Each device fits a different amount, as browsers compress differently.
    let sealedBytes = 30_000;
    vi.spyOn(payload, "sealProgress").mockImplementation(
      (keys, s, now, trimmed) =>
        real(keys, s, now, trimmed, { sealedBytes, textBytes: 5_000_000 }),
    );
    const history = longHistory(600);
    await phone.repo.replaceAll(history);
    await pair();
    expect((await laptop.reviewIds()).length).toBeLessThan(600);

    await laptop.answer("ar-rahman", 10_000);
    for (let round = 0; round < 3; round++) {
      sealedBytes = 33_000;
      await laptop.sync();
      sealedBytes = 30_000;
      await phone.sync();
    }
    expect(vaults.uploads()).toBe(2);
    expect(await phone.reviewIds()).toHaveLength(601);
    expect((await laptop.contents()).cards).toEqual(
      (await phone.contents()).cards,
    );
  });
});

describe("turning sync off during a sync", () => {
  it.each(["GET", "PUT"])("stops before or after the %s", async (method) => {
    await pair();
    await phone.answer("ar-rahman");
    const turnOff = () =>
      phone.repo.patchSyncSettings(code, {
        enabled: false,
        offReason: "manual",
      });
    vaults.before =
      method === "GET"
        ? turnOff
        : () => {
            vaults.before = turnOff;
          };
    const uploads = vaults.uploads();
    expect(await phone.sync()).toEqual({ status: "off" });
    expect(vaults.uploads() - uploads).toBe(method === "GET" ? 0 : 1);
    expect(await phone.settings()).toMatchObject({
      enabled: false,
      offReason: "manual",
    });
  });

  it("never uploads or merges into an import", async () => {
    await phone.answer("ar-rahman");
    await pair();
    vaults.before = () => phone.repo.replaceAll(emptySnapshot());
    expect(await phone.sync()).toEqual({ status: "off" });
    expect(await phone.reviewIds()).toEqual([]);

    // The same, with the import landing after the merge.
    await phone.enable(code);
    await phone.sync();
    await phone.answer("al-malik");
    const { exportSnapshot } = phone.repo;
    phone.repo.exportSnapshot = async () => {
      await phone.repo.replaceAll(emptySnapshot());
      return exportSnapshot.call(phone.repo);
    };
    const uploads = vaults.uploads();
    expect(await phone.sync()).toEqual({ status: "off" });
    expect(vaults.uploads()).toBe(uploads);
  });
});

describe("vaults that are gone", () => {
  it("turns sync off everywhere after deletion, and keeps progress", async () => {
    await phone.answer("ar-rahman");
    await pair();
    expect(await deleteVault(phone.deps)).toEqual({ status: "deleted" });
    expect(await phone.settings()).toBeNull();
    expect(await laptop.sync()).toEqual({ status: "deleted" });
    expect(await laptop.settings()).toMatchObject({
      enabled: false,
      offReason: "deleted",
    });
    expect(await phone.reviewIds()).toHaveLength(1);
    expect(await laptop.reviewIds()).toHaveLength(1);
    expect(await laptop.sync()).toEqual({ status: "off" });
  });

  it("turns sync off when the deletion lands just before an upload", async () => {
    await pair();
    await laptop.answer("ar-rahman");
    vaults.before = () => {
      vaults.before = () => deleteVault(phone.deps);
    };
    expect(await laptop.sync()).toEqual({ status: "deleted" });
  });

  it("keeps the code when deletion fails", async () => {
    await pair();
    vaults.offline = true;
    expect(await deleteVault(phone.deps)).toMatchObject({ status: "failed" });
    expect(await phone.settings()).toMatchObject({ code, enabled: true });
  });

  it("creates a removed vault again from local progress", async () => {
    await phone.answer("ar-rahman");
    await pair();
    await phone.answer("al-malik");
    await phone.sync();
    vaults.vaults.clear();
    expect(await laptop.sync()).toEqual({ status: "synced", uploaded: true });
    expect(await laptop.settings()).toMatchObject({ revision: 1 });
    await phone.sync();
    await laptop.sync();
    await expectSame();
  });
});

describe("joining with a code", () => {
  it("saves nothing when the code finds nothing", async () => {
    expect(await joinVault(laptop.deps, code)).toEqual({ status: "not-found" });
    expect(await laptop.settings()).toBeNull();
    expect(vaults.vaults.size).toBe(0);
  });

  it("says when the data was deleted, or can't be reached", async () => {
    await phone.enable(code);
    await phone.sync();
    vaults.offline = true;
    expect(await joinVault(laptop.deps, code)).toEqual({
      status: "failed",
      problem: { kind: "offline" },
    });
    vaults.offline = false;
    await deleteVault(phone.deps);
    expect(await joinVault(laptop.deps, code)).toEqual({ status: "deleted" });
    expect(await laptop.settings()).toBeNull();
  });
});

describe("safety", () => {
  it("never replaces synced data it can't read", async () => {
    await pair();
    const { vaultId } = await deriveKeys(code);
    const vault = vaults.vaults.get(vaultId)!;
    vault.data = new Uint8Array(200).fill(1);
    await phone.answer("ar-rahman");
    const uploads = vaults.uploads();
    expect(await phone.sync()).toEqual({
      status: "failed",
      problem: { kind: "unreadable" },
    });
    expect(vaults.uploads()).toBe(uploads);
    expect(await phone.reviewIds()).toHaveLength(1);
  });

  it("explains a page without encryption", async () => {
    await phone.enable(code);
    vi.stubGlobal("crypto", { randomUUID: () => "x" });
    try {
      expect(await phone.sync()).toEqual({
        status: "failed",
        problem: { kind: "unsupported" },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("never logs or returns the code, token or vault id", async () => {
    const logged: unknown[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => {
        logged.push(...args);
      });
    }
    const outcomes: unknown[] = [];
    await phone.enable(code);
    outcomes.push(await phone.sync(), await joinVault(laptop.deps, code));
    const keys = await deriveKeys(code);
    vaults.vaults.get(keys.vaultId)!.data = new Uint8Array(50);
    outcomes.push(await phone.sync(), await joinVault(laptop.deps, code));
    vaults.offline = true;
    outcomes.push(await phone.sync(), await deleteVault(phone.deps));
    const text = JSON.stringify([logged.map(String), outcomes]);
    for (const secret of [code, keys.token, keys.vaultId]) {
      expect(text).not.toContain(secret);
    }
  });
});
