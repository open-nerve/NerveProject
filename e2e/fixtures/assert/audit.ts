import type { Database } from "../db";

/** The names of the secrets, their values given in the same order, that some row of the log of API calls holds. */
export function secretsLogged(db: Database, names: string[], values: string[]) {
  return db.query<{ name: string }>(
    `SELECT s.name FROM unnest($1::text[], $2::text[]) AS s(name, value)
     WHERE EXISTS (SELECT 1 FROM api_activity_logs a WHERE strpos(row_to_json(a)::text, s.value) > 0)`,
    [names, values]
  );
}
