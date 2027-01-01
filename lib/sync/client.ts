import { BASE_PATH } from "@/lib/site";
import type { SyncKeys } from "./crypto";

/**
 * The Vault API (functions/api/vault/[id].ts). Failures are returned, never
 * thrown, and carry no address or token, so they are safe to report.
 */

export type VaultError =
  /** No such vault, or the token is wrong: the API doesn't say which. */
  | { kind: "not-found" }
  | { kind: "deleted" }
  | { kind: "conflict" }
  | { kind: "too-large" }
  /** Too many new vaults from this network today. */
  | { kind: "rate-limited"; retryAfterMs: number | null }
  | { kind: "unavailable"; retryAfterMs: number | null }
  | { kind: "network" }
  | { kind: "timeout" }
  | { kind: "unexpected"; status: number };

export type VaultResult<T> =
  ({ ok: true } & T) | { ok: false; error: VaultError };

type VaultKeys = Pick<SyncKeys, "vaultId" | "token">;

export interface VaultClient {
  get(
    keys: VaultKeys,
  ): Promise<VaultResult<{ data: Uint8Array<ArrayBuffer>; revision: number }>>;
  /** `expected` is the revision being replaced; 0 creates the vault. */
  put(
    keys: VaultKeys,
    data: Uint8Array<ArrayBuffer>,
    expected: number,
  ): Promise<VaultResult<{ revision: number }>>;
  remove(keys: VaultKeys): Promise<VaultResult<object>>;
}

const TIMEOUT_MS = 30_000;
const REVISION_HEADER = "X-Vault-Revision";

function retryAfterMs(response: Response): number | null {
  const seconds = Number(response.headers.get("Retry-After") ?? NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

function errorFor(response: Response): VaultError {
  switch (response.status) {
    case 404:
      return { kind: "not-found" };
    case 409:
      return { kind: "conflict" };
    case 410:
      return { kind: "deleted" };
    case 413:
      return { kind: "too-large" };
    case 429:
      return { kind: "rate-limited", retryAfterMs: retryAfterMs(response) };
    case 503:
      return { kind: "unavailable", retryAfterMs: retryAfterMs(response) };
    default:
      return { kind: "unexpected", status: response.status };
  }
}

const isRevision = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;

export function createVaultClient({
  fetch: send = (...args) => fetch(...args),
  timeoutMs = TIMEOUT_MS,
}: { fetch?: typeof fetch; timeoutMs?: number } = {}): VaultClient {
  async function call<T>(
    keys: VaultKeys,
    init: RequestInit,
    read: (response: Response) => Promise<T | null>,
  ): Promise<VaultResult<T>> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      const response = await send(`${BASE_PATH}/api/vault/${keys.vaultId}`, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${keys.token}` },
        cache: "no-store",
        // The token must not follow a redirect to somewhere else.
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: abort.signal,
      });
      if (!response.ok) return { ok: false, error: errorFor(response) };
      const value = await read(response);
      // For example, a static host answering with a web page.
      return value === null
        ? {
            ok: false,
            error: { kind: "unexpected", status: response.status },
          }
        : { ok: true, ...value };
    } catch {
      return {
        ok: false,
        error: { kind: abort.signal.aborted ? "timeout" : "network" },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    get: (keys) =>
      call(keys, { method: "GET" }, async (response) => {
        const revision = Number(response.headers.get(REVISION_HEADER));
        if (!isRevision(revision)) return null;
        return { data: new Uint8Array(await response.arrayBuffer()), revision };
      }),
    put: (keys, data, expected) =>
      call(
        keys,
        {
          method: "PUT",
          body: data,
          headers: {
            "Content-Type": "application/octet-stream",
            [REVISION_HEADER]: String(expected),
          },
        },
        async (response) => {
          const body: unknown = await response.json().catch(() => null);
          const revision = (body as { revision?: unknown } | null)?.revision;
          return isRevision(revision) ? { revision } : null;
        },
      ),
    remove: (keys) =>
      call(keys, { method: "DELETE" }, async (response) =>
        response.status === 204 ? {} : null,
      ),
  };
}
