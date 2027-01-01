import { createHash, randomBytes } from "node:crypto";
import { ReadableStream } from "node:stream/web";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { networkOf } from "../../functions/lib/network";
import { startVaultApi } from "./harness";

const MAX_BYTES = 1_572_864;
const TODAY = () => Math.floor(Date.now() / 86_400_000);

let api: Awaited<ReturnType<typeof startVaultApi>>;
let nextNetwork = 0;

interface Vault {
  id: string;
  token: string;
  ip: string;
}

/** A vault nobody has created yet, on a network of its own. */
function newVault(): Vault {
  nextNetwork += 1;
  return {
    id: randomBytes(32).toString("hex"),
    token: randomBytes(32).toString("hex"),
    ip: `198.51.100.${nextNetwork}`,
  };
}

function headersFor(vault: Vault, extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer ${vault.token}`,
    "CF-Connecting-IP": vault.ip,
    ...extra,
  };
}

const get = (vault: Vault) =>
  api.fetch(`/api/vault/${vault.id}`, { headers: headersFor(vault) });

const remove = (vault: Vault) =>
  api.fetch(`/api/vault/${vault.id}`, {
    method: "DELETE",
    headers: headersFor(vault),
  });

const put = (
  vault: Vault,
  revision: number | string,
  body: Uint8Array | string = "ciphertext",
  extra: Record<string, string> = {},
) =>
  api.fetch(`/api/vault/${vault.id}`, {
    method: "PUT",
    headers: headersFor(vault, {
      "Content-Type": "application/octet-stream",
      "X-Vault-Revision": String(revision),
      ...extra,
    }),
    body,
  });

async function created(body?: Uint8Array | string): Promise<Vault> {
  const vault = newVault();
  expect((await put(vault, 0, body)).status).toBe(200);
  return vault;
}

const row = (vault: Vault) =>
  api.db
    .prepare("SELECT * FROM vaults WHERE id = ?")
    .bind(vault.id)
    .first<Record<string, unknown>>();

beforeAll(async () => {
  api = await startVaultApi();
  // Before migrations, the tables are missing: a stand-in for D1 failing.
  const response = await get(newVault());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: expect.any(String) });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  await api.migrate();
});

afterAll(() => api?.stop());

describe("reading and writing", () => {
  it("creates a vault and returns the same bytes", async () => {
    const vault = newVault();
    const body = randomBytes(5000);
    const response = await put(vault, 0, body);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ revision: 1 });

    const read = await get(vault);
    expect(read.status).toBe(200);
    expect(read.headers.get("X-Vault-Revision")).toBe("1");
    expect(read.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(Buffer.from(await read.arrayBuffer()).equals(body)).toBe(true);
  });

  it("updates from the expected revision", async () => {
    const vault = await created();
    const response = await put(vault, 1, "second");
    expect(await response.json()).toEqual({ revision: 2 });
    const read = await get(vault);
    expect(read.headers.get("X-Vault-Revision")).toBe("2");
    expect(await read.text()).toBe("second");
  });

  it("refuses a stale revision, and creating twice, with the current one", async () => {
    const vault = await created();
    await put(vault, 1, "second");
    for (const expected of [0, 1, 7]) {
      const response = await put(vault, expected, "stale");
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: expect.any(String),
        revision: 2,
      });
    }
    expect(await (await get(vault)).text()).toBe("second");
  });

  it("lets exactly one of several concurrent writers win", async () => {
    const vault = newVault();
    for (const expected of [0, 1]) {
      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, writer) =>
          put(vault, expected, `writer ${writer}`),
        ),
      );
      const statuses = responses.map((response) => response.status);
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      expect(statuses.filter((status) => status === 409)).toHaveLength(7);
      const read = await get(vault);
      expect(read.headers.get("X-Vault-Revision")).toBe(String(expected + 1));
      expect(await read.text()).toBe(`writer ${statuses.indexOf(200)}`);
    }
  });
});

describe("access", () => {
  it("stores only a hash of the token", async () => {
    const vault = await created();
    const stored = await row(vault);
    expect(stored?.token_hash).toBe(
      createHash("sha256").update(vault.token).digest("hex"),
    );
    expect(JSON.stringify(stored)).not.toContain(vault.token);
  });

  it("answers a wrong token exactly like an unknown vault", async () => {
    const vault = await created("mine");
    const intruder = { ...vault, token: randomBytes(32).toString("hex") };
    const unknown = newVault();
    for (const call of [get, remove, (v: Vault) => put(v, 1)]) {
      const wrong = await call(intruder);
      const missing = await call(unknown);
      expect(wrong.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(await wrong.text()).toBe(await missing.text());
    }
    expect((await put(intruder, 0)).status).toBe(404);
    expect(await (await get(vault)).text()).toBe("mine");
  });

  it("refuses browsers on other sites and sends no CORS headers", async () => {
    const vault = await created();
    for (const site of ["cross-site", "same-site"]) {
      const response = await api.fetch(`/api/vault/${vault.id}`, {
        headers: headersFor(vault, { "Sec-Fetch-Site": site }),
      });
      expect(response.status).toBe(403);
    }
    const preflight = await api.fetch(`/api/vault/${vault.id}`, {
      method: "OPTIONS",
      headers: { Origin: "https://elsewhere.example" },
    });
    expect(preflight.status).toBe(405);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const own = await api.fetch(`/api/vault/${vault.id}`, {
      headers: headersFor(vault, { "Sec-Fetch-Site": "same-origin" }),
    });
    expect(own.status).toBe(200);
  });
});

describe("deletion", () => {
  it("leaves an empty marker that only the right token can see", async () => {
    const vault = await created();
    expect((await remove(vault)).status).toBe(204);
    expect((await remove(vault)).status).toBe(204);
    expect((await get(vault)).status).toBe(410);
    expect((await put(vault, 0)).status).toBe(410);
    expect((await put(vault, 1)).status).toBe(410);
    expect(await row(vault)).toMatchObject({ head: null, tail: null });

    const intruder = { ...vault, token: randomBytes(32).toString("hex") };
    expect((await get(intruder)).status).toBe(404);
    expect((await remove(intruder)).status).toBe(404);
    expect((await put(intruder, 0)).status).toBe(404);
  });
});

describe("input", () => {
  it("accepts the largest vault and keeps every byte", async () => {
    const body = randomBytes(MAX_BYTES);
    const vault = await created(body);
    const read = await get(vault);
    expect(Buffer.from(await read.arrayBuffer()).equals(body)).toBe(true);
  });

  it("refuses one byte more, with or without a length header", async () => {
    const vault = newVault();
    expect((await put(vault, 0, new Uint8Array(MAX_BYTES + 1))).status).toBe(
      413,
    );
    const chunks = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_BYTES));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    const response = await api.fetch(`/api/vault/${vault.id}`, {
      method: "PUT",
      headers: headersFor(vault, {
        "Content-Type": "application/octet-stream",
        "X-Vault-Revision": "0",
      }),
      body: chunks,
      duplex: "half",
    });
    expect(response.status).toBe(413);
    expect(await row(vault)).toBeNull();
  });

  it("refuses empty and malformed requests", async () => {
    const vault = newVault();
    const responses = await Promise.all([
      put(vault, 0, ""),
      put(vault, "-1"),
      put(vault, "1.5"),
      put(vault, "01"),
      put(vault, "latest"),
      put(vault, 0, "text", { "Content-Type": "text/plain" }),
      put({ ...vault, token: "short" }, 0),
      put({ ...vault, id: vault.id.toUpperCase().replace(/^./, "A") }, 0),
      get({ ...vault, id: "not-an-id" }),
      api.fetch(`/api/vault/${vault.id}`),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: expect.any(String) });
    }
    expect(await row(vault)).toBeNull();
  });

  it("marks every kind of response as private", async () => {
    const vault = newVault();
    const responses = [
      await get(vault),
      await put(vault, 0),
      await put(vault, 0),
      await get(vault),
      await put(vault, "bad"),
      await put(vault, 1, new Uint8Array(MAX_BYTES + 1)),
      await remove(vault),
      await get(vault),
      await api.fetch(`/api/vault/${vault.id}`, { method: "POST" }),
    ];
    expect(responses.map((response) => response.status)).toEqual([
      404, 200, 409, 200, 400, 413, 204, 410, 405,
    ]);
    for (const response of responses) {
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
  });
});

describe("creation limit", () => {
  const createFrom = (ip: string) => put({ ...newVault(), ip }, 0);

  it("allows ten new vaults a day per network, even at once", async () => {
    const ip = "203.0.113.1";
    const responses = await Promise.all(
      Array.from({ length: 13 }, () => createFrom(ip)),
    );
    const refused = responses.filter((response) => response.status === 429);
    expect(responses.filter((response) => response.ok)).toHaveLength(10);
    expect(refused).toHaveLength(3);
    const wait = Number(refused[0].headers.get("Retry-After"));
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(86_400);
    expect((await createFrom("203.0.113.2")).status).toBe(200);
  });

  it("doesn't count updates or repeated creation of one vault", async () => {
    const vault = await created();
    for (let revision = 1; revision <= 12; revision += 1) {
      expect((await put(vault, revision)).status).toBe(200);
      expect((await put(vault, 0)).status).toBe(409);
    }
    expect((await createFrom(vault.ip)).status).toBe(200);
  });

  it("counts a whole IPv6 /64 as one network", async () => {
    for (let host = 1; host <= 10; host += 1) {
      expect((await createFrom(`2001:db8:0:1::${host}`)).status).toBe(200);
    }
    expect((await createFrom("2001:db8:0:1:ffff::1")).status).toBe(429);
    expect((await createFrom("2001:db8:0:2::1")).status).toBe(200);
  });

  it("stores no address, and forgets earlier days' keys and counts", async () => {
    await api.db.batch([
      api.db
        .prepare("INSERT INTO creation_keys VALUES (?, 'old')")
        .bind(TODAY() - 1),
      api.db
        .prepare("INSERT INTO creation_counts VALUES (?, 'old', 3)")
        .bind(TODAY() - 1),
    ]);
    const vault = await created();
    await vi.waitFor(async () => {
      const { results: keys } = await api.db
        .prepare("SELECT day FROM creation_keys")
        .all();
      const { results: counts } = await api.db
        .prepare("SELECT day, network FROM creation_counts")
        .all<{ day: number; network: string }>();
      expect(keys).toEqual([{ day: TODAY() }]);
      expect(counts.every(({ day }) => day === TODAY())).toBe(true);
      expect(
        counts.every(({ network }) => /^[0-9a-f]{64}$/.test(network)),
      ).toBe(true);
      expect(JSON.stringify(counts)).not.toContain(vault.ip);
    });
  });

  it("groups addresses by network", () => {
    expect(networkOf("192.0.2.7")).toBe("192.0.2.7");
    expect(networkOf("::ffff:192.0.2.7")).toBe("192.0.2.7");
    expect(networkOf("::1")).toBe("0:0:0:0");
    expect(networkOf("2001:0DB8:0000:0001:a:b:c:d")).toBe("2001:db8:0:1");
    expect(networkOf("2001:db8::a:b:c:d")).toBe("2001:db8:0:0");
    expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0");
    expect(networkOf("64:ff9b::192.0.2.1")).toBe("64:ff9b:0:0");
  });
});

describe("unused vaults", () => {
  const setLastUsed = (vault: Vault, day: number) =>
    api.db
      .prepare("UPDATE vaults SET last_used_day = ? WHERE id = ?")
      .bind(day, vault.id)
      .run();

  it("records reading as use, once a day", async () => {
    const vault = await created();
    await setLastUsed(vault, TODAY() - 300);
    await get(vault);
    await vi.waitFor(async () =>
      expect((await row(vault))?.last_used_day).toBe(TODAY()),
    );
    expect((await row(vault))?.revision).toBe(1);
  });

  it("removes vaults unused for a year, in batches, on creation", async () => {
    const old = await Promise.all(Array.from({ length: 25 }, () => created()));
    const recent = await created();
    for (const vault of old) await setLastUsed(vault, TODAY() - 366);
    await setLastUsed(recent, TODAY() - 365);
    const remaining = async () =>
      (await Promise.all(old.map(row))).filter(Boolean).length;

    await created();
    await vi.waitFor(async () => expect(await remaining()).toBe(5));
    await created();
    await vi.waitFor(async () => expect(await remaining()).toBe(0));
    expect(await row(recent)).not.toBeNull();
  });
});

it("never logs an id or token", async () => {
  const vault = await created();
  await api.db.prepare("ALTER TABLE vaults RENAME TO hidden").run();
  expect((await get(vault)).status).toBe(503);
  expect((await put(vault, 1)).status).toBe(503);
  await api.db.prepare("ALTER TABLE hidden RENAME TO vaults").run();
  await vi.waitFor(() =>
    expect(api.logs.join("")).toContain("Vault storage failed"),
  );
  expect(api.logs.join("")).not.toMatch(/[0-9a-f]{64}/);
});
