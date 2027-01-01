import { networkOf } from "../../lib/network";

/*
 * Encrypted vault storage for optional sync. The contract:
 *
 * - GET     200 ciphertext + X-Vault-Revision, 404 unknown, 410 deleted
 * - PUT     200 {revision}, 409 stale or already exists, 413, 429
 * - DELETE  204, also when it was already deleted
 *
 * A wrong token always looks like an unknown vault. Never log an id or token.
 */

interface Env {
  DB: D1Database;
}

interface VaultState {
  revision: number;
  deleted: number;
}

const MAX_BYTES = 1_572_864;
/** Where the ciphertext is split; see migrations/0001_vaults.sql. */
const HEAD_BYTES = MAX_BYTES / 2;
const CREATIONS_PER_DAY = 10;
const UNUSED_DAYS = 365;
/** Keeps one creation from spending much of D1's daily write allowance. */
const PURGE_BATCH = 20;
const DAY_MS = 86_400_000;
const DAY_SECONDS = DAY_MS / 1000;

const HEX_256 = /^[0-9a-f]{64}$/;
const REVISION = /^(0|[1-9][0-9]{0,14})$/;

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
};

function json(
  status: number,
  body: Record<string, unknown>,
  headers?: Record<string, string>,
): Response {
  return Response.json(body, { status, headers: { ...HEADERS, ...headers } });
}

const malformed = (what: string) => json(400, { error: `Invalid ${what}` });
const notFound = () => json(404, { error: "Not found" });
const deleted = () => json(410, { error: "Deleted" });
const tooLarge = () => json(413, { error: "Too large" });

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return new Uint8Array(digest).toHex();
}

async function hmac(keyHex: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.fromHex(keyHex),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(text),
  );
  return new Uint8Array(mac).toHex();
}

/** The request body, or null as soon as it passes the size limit. */
async function readBody(request: Request): Promise<Uint8Array | null> {
  // Only a shortcut: the header can be missing or wrong, so bytes are counted.
  if (Number(request.headers.get("Content-Length")) > MAX_BYTES) return null;
  if (!request.body) return new Uint8Array();

  const reader: ReadableStreamDefaultReader<Uint8Array> =
    request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/*
 * Every query matches the token's hash in SQL. Timing can't help a guesser:
 * they would need to choose tokens by their SHA-256, and a wrong token takes
 * the same path as an unknown vault.
 */

function findState(
  db: D1Database,
  id: string,
  tokenHash: string,
): Promise<VaultState | null> {
  return db
    .prepare(
      `SELECT revision, head IS NULL AS deleted FROM vaults
       WHERE id = ?1 AND token_hash = ?2`,
    )
    .bind(id, tokenHash)
    .first<VaultState>();
}

function conflictFor(state: VaultState): Response {
  if (state.deleted) return deleted();
  return json(409, { error: "Conflict", revision: state.revision });
}

/** Removes earlier days' address hashes, and the keys that made them. */
function forgetNetworks(db: D1Database, today: number): D1PreparedStatement[] {
  return [
    db.prepare("DELETE FROM creation_keys WHERE day < ?1").bind(today),
    db.prepare("DELETE FROM creation_counts WHERE day < ?1").bind(today),
  ];
}

async function read(
  db: D1Database,
  id: string,
  tokenHash: string,
  today: number,
  later: (statements: D1PreparedStatement[]) => void,
): Promise<Response> {
  // D1 returns a BLOB as an array of numbers, which is slow enough at this size
  // to pass the free plan's 10 ms of CPU time. Hex avoids that.
  const vault = await db
    .prepare(
      `SELECT revision, last_used_day, hex(head) AS head, hex(tail) AS tail,
              head IS NULL AS deleted
       FROM vaults WHERE id = ?1 AND token_hash = ?2`,
    )
    .bind(id, tokenHash)
    .first<
      VaultState & { last_used_day: number; head: string; tail: string }
    >();
  if (!vault) return notFound();
  if (vault.deleted) return deleted();

  // Reading counts as use, but is recorded at most once a day.
  if (vault.last_used_day < today) {
    later([
      db
        .prepare(
          `UPDATE vaults SET last_used_day = ?1
           WHERE id = ?2 AND last_used_day < ?1`,
        )
        .bind(today, id),
      ...forgetNetworks(db, today),
    ]);
  }

  const head = Uint8Array.fromHex(vault.head);
  const tail = Uint8Array.fromHex(vault.tail);
  const body = new Uint8Array(head.byteLength + tail.byteLength);
  body.set(head);
  body.set(tail, head.byteLength);
  return new Response(body, {
    headers: {
      ...HEADERS,
      "Content-Type": "application/octet-stream",
      "X-Vault-Revision": String(vault.revision),
    },
  });
}

async function update(
  db: D1Database,
  id: string,
  tokenHash: string,
  expected: number,
  body: Uint8Array,
  today: number,
): Promise<Response> {
  const updated = await db
    .prepare(
      `UPDATE vaults
       SET head = unhex(?1), tail = unhex(?2), revision = revision + 1,
           last_used_day = ?3
       WHERE id = ?4 AND token_hash = ?5 AND revision = ?6
         AND head IS NOT NULL
       RETURNING revision`,
    )
    .bind(
      body.subarray(0, HEAD_BYTES).toHex(),
      body.subarray(HEAD_BYTES).toHex(),
      today,
      id,
      tokenHash,
      expected,
    )
    .first<{ revision: number }>();
  if (updated) return json(200, { revision: updated.revision });

  const state = await findState(db, id, tokenHash);
  return state ? conflictFor(state) : notFound();
}

async function create(
  db: D1Database,
  id: string,
  tokenHash: string,
  body: Uint8Array,
  address: string,
  now: number,
): Promise<Response> {
  const today = Math.floor(now / DAY_MS);
  const newKey = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const [, keys] = await db.batch<{ key: string }>([
    db
      .prepare(
        "INSERT INTO creation_keys (day, key) VALUES (?1, ?2) ON CONFLICT DO NOTHING",
      )
      .bind(today, newKey),
    db.prepare("SELECT key FROM creation_keys WHERE day = ?1").bind(today),
  ]);
  const network = await hmac(keys.results[0].key, networkOf(address));

  // A batch is one transaction. The count stops one past the limit, so the
  // second statement can tell the last allowed creation from a refused one.
  const [, created] = await db.batch<{ revision: number }>([
    db
      .prepare(
        `INSERT INTO creation_counts (day, network, count)
         SELECT ?1, ?2, 1 WHERE NOT EXISTS (SELECT 1 FROM vaults WHERE id = ?3)
         ON CONFLICT DO UPDATE SET count = count + 1 WHERE count <= ?4`,
      )
      .bind(today, network, id, CREATIONS_PER_DAY),
    db
      .prepare(
        `INSERT INTO vaults (id, token_hash, revision, head, tail, last_used_day)
         SELECT ?1, ?2, 1, unhex(?3), unhex(?4), ?5
         WHERE EXISTS (
           SELECT 1 FROM creation_counts
           WHERE day = ?5 AND network = ?6 AND count <= ?7
         )
         ON CONFLICT DO NOTHING
         RETURNING revision`,
      )
      .bind(
        id,
        tokenHash,
        body.subarray(0, HEAD_BYTES).toHex(),
        body.subarray(HEAD_BYTES).toHex(),
        today,
        network,
        CREATIONS_PER_DAY,
      ),
  ]);
  if (created.results[0]) {
    return json(200, { revision: created.results[0].revision });
  }

  const existing = await db
    .prepare(
      `SELECT token_hash = ?2 AS owned, revision, head IS NULL AS deleted
       FROM vaults WHERE id = ?1`,
    )
    .bind(id, tokenHash)
    .first<VaultState & { owned: number }>();
  if (existing) return existing.owned ? conflictFor(existing) : notFound();
  return json(
    429,
    { error: "Too many new vaults today" },
    {
      "Retry-After": String(
        DAY_SECONDS - (Math.floor(now / 1000) % DAY_SECONDS),
      ),
    },
  );
}

async function remove(
  db: D1Database,
  id: string,
  tokenHash: string,
  today: number,
): Promise<Response> {
  const removed = await db
    .prepare(
      `UPDATE vaults SET head = NULL, tail = NULL, last_used_day = ?1
       WHERE id = ?2 AND token_hash = ?3 RETURNING revision`,
    )
    .bind(today, id, tokenHash)
    .first();
  return removed
    ? new Response(null, { status: 204, headers: HEADERS })
    : notFound();
}

async function handle(
  context: EventContext<Env, "id", unknown>,
): Promise<Response> {
  const { request, env, params } = context;
  const { method } = request;
  if (method !== "GET" && method !== "PUT" && method !== "DELETE") {
    return json(
      405,
      { error: "Method not allowed" },
      { Allow: "GET, PUT, DELETE" },
    );
  }

  // With no CORS headers, browsers already keep other sites out. This also
  // refuses requests that would not need a preflight.
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin" && site !== "none") {
    return json(403, { error: "Same origin only" });
  }

  const id = String(params.id);
  if (!HEX_256.test(id)) return malformed("vault id");
  const token = /^Bearer ([0-9a-f]{64})$/.exec(
    request.headers.get("Authorization") ?? "",
  )?.[1];
  if (!token) return malformed("authorization");

  const db = env.DB;
  const now = Date.now();
  const today = Math.floor(now / DAY_MS);
  // Housekeeping must never delay or fail the learner's own request.
  const later = (statements: D1PreparedStatement[]) =>
    context.waitUntil(db.batch(statements).catch(logFailure));

  if (method === "GET") return read(db, id, await sha256(token), today, later);
  if (method === "DELETE") return remove(db, id, await sha256(token), today);

  const revision = request.headers.get("X-Vault-Revision") ?? "";
  if (!REVISION.test(revision)) return malformed("revision");
  const type = request.headers.get("Content-Type")?.split(";")[0].trim();
  if (type?.toLowerCase() !== "application/octet-stream") {
    return malformed("content type");
  }
  const body = await readBody(request);
  if (!body) return tooLarge();
  if (body.byteLength === 0) return malformed("body");

  const tokenHash = await sha256(token);
  const expected = Number(revision);
  if (expected > 0) {
    const response = await update(db, id, tokenHash, expected, body, today);
    if (response.ok) later(forgetNetworks(db, today));
    return response;
  }

  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const response = await create(db, id, tokenHash, body, address, now);
  if (response.ok) {
    later([
      ...forgetNetworks(db, today),
      db
        .prepare(
          `DELETE FROM vaults WHERE id IN (
             SELECT id FROM vaults WHERE last_used_day < ?1
             ORDER BY last_used_day LIMIT ?2
           )`,
        )
        .bind(today - UNUSED_DAYS, PURGE_BATCH),
    ]);
  }
  return response;
}

function logFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : "unknown error";
  // D1 errors don't normally quote values, but ids and tokens must never leak.
  console.error(
    "Vault storage failed:",
    message.replace(/[0-9a-f]{64}/gi, "[redacted]"),
  );
}

export const onRequest: PagesFunction<Env, "id"> = async (context) => {
  try {
    return await handle(context);
  } catch (error) {
    // D1 is unavailable, over its daily quota or missing its migrations.
    logFailure(error);
    return json(503, { error: "Sync is unavailable" });
  }
};
