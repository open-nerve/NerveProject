import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * M8's pages (M8 P3b spec §2.10): each browser runs the real pages of M8's page stories, their "(page)" versions (K11's,
 * and P4's K10 and K12 after it), never their API versions. The default config runs the same stories once in Chromium
 * (CI).
 */
export default defineConfig({
  ...base,
  testMatch: /stories\/[\w-]+\/k\d+(?:-k\d+)?-[\w-]+\.spec\.ts$/,
  grep: /K\d+(?:–K\d+)? \(page\)/,
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
