import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * The deployment drills (M8 P7b spec §2.8, §2.9, §2.11, R5–R10): the deployment checks and K15's two drills, each on
 * PostgreSQL containers like compose's db with README's two roles and the program NERVE_RELEASE_PROGRAM names
 * (bin/nerve by default; fixtures/drill.ts), one container suite at a time, writing its evidence to
 * NERVE_DRILL_EVIDENCE. They need neither the stories' PostgreSQL and S3 service, so the default global setup does not
 * run, nor a browser. Outside the default stories and ci.yml, they run locally at checkpoints and on a Linux runner in
 * release-build.yml's runtime (check runs, with the program that job builds) and runtime-release (the upload path,
 * with the release's program) (M8 P7b spec R13, M8 P7c spec §2.12).
 */
export default defineConfig({
  ...base,
  globalSetup: undefined,
  testDir: "drills",
  testMatch: /drills\/(k15-[\w-]+|deployment-checks)\.spec\.ts$/,
  testIgnore: [],
  workers: 1,
  timeout: 300_000,
  projects: [
    { name: "drill" },
    // The cross-release check also needs the pre-M9 executable and matching grants.
    // Explicit selection keeps both artifacts out of M8's single-release jobs.
    ...(process.env.NERVE_M9_BASELINE
      ? [
          {
            name: "mcp-restore",
            testMatch: /drills\/m9-upgrade-restore\.spec\.ts$/,
            outputDir: "test-results-mcp/restore",
            use: { trace: "off", screenshot: "off", video: "off" } as const,
          },
        ]
      : []),
  ],
});
