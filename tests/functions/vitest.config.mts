import path from "node:path";
import { defineConfig } from "vitest/config";

// The vault API runs in the real Workers runtime with a local D1 database, so
// it needs Node rather than jsdom. Run with `npm run test:functions`.
export default defineConfig({
  root: path.resolve(import.meta.dirname),
  test: {
    environment: "node",
    include: ["**/*.spec.ts"],
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
