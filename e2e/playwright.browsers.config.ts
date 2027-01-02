import { defineConfig, devices } from "@playwright/test";
import base, { composeStories, defaultDeployment, mcpStories, privateProject } from "./playwright.config";

/**
 * The page stories in Chromium, Firefox and WebKit, before a release: every story of the default config but those that
 * drive no page, and but the pages that run in Chromium alone until after v0 (M8 design, M3-18 and M3-19): M2's, M3's
 * and the smoke stories'. The files' stories run on local storage, and F4 on S3. tools/browsers.mjs checks that no page
 * story is left out. A part of them is run by naming it: `test:browsers stories/planning --project=webkit`.
 */
export default defineConfig({
  ...base,
  testIgnore: [
    defaultDeployment,
    composeStories,
    mcpStories,
    /stories\/(?:identity\/(?!k18-)|workspace\/|project\/)/,
    /stories\/smoke\/(?!s2-web-app|s5-route-file|s8-narrow-window)/,
  ],
  grepInvert: [/ \((?:API|CLI)\)/, / files\/.*\[s3\]$/],
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    privateProject("mcp-chromium", "chromium"),
    privateProject("mcp-firefox", "firefox"),
    privateProject("mcp-webkit", "webkit"),
  ],
});
