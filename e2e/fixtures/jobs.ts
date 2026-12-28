import { expect } from "@playwright/test";

import type { Database } from "./db";

// nerve's background jobs, as the stories wait for them: River's rows (river_job) say what is queued, what runs and
// what has run.

/** The database's clock now, to the microsecond: a moment that a job's run is after. Never round it through Date. */
export async function databaseNow(db: Database): Promise<string> {
  const [row] = await db.query<{ now: string }>("SELECT clock_timestamp()::text AS now");
  if (!row) throw new Error("the database answered no clock");
  return row.now;
}

/**
 * A completed attempt must have STARTED after every recent-control write. Each carries what the job recorded of its
 * run (its metadata's output, such as a purge's counts of what it deleted and what it left blocked), if any.
 */
export function completedPeriodicJobs(db: Database, kind: string, watermark: string, startedAt: Date, id?: string) {
  return db.query<{ id: string; attempted_at: string; finalized_at: string; output: Record<string, unknown> | null }>(
    `SELECT id::text, attempted_at::text, finalized_at::text, metadata->'output' AS output FROM river_job
     WHERE kind = $4 AND state = 'completed'
       AND attempted_at > $1::timestamptz
       AND finalized_at > $2::timestamptz
       AND ($3::bigint IS NULL OR id = $3::bigint)
     ORDER BY id`,
    [watermark, startedAt.toISOString(), id ?? null, kind]
  );
}

/**
 * Waits until nerve's background jobs have done to db all that what is in it now gives them to do: none is queued or
 * running, and each periodic one has run once from here on. The tests of a worker share its database and its nerve,
 * whose periodic jobs run every second or two (config.test.yaml): they freeze an ended cycle, delete an expired session,
 * mark what a deleted project held, of the test before too. So a story that reads rows twice and expects them the same
 * calls this before the first read (G1 (API) failed on CI for want of it). asset.cleanup runs hourly, in the tests too,
 * and is not waited for.
 */
export async function jobsAtRest(db: Database): Promise<void> {
  const since = await databaseNow(db);
  await expect
    .poll(
      async () =>
        (
          await db.query<{ kind: string }>(
            `SELECT kind FROM river_job WHERE queue <> 'periodic' AND state IN ('available', 'running')
             UNION
             SELECT kind FROM river_job WHERE queue = 'periodic' AND kind <> 'asset.cleanup'
              GROUP BY kind
             HAVING NOT coalesce(bool_or(state = 'completed' AND attempted_at > $1::timestamptz), false)
              ORDER BY kind`,
            [since]
          )
        ).map(({ kind }) => kind),
      { message: `the jobs not at rest since ${since}`, timeout: 20_000, intervals: [100, 250, 500] }
    )
    .toEqual([]);
}
