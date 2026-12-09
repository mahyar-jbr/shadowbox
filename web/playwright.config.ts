// The live smoke test (`npm run smoke`): one guest walks the sample case on a real site, end to
// end. Separate from the unit tests (`npm test`), and never run against the mock by accident.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "smoke",
  testMatch: "**/*.smoke.ts",
  // A whole round with real AI replies, scored at the end.
  timeout: 6 * 60_000,
  expect: { timeout: 30_000 },
  retries: 0,
  workers: 1,
  outputDir: "test-results",
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.BASE_URL, // required: the test stops at once without it
    // Locally, PW_CHANNEL=chrome uses the Chrome you have instead of downloading Playwright's.
    channel: process.env.PW_CHANNEL || undefined,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
