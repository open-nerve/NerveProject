import { defineConfig, devices } from "@playwright/test";
import base, { composeStories } from "./playwright.config";

/**
 * The example compose's tests (M8 P7b spec §2.6, §2.7, §2.10, R4): each installs nerve from an image make image built
 * on a compose project of its own (fixtures/compose.ts), one project at a time, in Chromium only. They need neither
 * the stories' PostgreSQL nor their S3 service, so the default global setup does not run. Local, outside the default
 * stories and CI; P8 runs them on a Linux runner with the release's image (M8 P7b spec R13).
 */
export default defineConfig({
  ...base,
  globalSetup: undefined,
  testMatch: composeStories,
  testIgnore: [],
  workers: 1,
  timeout: 240_000,
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
