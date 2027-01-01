"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useProgress } from "@/hooks/use-progress";
import {
  INERT_SYNC,
  SyncContext,
  type SyncContextValue,
} from "@/hooks/use-sync";
import { SYNC_ENABLED } from "@/lib/site";
import type { SyncSettings } from "@/lib/storage/progress-repository";
import { createVaultClient, type VaultClient } from "@/lib/sync/client";
import { isCryptoAvailable } from "@/lib/sync/crypto";
import {
  deleteVault,
  enableSync,
  joinVault,
  runSync,
  withSyncLock,
  type SyncDeps,
  type SyncOutcome,
  type SyncProblem,
} from "@/lib/sync/engine";

const CHANGE_DELAY_MS = 10_000;
/** Switching back and forth between apps shouldn't sync every time. */
const RETURN_INTERVAL_MS = 15_000;
const RETRY_BASE_MS = 30_000;
const RETRY_MAX_MS = 30 * 60_000;
/** When the service is over its quota, trying again soon can't help. */
const PAUSE_MS = 15 * 60_000;
const DAY_MS = 86_400_000;

/** How long to wait before trying again, or null when it wouldn't help. */
function retryDelay(problem: SyncProblem, failures: number): number | null {
  if (problem.kind === "unsupported") return null;
  const backoff = Math.min(RETRY_BASE_MS * 2 ** (failures - 1), RETRY_MAX_MS);
  if (problem.kind === "paused" || problem.kind === "creation-limit") {
    const asked = problem.retryAfterMs ?? PAUSE_MS;
    return Math.min(Math.max(asked, backoff), DAY_MS);
  }
  return backoff;
}

/**
 * Syncs in the background while sync is on. Mount it inside ProgressProvider.
 * Without the sync service it renders its children and does nothing else.
 */
export function SyncProvider({
  children,
  client,
}: {
  children: ReactNode;
  client?: VaultClient;
}) {
  if (!SYNC_ENABLED)
    return <SyncContext value={INERT_SYNC}>{children}</SyncContext>;
  return <ActiveSyncProvider client={client}>{children}</ActiveSyncProvider>;
}

function ActiveSyncProvider({
  children,
  client: givenClient,
}: {
  children: ReactNode;
  client?: VaultClient;
}) {
  const { status, changeCount, sync: storage } = useProgress();
  const ready = status === "ready";
  const [client] = useState(() => givenClient ?? createVaultClient());
  const deps = useMemo<SyncDeps>(
    () => ({ storage, client, now: () => new Date() }),
    [storage, client],
  );

  const [settings, setSettings] = useState<SyncSettings | null>();
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  /** A new object each time, so that equal delays still start again. */
  const [retry, setRetry] = useState<{ delay: number } | null>(null);
  const supported = isCryptoAvailable();

  const current = useRef<Promise<SyncOutcome> | null>(null);
  const failures = useRef(0);
  /** Background syncs wait until then; Sync now doesn't. */
  const pausedUntil = useRef(0);
  const lastRunAt = useRef(0);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const stored = await storage.getSyncSettings();
      if (mounted.current) setSettings(stored);
    } catch {
      // Keep what is shown; the next sync reports storage problems.
    }
  }, [storage]);

  /** Starts a sync, or joins the one already running in this tab. */
  const run = useCallback((): Promise<SyncOutcome> => {
    if (current.current) return current.current;
    setRetry(null);

    const attempt = async () => {
      const before = await storage.getSyncSettings().catch(() => null);
      if (before?.enabled && mounted.current) setRunning(true);
      const outcome = await withSyncLock(() => runSync(deps));
      lastRunAt.current = Date.now();
      return outcome;
    };
    const finished = attempt()
      .catch((): SyncOutcome => ({
        status: "failed",
        problem: { kind: "service" },
      }))
      .then(async (outcome) => {
        current.current = null;
        await refresh();
        if (!mounted.current) return outcome;
        setRunning(false);
        if (outcome.status !== "failed") {
          failures.current = 0;
          pausedUntil.current = 0;
          setProblem(null);
          return outcome;
        }
        failures.current += 1;
        setProblem(outcome.problem);
        const delay = retryDelay(outcome.problem, failures.current);
        // Coming back online or returning to the app is worth a try at once.
        pausedUntil.current =
          outcome.problem.kind === "offline"
            ? 0
            : Date.now() + (delay ?? Infinity);
        setRetry(delay === null ? null : { delay });
        return outcome;
      });
    current.current = finished;
    return finished;
  }, [storage, deps, refresh]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!retry) return;
    const id = setTimeout(() => void run(), retry.delay);
    return () => clearTimeout(id);
  }, [retry, run]);

  useEffect(() => {
    if (!ready) return;
    const runInBackground = () => {
      if (Date.now() >= pausedUntil.current) void run();
    };
    runInBackground();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRunAt.current < RETURN_INTERVAL_MS) return;
      runInBackground();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", runInBackground);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", runInBackground);
    };
  }, [ready, run]);

  // Merging doesn't raise changeCount, so a sync never schedules another.
  const syncedCount = useRef(changeCount);
  useEffect(() => {
    if (!ready || changeCount === syncedCount.current) return;
    const id = setTimeout(async () => {
      syncedCount.current = changeCount;
      // A sync already running may have read progress before this change.
      await current.current;
      if (mounted.current && Date.now() >= pausedUntil.current) void run();
    }, CHANGE_DELAY_MS);
    return () => clearTimeout(id);
  }, [ready, changeCount, run]);

  /** Syncs from a clean slate once the running sync, if any, has finished. */
  const restart = useCallback(async () => {
    await current.current;
    failures.current = 0;
    pausedUntil.current = 0;
    setProblem(null);
    await refresh();
    return run();
  }, [refresh, run]);

  const value = useMemo<SyncContextValue>(
    () => ({
      available: true,
      supported,
      settings,
      running,
      problem,
      refresh,
      syncNow: run,
      turnOn: async (code) => {
        await enableSync(storage, code);
        return restart();
      },
      join: async (code) => {
        const outcome = await withSyncLock(() => joinVault(deps, code));
        if (outcome.status === "joined") await restart();
        return outcome;
      },
      resume: async () => {
        const stored = await storage.getSyncSettings();
        if (!stored) return { status: "off" };
        await storage.saveSyncSettings({
          ...stored,
          enabled: true,
          offReason: undefined,
        });
        return restart();
      },
      turnOff: async () => {
        // Not behind the lock: a running sync notices and stops by itself.
        const stored = await storage.getSyncSettings();
        if (stored) {
          await storage.patchSyncSettings(stored.code, {
            enabled: false,
            offReason: "manual",
          });
        }
        setRetry(null);
        setProblem(null);
        await refresh();
      },
      deleteRemote: async () => {
        const outcome = await withSyncLock(() => deleteVault(deps));
        if (outcome.status === "deleted") {
          setRetry(null);
          setProblem(null);
        }
        await refresh();
        return outcome;
      },
    }),
    [
      supported,
      settings,
      running,
      problem,
      refresh,
      run,
      restart,
      storage,
      deps,
    ],
  );

  return <SyncContext value={value}>{children}</SyncContext>;
}
