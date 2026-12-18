import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * The measurement (M8 P7c spec §2.11, R4–R6): K16's memory and the rest of the M2 handoff's measurements, each on a
 * compose project of its own whose nerve a sidecar reads (fixtures/measure.ts), one at a time, writing its evidence to
 * NERVE_MEASURE_EVIDENCE; about 17 minutes, the idle reads at 60, 180 and 600 s included. They need neither the
 * stories' PostgreSQL and S3 service, so the default global setup does not run, nor a browser. Local, outside the
 * default stories and CI's e2e: the local numbers are a preview (Docker Desktop's linux/arm64 VM), an amd64 runner's
 * count (M8 P7c spec §2.12, R5).
 */
export default defineConfig({
  ...base,
  globalSetup: undefined,
  testDir: "drills",
  testMatch: /drills\/k16-memory\.spec\.ts$/,
  testIgnore: [],
  workers: 1,
  timeout: 25 * 60_000,
  projects: [{ name: "measure" }],
});
