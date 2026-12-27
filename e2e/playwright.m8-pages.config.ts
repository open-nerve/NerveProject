import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * M8's pages (M8 P3b spec §2.10): each browser runs the real pages of M8's page stories, their "(page)" versions (K11's,
 * and P4's K10 and K12 after it), never their API versions; P7c's whole app's tour, its three page tests (M8 P7c
 * spec §2.10), not its check of the build's routes; and S5's page whose file cannot be had, which each browser reports in
 * its own words. The default config runs the same stories once in Chromium (CI).
 */
export default defineConfig({
  ...base,
  testMatch: /stories\/(?:[\w-]+\/k\d+(?:-k\d+)?-[\w-]+|release\/whole-app-requests|smoke\/s5-route-file)\.spec\.ts$/,
  grep: /K\d+(?:–K\d+)? \(page\)|whole app \(page\)|S5: a page/,
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
