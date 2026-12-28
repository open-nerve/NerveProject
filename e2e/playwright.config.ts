import { defineConfig, devices } from "@playwright/test";

// The default deployment demo migrates and runs a production nerve of its own in each browser; it runs through
// playwright.m5-demo.config.ts, outside the default stories.
export const defaultDeployment = /files\/f18-default-deployment(?:-api)?\.spec\.ts$/;
// The example compose's tests install an image make image built, each on a compose project of its own; they run through
// playwright.release-compose.config.ts (M8 P7b spec §2.6). The top-level ignore is also the one the configs that spread
// this one inherit: playwright.m8-pages.config.ts's testMatch takes K14's files too.
export const composeStories = /release\/(?:k14-)?compose-[\w-]+\.spec\.ts$/;
const s3Fixture = /s3-lifecycle\.spec\.ts$/;

export default defineConfig({
  testDir: "stories",
  testIgnore: [defaultDeployment, composeStories],
  // Starts PostgreSQL and migrates the template database once per run.
  globalSetup: "./global-setup.ts",
  // A story that keeps this limit takes 26 s at most on CI, so a machine half as fast passes it. One that needs more
  // sets its own.
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  // The html report keeps the traces and screenshots of failed tests; CI uploads it.
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // The S3 fixture's own lifecycle tests start and remove containers. On a Linux host that changes the network
    // interfaces, and Chromium then fails every request in flight with net::ERR_NETWORK_CHANGED, so they finish before
    // any browser starts (P8 T14). The stories' S3 service is the run's, started by global-setup.ts.
    { name: "s3-fixture", testDir: "selftests", testMatch: s3Fixture },
    // The fixtures' other tests of their own: what the stories stand on, no story of the acceptance scope.
    {
      name: "selftests",
      testDir: "selftests",
      testIgnore: s3Fixture,
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["s3-fixture"],
    },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["s3-fixture"] },
    // Firefox runs A4 and the static resources' tests. A4 shows that a refresh lock release made as its task settles can
    // reach the next tab before the task's localStorage writes, and that one task later it follows them (M3 closeout,
    // F-A4). The other stories expect Chromium's console messages and clipboard permissions. Static resources also
    // exercise Firefox's native NS_BINDING_ABORTED image restart.
    {
      name: "firefox",
      testDir: ".",
      testMatch: ["stories/identity/a4-refresh.spec.ts", "selftests/static-resources.spec.ts"],
      grepInvert: /\(API\)/,
      use: { ...devices["Desktop Firefox"] },
      dependencies: ["s3-fixture"],
    },
  ],
});
