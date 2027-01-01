import { act, render, screen } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProgressProvider } from "@/components/providers/progress-provider";
import { SyncProvider } from "@/components/providers/sync-provider";
import { useProgress } from "@/hooks/use-progress";
import { useSync } from "@/hooks/use-sync";
import { IndexedDbProgressRepository } from "@/lib/storage/indexeddb-progress-repository";
import { createSyncCode } from "@/lib/sync/code";
import { enableSync, runSync } from "@/lib/sync/engine";
import { FakeVaults, makeCard } from "../unit/sync/fixtures";

const site = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/lib/site", async (original) => ({
  ...(await original<typeof import("@/lib/site")>()),
  get SYNC_ENABLED() {
    return site.enabled;
  },
}));

let vaults: FakeVaults;
let repo: IndexedDbProgressRepository;
let progress: ReturnType<typeof useProgress>;
let sync: ReturnType<typeof useSync>;

function Probe() {
  const currentProgress = useProgress();
  const currentSync = useSync();
  useLayoutEffect(() => {
    progress = currentProgress;
    sync = currentSync;
  });
  return (
    <p>
      {currentProgress.status} {currentProgress.nameCards.size}{" "}
      {currentSync.problem?.kind ?? "fine"}{" "}
      {currentSync.settings?.lastSyncedAt ? "synced" : "never"}
    </p>
  );
}

const start = () =>
  render(
    <ProgressProvider repository={repo}>
      <SyncProvider client={vaults}>
        <Probe />
      </SyncProvider>
    </ProgressProvider>,
  );

/** Waits in real time until nothing has happened for a moment. */
const realTimeout = globalThis.setTimeout;
async function settle() {
  let seen = "";
  for (let quiet = 0, round = 0; quiet < 5; quiet++, round++) {
    if (round > 200) throw new Error("Never settled");
    // One act per step, because React applies updates when each one ends.
    await act(() => new Promise((resolve) => realTimeout(resolve, 10)));
    const now = `${progress.status} ${sync.running} ${vaults.calls.length}`;
    if (now !== seen || sync.running) quiet = 0;
    seen = now;
  }
}
const pass = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await settle();
};
const show = (state: "visible" | "hidden") => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};
const gets = () => vaults.calls.filter((method) => method === "GET").length;

beforeEach(async () => {
  site.enabled = true;
  vaults = new FakeVaults();
  repo = new IndexedDbProgressRepository(crypto.randomUUID());
  await enableSync(repo, createSyncCode());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("background sync", () => {
  it("runs on open, and a merge doesn't start another", async () => {
    const other = new IndexedDbProgressRepository(crypto.randomUUID());
    await other.saveCardState(makeCard("ar-rahman"));
    await other.saveSyncSettings(await repo.getSyncSettings());
    await runSync({ storage: other, client: vaults, now: () => new Date() });
    vaults.calls.length = 0;

    start();
    await settle();
    expect(screen.getByText("ready 1 fine synced")).toBeVisible();
    await pass(120_000);
    expect(vaults.calls).toEqual(["GET"]);
  });

  it("waits 10 seconds after the last change", async () => {
    start();
    await settle();
    vaults.calls.length = 0;
    await act(() => progress.introduce("ar-rahman"));
    await pass(8_000);
    await act(() => progress.introduce("ar-rahim"));
    await pass(8_000);
    expect(vaults.calls).toEqual([]);
    await pass(2_000);
    expect(vaults.calls).toEqual(["GET", "PUT"]);
    await pass(120_000);
    expect(vaults.calls).toHaveLength(2);
  });

  it("runs when the learner returns, but not on every switch", async () => {
    start();
    await settle();
    expect(gets()).toBe(1);
    show("visible");
    await settle();
    expect(gets()).toBe(1);
    await pass(20_000);
    show("hidden");
    show("visible");
    await settle();
    expect(gets()).toBe(2);
  });

  it("retries with growing gaps, and at once when back online", async () => {
    vaults.offline = true;
    start();
    await settle();
    expect(screen.getByText("ready 0 offline never")).toBeVisible();
    await pass(30_000);
    expect(gets()).toBe(2);
    await pass(30_000);
    expect(gets()).toBe(2);
    await pass(30_000);
    expect(gets()).toBe(3);
    vaults.offline = false;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(screen.getByText("ready 0 fine synced")).toBeVisible();
  });

  it("rests when the service asks, except for Sync now", async () => {
    const { get } = vaults;
    const busy = vi.fn<typeof get>(async () => ({
      ok: false,
      error: { kind: "unavailable", retryAfterMs: 3_600_000 },
    }));
    vaults.get = busy;
    start();
    await settle();
    await act(() => progress.introduce("ar-rahman"));
    await pass(60_000);
    show("visible");
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(busy).toHaveBeenCalledTimes(1);
    await act(async () => void sync.syncNow());
    await settle();
    expect(busy).toHaveBeenCalledTimes(2);

    vaults.get = get;
    await pass(3_600_000);
    expect(vaults.uploads()).toBe(1);
  });

  it("runs once when asked several times at once", async () => {
    start();
    await settle();
    const before = gets();
    await act(async () => {
      void sync.syncNow();
      void sync.syncNow();
    });
    await settle();
    expect(gets()).toBe(before + 1);
  });

  it("notices when an import turns sync off", async () => {
    start();
    await settle();
    await act(async () => {
      await progress.replaceProgress(await progress.exportSnapshot());
      await sync.refresh();
    });
    expect(sync.settings).toMatchObject({
      enabled: false,
      offReason: "import",
    });
    vaults.calls.length = 0;
    await act(() => progress.introduce("ar-rahman"));
    await pass(120_000);
    expect(vaults.calls).toEqual([]);
  });

  it("does nothing in a build without the service", async () => {
    site.enabled = false;
    start();
    await settle();
    expect(progress.status).toBe("ready");
    await act(() => progress.introduce("ar-rahman"));
    await pass(60_000);
    expect(sync.available).toBe(false);
    expect(vaults.calls).toEqual([]);
  });
});
