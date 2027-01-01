import type { ProgressRepository } from "@/lib/storage/progress-repository";
import type { VaultClient, VaultError, VaultResult } from "./client";
import { deriveKeys, isCryptoAvailable, SealError } from "./crypto";
import {
  hasUnsyncedChanges,
  PayloadTooLargeError,
  sealProgress,
  unsealProgress,
  type SyncPayload,
} from "./payload";

/**
 * Keeps this device and its vault equal: pull, merge, then upload only if
 * this device has something the vault lacks. Local progress is only ever
 * merged into, so stopping at any point loses nothing.
 */

export type SyncStorage = Pick<
  ProgressRepository,
  | "getSyncSettings"
  | "saveSyncSettings"
  | "patchSyncSettings"
  | "exportSnapshot"
  | "mergeSnapshot"
>;

export interface SyncDeps {
  storage: SyncStorage;
  client: VaultClient;
  now: () => Date;
}

/** Why sync isn't up to date. None of these affect progress on the device. */
export type SyncProblem =
  | { kind: "offline" }
  /** The service asked for a pause, or its free quota ran out. */
  | { kind: "paused"; retryAfterMs: number | null }
  /** Too many new codes were created from this network today. */
  | { kind: "creation-limit"; retryAfterMs: number | null }
  /** Other devices kept saving first. */
  | { kind: "busy" }
  | { kind: "unreadable" }
  | { kind: "newer-version" }
  | { kind: "too-large" }
  | { kind: "unsupported" }
  /** Local storage failed. */
  | { kind: "storage" }
  | { kind: "service" };

export type SyncOutcome =
  | { status: "synced"; uploaded: boolean }
  /** Sync is off, or was turned off while this ran. */
  | { status: "off" }
  /** The synced data was deleted, so sync was turned off here too. */
  | { status: "deleted" }
  | { status: "failed"; problem: SyncProblem };

export type JoinOutcome =
  | { status: "joined" }
  | { status: "not-found" }
  | { status: "deleted" }
  | { status: "failed"; problem: SyncProblem };

export type DeleteOutcome =
  { status: "deleted" } | { status: "failed"; problem: SyncProblem };

/** The first try, then up to three more after another device saved first. */
const ATTEMPTS = 4;

const failed = (problem: SyncProblem) => ({
  status: "failed" as const,
  problem,
});

function problemFor(error: VaultError): SyncProblem {
  switch (error.kind) {
    case "network":
    case "timeout":
      return { kind: "offline" };
    case "unavailable":
      return { kind: "paused", retryAfterMs: error.retryAfterMs };
    case "rate-limited":
      return { kind: "creation-limit", retryAfterMs: error.retryAfterMs };
    case "conflict":
      return { kind: "busy" };
    case "too-large":
      return { kind: "too-large" };
    default:
      return { kind: "service" };
  }
}

function problemFrom(error: unknown): SyncProblem {
  if (error instanceof SealError) return { kind: error.reason };
  if (error instanceof PayloadTooLargeError) return { kind: "too-large" };
  return { kind: "storage" };
}

export async function runSync(deps: SyncDeps): Promise<SyncOutcome> {
  if (!isCryptoAvailable()) return failed({ kind: "unsupported" });
  try {
    return await pullMergePush(deps);
  } catch (error) {
    return failed(problemFrom(error));
  }
}

async function pullMergePush({
  storage,
  client,
  now,
}: SyncDeps): Promise<SyncOutcome> {
  const settings = await storage.getSyncSettings();
  if (!settings?.enabled) return { status: "off" };
  const { code } = settings;
  const keys = await deriveKeys(code);

  const finish = async (
    revision: number,
    uploaded: boolean,
  ): Promise<SyncOutcome> =>
    (await storage.patchSyncSettings(code, {
      revision,
      lastSyncedAt: now().toISOString(),
    }))
      ? { status: "synced", uploaded }
      : { status: "off" };
  const turnOff = async (): Promise<SyncOutcome> =>
    (await storage.patchSyncSettings(code, {
      enabled: false,
      offReason: "deleted",
    }))
      ? { status: "deleted" }
      : { status: "off" };

  let last: VaultError = { kind: "conflict" };
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const pulled = await client.get(keys);
    let remote: SyncPayload | null = null;
    // A missing vault is created, including one that was there before.
    let expected = 0;
    if (pulled.ok) {
      remote = await unsealProgress(keys, pulled.data);
      expected = pulled.revision;
      const merged = await storage.mergeSnapshot(remote.snapshot, code);
      if (merged === null) return { status: "off" };
    } else if (pulled.error.kind === "deleted") {
      return turnOff();
    } else if (pulled.error.kind !== "not-found") {
      return failed(problemFor(pulled.error));
    }

    const local = await storage.exportSnapshot();
    if (remote && !hasUnsyncedChanges(local, remote)) {
      return finish(expected, false);
    }
    const sealed = await sealProgress(keys, local, now(), remote?.trimmed);
    // An import turns sync off, and what was just exported may be its data.
    if (!(await storage.patchSyncSettings(code, {}))) return { status: "off" };

    const pushed = await client.put(keys, sealed, expected);
    if (pushed.ok) return finish(pushed.revision, true);
    if (pushed.error.kind === "deleted") return turnOff();
    // Another device saved first, or the vault was removed since the pull.
    last = pushed.error;
    if (last.kind !== "conflict" && last.kind !== "not-found") break;
  }
  return failed(problemFor(last));
}

/**
 * Turns sync on with a code from another device. Nothing is saved unless the
 * code opens existing synced data, so a wrong code can't start an empty vault.
 */
export async function joinVault(
  { storage, client }: SyncDeps,
  code: string,
): Promise<JoinOutcome> {
  if (!isCryptoAvailable()) return failed({ kind: "unsupported" });
  try {
    const keys = await deriveKeys(code);
    const found = await client.get(keys);
    if (!found.ok) {
      const { kind } = found.error;
      return kind === "not-found" || kind === "deleted"
        ? { status: kind }
        : failed(problemFor(found.error));
    }
    await unsealProgress(keys, found.data);
    await enableSync(storage, code);
    return { status: "joined" };
  } catch (error) {
    return failed(problemFrom(error));
  }
}

export function enableSync(storage: SyncStorage, code: string): Promise<void> {
  return storage.saveSyncSettings({
    code,
    enabled: true,
    revision: 0,
    lastSyncedAt: null,
  });
}

/** Deletes the vault and forgets its code. Progress on the device is kept. */
export async function deleteVault({
  storage,
  client,
}: SyncDeps): Promise<DeleteOutcome> {
  if (!isCryptoAvailable()) return failed({ kind: "unsupported" });
  try {
    const settings = await storage.getSyncSettings();
    if (!settings) return { status: "deleted" };
    const removed: VaultResult<object> = await client.remove(
      await deriveKeys(settings.code),
    );
    // A vault that is already gone is what the learner asked for.
    if (
      !removed.ok &&
      removed.error.kind !== "not-found" &&
      removed.error.kind !== "deleted"
    ) {
      return failed(problemFor(removed.error));
    }
    const current = await storage.getSyncSettings();
    if (current?.code === settings.code) await storage.saveSyncSettings(null);
    return { status: "deleted" };
  } catch (error) {
    return failed(problemFrom(error));
  }
}

const LOCK_NAME = "khn-sync";

/** Runs one sync operation at a time across tabs, where the browser can. */
export function withSyncLock<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks ? (locks.request(LOCK_NAME, work) as Promise<T>) : work();
}
