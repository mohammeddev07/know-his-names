import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
/** Set to run the suite against a deployed site (production smoke test). */
const REMOTE = process.env.PLAYWRIGHT_BASE_URL;

// Locally, E2E runs against what Cloudflare serves, with a fresh local database:
// `npm run build:cf && npm run test:e2e`.
const STATE = "test-results/.cloudflare";
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI || REMOTE ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: REMOTE ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: REMOTE
    ? undefined
    : {
        command: [
          `rm -rf ${STATE}`,
          `npx wrangler d1 migrations apply DB --local --persist-to ${STATE}`,
          `npx wrangler pages dev --port ${PORT} --persist-to ${STATE}`,
        ].join(" && "),
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
