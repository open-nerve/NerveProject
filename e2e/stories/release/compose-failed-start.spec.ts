import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect } from "@playwright/test";

import { composeTest as test } from "../../fixtures/compose";

// The example compose after a first start that failed. PostgreSQL's image initializes its directory once: when that
// fails or is cut short halfway, the directory stays, and the next start takes it for a finished one, without nerve's
// role and database. The health check must see it, so that every docker compose up fails, the cause put right or not,
// until docker compose down -v, which README's install step 4 gives for it. It runs with K14's stories, through
// playwright.release-compose.config.ts only.

/** compose.yaml waits a minute for a slow first start, then for five probes 10 s apart: too long to see it fail twice. */
const sooner = "services:\n  db:\n    healthcheck:\n      start_period: 10s\n      interval: 1s\n";

test("compose after a failed first start (release): every docker compose up fails, the cause put right too, until README's docker compose down -v", async ({
  installed,
}) => {
  const { compose, dir } = installed.project;
  const [env, override] = [path.join(dir, ".env"), path.join(dir, "compose.override.yaml")];
  const good = readFileSync(env, "utf8");
  const up = () => compose(["up", "-d", "--wait"], undefined, 200_000);

  // 1: a password README rules out, as its quote ends the string in the statement that makes the role
  await compose(["down", "-v"], undefined, 120_000);
  writeFileSync(override, sooner);
  writeFileSync(env, good.replace("NERVE_DB_PASSWORD=", "NERVE_DB_PASSWORD=it's"));
  await expect(up(), "the first docker compose up").rejects.toThrow(/db-1 (?:is unhealthy|exited)/);

  // 2: the password put right: the role and the database are still not there, and the probes do not fill the log
  writeFileSync(env, good);
  await expect(up(), "docker compose up with the password put right").rejects.toThrow(/db-1 is unhealthy/);
  expect(await compose(["logs", "db"]), "the database's log").not.toContain('"nerve" does not exist');

  // 3: README's way out, on compose.yaml as it is
  rmSync(override);
  await compose(["down", "-v"], undefined, 120_000);
  await up();
  expect((await fetch(`${installed.baseURL}/readyz`)).status, "nerve's /readyz").toBe(200);
});
