import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * Drills that hold a real page to a slow network (F1's): Chromium only, outside the default stories. The deployment
 * drills have their own config (playwright.release-drill.config.ts, M8 P7b spec §2.8).
 */
export default defineConfig({
  ...base,
  testDir: "drills",
  testMatch: /drills\/f1-[\w-]+\.spec\.ts$/,
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
