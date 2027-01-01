"use client";

import { createContext, useContext } from "react";
import type {
  DeleteOutcome,
  JoinOutcome,
  SyncOutcome,
  SyncProblem,
} from "@/lib/sync/engine";
import type { SyncSettings } from "@/lib/storage/progress-repository";

/** Optional sync, for the UI. Learning never waits for any of this. */
export interface SyncContextValue {
  /** False in builds without the sync service, where it is never mentioned. */
  available: boolean;
  /** False when this browser or page can't encrypt. */
  supported: boolean;
  /** Undefined until read from storage; null when there is no code here. */
  settings: SyncSettings | null | undefined;
  running: boolean;
  /** Why the last attempt failed; null once one succeeds. */
  problem: SyncProblem | null;
  syncNow(): Promise<SyncOutcome>;
  /** Turns sync on with a new code, replacing any code stored here. */
  turnOn(code: string): Promise<SyncOutcome>;
  /** Turns sync on with a code from another device. */
  join(code: string): Promise<JoinOutcome>;
  /** Turns sync back on with the code stored here. */
  resume(): Promise<SyncOutcome>;
  turnOff(): Promise<void>;
  deleteRemote(): Promise<DeleteOutcome>;
  /** Re-reads the settings after something else, like an import, changed them. */
  refresh(): Promise<void>;
}

const off = async () => ({ status: "off" }) as const;
const nothing = async () => {};
const unsupported = async () =>
  ({ status: "failed", problem: { kind: "unsupported" } }) as const;

/** Without a provider, or without the service, sync simply isn't there. */
export const INERT_SYNC: SyncContextValue = {
  available: false,
  supported: false,
  settings: null,
  running: false,
  problem: null,
  syncNow: off,
  turnOn: off,
  join: unsupported,
  resume: off,
  turnOff: nothing,
  deleteRemote: unsupported,
  refresh: nothing,
};

export const SyncContext = createContext<SyncContextValue>(INERT_SYNC);

export function useSync(): SyncContextValue {
  return useContext(SyncContext);
}
