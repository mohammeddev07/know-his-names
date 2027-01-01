import { describe, expect, it, vi } from "vitest";
import { createVaultClient } from "@/lib/sync/client";

vi.mock("@/lib/site", async (original) => ({
  ...(await original<typeof import("@/lib/site")>()),
  BASE_PATH: "/sub",
}));

const keys = { vaultId: "a".repeat(64), token: "b".repeat(64) };
const data = Uint8Array.from([1, 2, 3]);

function clientWith(response: Response | (() => Promise<Response>)) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    typeof response === "function" ? response() : response,
  );
  return { fetch, client: createVaultClient({ fetch, timeoutMs: 20 }) };
}

describe("vault client", () => {
  it("reads a vault under the app's sub-path, with the token in a header", async () => {
    const { client, fetch } = clientWith(
      new Response(data, { headers: { "X-Vault-Revision": "4" } }),
    );
    expect(await client.get(keys)).toEqual({ ok: true, data, revision: 4 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(`/sub/api/vault/${keys.vaultId}`);
    expect(init?.headers).toMatchObject({
      Authorization: `Bearer ${keys.token}`,
    });
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
  });

  it("writes with the expected revision", async () => {
    const { client, fetch } = clientWith(Response.json({ revision: 1 }));
    expect(await client.put(keys, data, 0)).toEqual({ ok: true, revision: 1 });
    expect(fetch.mock.calls[0][1]).toMatchObject({
      method: "PUT",
      body: data,
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Vault-Revision": "0",
      },
    });
  });

  it("deletes", async () => {
    const { client } = clientWith(new Response(null, { status: 204 }));
    expect(await client.remove(keys)).toEqual({ ok: true });
  });

  it.each([
    [404, { kind: "not-found" }],
    [409, { kind: "conflict" }],
    [410, { kind: "deleted" }],
    [413, { kind: "too-large" }],
    [429, { kind: "rate-limited", retryAfterMs: 60_000 }],
    [503, { kind: "unavailable", retryAfterMs: 60_000 }],
    [500, { kind: "unexpected", status: 500 }],
  ])("explains %i", async (status, error) => {
    const { client } = clientWith(
      Response.json({}, { status, headers: { "Retry-After": "60" } }),
    );
    expect(await client.put(keys, data, 1)).toEqual({ ok: false, error });
  });

  it("doesn't take a web page for a vault", async () => {
    const page = () => Promise.resolve(new Response("<!doctype html>"));
    const { client } = clientWith(page);
    const error = { kind: "unexpected", status: 200 };
    expect(await client.get(keys)).toEqual({ ok: false, error });
    expect(await client.put(keys, data, 1)).toEqual({ ok: false, error });
    expect(await client.remove(keys)).toEqual({ ok: false, error });
  });

  it("tells a slow answer from no connection", async () => {
    const offline = clientWith(() => Promise.reject(new TypeError("failed")));
    expect(await offline.client.get(keys)).toEqual({
      ok: false,
      error: { kind: "network" },
    });
    const slow = createVaultClient({
      timeoutMs: 5,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          ),
        ),
    });
    expect(await slow.get(keys)).toEqual({
      ok: false,
      error: { kind: "timeout" },
    });
  });
});
