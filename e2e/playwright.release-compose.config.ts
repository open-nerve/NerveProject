import { defineConfig, devices } from "@playwright/test";
import base, { composeStories } from "./playwright.config";

/**
 * The example compose's tests (M8 P7b spec §2.6, §2.7, §2.10, R4): each installs nerve from an image make image built
 * on a compose project of its own (fixtures/compose.ts), one project at a time, in Chromium only. They need neither
 * the stories' PostgreSQL nor their S3 service, so the default global setup does not run. Outside the default stories
 * and ci.yml, they run locally at checkpoints and on a Linux runner in release-build.yml's runtime (check runs, with
 * the image that job builds) and runtime-release (the upload path, with the release's image) (M8 P7b spec R13, M8 P7c
 * spec §2.12).
 */
export default defineConfig({
  ...base,
  globalSetup: undefined,
  testMatch: composeStories,
  testIgnore: [],
  workers: 1,
  timeout: 240_000,
  projects: process.env.NERVE_M9_BASELINE
    ? [
        {
          name: "mcp-compose",
          outputDir: "test-results-mcp/compose",
          use: { ...devices["Desktop Chrome"], trace: "off", screenshot: "off", video: "off" },
        },
      ]
    : [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
