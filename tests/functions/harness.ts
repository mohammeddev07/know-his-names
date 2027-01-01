import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import type * as MiniflareModule from "miniflare";

// Miniflare comes with Wrangler, so it is resolved from there.
const require = createRequire(import.meta.url);
const wranglerPackage = require.resolve("wrangler/package.json");
const fromWrangler = createRequire(wranglerPackage);
const { Miniflare, convertV4MiniflareOptions } = fromWrangler(
  "miniflare",
) as typeof MiniflareModule;

const ROOT = path.resolve(import.meta.dirname, "../..");

/** Builds `functions/` as Pages does and runs it against an empty local D1. */
export async function startVaultApi() {
  const dir = mkdtempSync(path.join(tmpdir(), "khn-functions-"));
  execFileSync(
    process.execPath,
    [
      path.join(path.dirname(wranglerPackage), "bin/wrangler.js"),
      "pages",
      "functions",
      "build",
      "--outdir",
      dir,
    ],
    {
      cwd: ROOT,
      stdio: "pipe",
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    },
  );

  const config = readFileSync(path.join(ROOT, "wrangler.jsonc"), "utf8");
  const compatibilityDate = /"compatibility_date": "([^"]+)"/.exec(config)![1];
  const logs: string[] = [];
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: [{ type: "ESModule", path: path.join(dir, "index.js") }],
      modulesRoot: dir,
      compatibilityDate,
      d1Databases: ["DB"],
      handleStructuredLogs: ({ message }) => logs.push(message),
    }),
  );
  const db = await miniflare.getD1Database("DB");

  return {
    db,
    logs,
    async migrate() {
      const folder = path.join(ROOT, "migrations");
      for (const file of readdirSync(folder).sort()) {
        const sql = readFileSync(path.join(folder, file), "utf8").replace(
          /--.*$/gm,
          "",
        );
        for (const statement of sql.split(";")) {
          if (statement.trim()) await db.prepare(statement).run();
        }
      }
    },
    fetch: (
      url: string,
      init?: Parameters<typeof miniflare.dispatchFetch>[1],
    ) => miniflare.dispatchFetch(`https://names.example${url}`, init),
    async stop() {
      await miniflare.dispose();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
