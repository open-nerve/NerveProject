import type { components } from "@nerve/api-client";

import type { Api } from "../../fixtures/api";
import { bearer, emailFor, login, password, register } from "../../fixtures/auth";
import { expect, test } from "../../fixtures/test";

// K10, an account's log of its API calls (M8 design 2, 3.8; M8 P3a spec §2.9): the API version, on the built binary and
// the test profile, whose writer writes the calls about once a second. Each request names itself by an X-Request-Id of
// this run (the worker's database outlives the test). The page is P4's.

type ApiCall = components["schemas"]["ApiCall"];

const userAgent = "nerve-e2e/K10";

/** The headers of a request of id, with the bearer token given when there is one. */
function traced(id: string, token?: string): Record<string, string> {
  return { "X-Request-Id": id, "User-Agent": userAgent, ...(token === undefined ? {} : bearer(token)) };
}

/** The calls the caller of token reads, filtered by query, newest first, once they are count. */
async function callsOf(
  api: Api,
  token: string,
  count: number,
  query: { api_token_id?: string } = {}
): Promise<ApiCall[]> {
  let calls: ApiCall[] = [];
  await expect
    .poll(
      async () => {
        const { data, error, response } = await api.GET("/api/v0/me/api-calls", {
          params: { query },
          headers: bearer(token),
        });
        expect(response.status, `list the API calls: ${JSON.stringify(error)}`).toBe(200);
        expect(data?.next_cursor).toBeNull();
        calls = data?.data ?? [];
        return calls.length;
      },
      { timeout: 10_000, intervals: [100, 200, 500], message: `the caller's call log has ${count} rows` }
    )
    .toBe(count);
  return calls;
}

test("K10 (API): a session's and a personal access token's writes are in the account's call log, a refused body's too; no token, password or sign-in is, and another account reads none", async ({
  api,
  db,
}, testInfo) => {
  const run = `${testInfo.testId}-${testInfo.repeatEachIndex}-${testInfo.retry}`;
  const id = (step: string) => `k10-${step}-${run}`;
  const email = emailFor(testInfo);

  // Signing up and in are public: no actor, no row.
  await register(api, email, traced(id("register")));
  const session = await login(api, email, traced(id("login")));
  const created = await api.POST("/api/v0/me/api-tokens", {
    body: { label: "K10" },
    headers: traced(id("create-token"), session.access_token),
  });
  expect(created.response.status, `create a personal access token: ${JSON.stringify(created.error)}`).toBe(201);
  const pat = created.data;
  if (!pat) throw new Error("createApiToken answered 201 without the token");
  const named = await api.PATCH("/api/v0/me", {
    body: { first_name: "Kay" },
    headers: traced(id("token-write"), pat.token),
  });
  expect(named.response.status, `PATCH /me with the token: ${JSON.stringify(named.error)}`).toBe(200);
  // A body the structure check refuses: the call reached the log's hook, which is before that check.
  const refused = await api.PATCH("/api/v0/me", {
    body: { nerve_undeclared: 1 } as never,
    headers: traced(id("refused-body"), session.access_token),
  });
  expect(refused.response.status).toBe(400);

  const [refusal, write, creation] = await callsOf(api, session.access_token, 3);
  const common = { ip: "127.0.0.1", user_agent: userAgent, path: "/api/v0/me" };
  expect(refusal).toMatchObject({
    ...common,
    method: "PATCH",
    route: "/api/v0/me",
    status: 400,
    credential_kind: "session",
    api_token_id: null,
    request_id: id("refused-body"),
  });
  expect(write).toMatchObject({
    ...common,
    method: "PATCH",
    route: "/api/v0/me",
    status: 200,
    credential_kind: "pat",
    api_token_id: pat.id,
    request_id: id("token-write"),
  });
  expect(creation).toMatchObject({
    ...common,
    method: "POST",
    route: "/api/v0/me/api-tokens",
    path: "/api/v0/me/api-tokens",
    status: 201,
    credential_kind: "session",
    api_token_id: null,
    request_id: id("create-token"),
  });
  for (const call of [refusal, write, creation]) {
    expect(call?.duration_ms).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(call?.created_at ?? ""))).toBe(false);
  }
  expect((await callsOf(api, session.access_token, 1, { api_token_id: pat.id })).map((c) => c.request_id)).toEqual([
    id("token-write"),
  ]);

  // In the database: no row holds the token, the session's tokens or the password, and the sign-up and sign-in have
  // none.
  const secrets = {
    "the personal access token": pat.token,
    "the access token": session.access_token,
    "the refresh token": session.refresh_token,
    "the password": password,
  };
  const held = await db.query<{ name: string }>(
    `SELECT s.name FROM unnest($1::text[], $2::text[]) AS s(name, value)
     WHERE EXISTS (SELECT 1 FROM api_activity_logs a WHERE strpos(row_to_json(a)::text, s.value) > 0)`,
    [Object.keys(secrets), Object.values(secrets)]
  );
  expect(
    held.map((s) => s.name),
    "the secrets some row of api_activity_logs holds"
  ).toEqual([]);
  const [unlogged] = await db.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM api_activity_logs WHERE request_id = ANY($1)",
    [[id("register"), id("login")]]
  );
  expect(unlogged?.count).toBe(0);

  // Another account, which has written nothing, reads an empty log.
  const other = await register(api, emailFor(testInfo, "other"));
  const { data, response } = await api.GET("/api/v0/me/api-calls", { headers: bearer(other.access_token) });
  expect(response.status).toBe(200);
  expect(data).toEqual({ data: [], next_cursor: null });
});
