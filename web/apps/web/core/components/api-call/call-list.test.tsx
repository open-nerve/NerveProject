// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiCall, ApiClient, ApiToken } from "@nerve/api-client";
import { ApiCallsProfileSettings } from "@/components/settings/profile/content/pages/api-calls";
import { FakeNerve, json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import type { SessionState } from "@/lib/auth/token-manager";
import { toasts } from "@/lib/fake-toast";
import { ApiCallStore } from "@/store/user/api-call.store";
import { ApiTokenStore } from "@/store/user/api-token.store";

// The account's API call log in the profile settings (M8 P4 spec 2.8, R6, R7; M8 design 3.8, 15 H): what it records,
// the web app's own writes among them, what it does not, and for how long; each write under its column's name, its
// credential a session or the token by its name, which the page reads itself (opened directly, no other page has),
// a revoked token's said so; the log filtered by a token of the caller's, asked for by api_token_id, all of them by
// none; the older records after the first page; none yet, of all or of a token; why nerve could not read it, with a
// retry. The real stores and SWR, against a fake nerve.

const held = vi.hoisted(() => ({
  session: { status: "signed-out" } as SessionState,
  calls: undefined as unknown,
  tokens: undefined as unknown,
}));
const copied = vi.hoisted(() => [] as string[]);
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@nerve/propel/toast", () => import("@/lib/fake-toast"));
vi.mock("@/lib/auth/api-client", () => import("@/lib/auth/fake-tab"));
vi.mock("@/lib/auth/use-session", () => ({ useSession: () => held.session }));
vi.mock("@/hooks/store/user", () => ({ useApiCalls: () => held.calls, useApiTokens: () => held.tokens }));
vi.mock("@/components/common/logo-spinner", () => ({ LogoSpinner: () => <p role="status">loading</p> }));
vi.mock("@nerve/utils", async (original) => ({
  ...(await original<typeof import("@nerve/utils")>()),
  copyTextToClipboard: async (text: string) => void copied.push(text),
}));

const AC = "account_settings.api_calls";
const LOG = "/api/v0/me/api-calls";
const TOKENS = "/api/v0/me/api-tokens";
/** A token of the caller's, the n-th, by its name. */
const tokenOf = (n: number): ApiToken => ({
  id: `00000000-0000-4000-8000-0000000000a${n}`,
  label: `deploy ${n}`,
  description: "",
  expires_at: null,
  last_used_at: null,
  created_at: "2026-11-29T09:00:00Z",
});
const deploy = tokenOf(1);
/** A token the caller revoked: no longer on his list, its calls still in the log. */
const REVOKED = "00000000-0000-4000-8000-0000000000ff";
/** The n-th write of the caller's, as the log lists it: by a session, or by the token tokenId names. */
const callOf = (n: number, tokenId: string | null = null, fields: Partial<ApiCall> = {}): ApiCall => ({
  id: `00000000-0000-4000-9000-00000000000${n}`,
  method: "PATCH",
  route: "/api/v0/issues/{issue_id}",
  path: `/api/v0/issues/i-${n}`,
  status: 200,
  duration_ms: 10 + n,
  credential_kind: tokenId === null ? "session" : "pat",
  api_token_id: tokenId,
  ip: "127.0.0.1",
  user_agent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0",
  request_id: `req-${n}`,
  created_at: `2026-11-30T10:0${n}:00Z`,
  ...fields,
});
/** Each test signs in anew: SWR's cache is the module's, and a session's key names its login. */
let logins = 0;
let nerve: FakeNerve;
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.stubEnv("TZ", "UTC");
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  nerve = new FakeNerve();
  const api: ApiClient = nerve.client();
  held.session = { status: "signed-in", loginId: `login-${++logins}` };
  held.calls = new ApiCallStore(api);
  held.tokens = new ApiTokenStore(api);
  toasts.length = 0;
  copied.length = 0;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const settle = () => act(async () => vi.advanceTimersByTimeAsync(100));
async function render() {
  await act(async () => root.render(<ApiCallsProfileSettings />));
  await settle();
}
const logReads = () => nerve.calls.filter((call) => call.path === LOG);
const tokenReads = () => nerve.calls.filter((call) => call.path === TOKENS);
/** nerve answers the k-th request of those requests gives with response. */
async function answer(requests: () => typeof nerve.calls, response: Response, k = 0) {
  await act(async () => until(() => requests().length > k, `request ${k}`));
  await act(async () => requests()[k]?.answer(response));
  await settle();
}
/** The page opened, nerve's answers given: the caller's tokens, then the first page of every call of his. */
async function shown(page: { data: ApiCall[]; next_cursor: string | null }, tokens = [deploy]) {
  await render();
  await answer(tokenReads, json(200, { data: tokens, next_cursor: null }));
  await answer(logReads, json(200, page));
}
const text = () => host.textContent ?? "";
const button = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === name);
const press = async (control: HTMLElement) => {
  await act(async () => control.click());
  await settle();
};
/** Each row's cells, as they read. */
const rows = () =>
  [...host.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent));
/** Each row's credential, as it reads. */
const credentials = () => rows().map((cells) => cells[4]);
const filter = () => host.querySelector("select")!;
async function choose(value: string) {
  await act(async () => {
    filter().value = value;
    filter().dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
}

it("says what it records, every authenticated write and the web app's own, what it does not, and for 30 days", async () => {
  await shown({ data: [callOf(1)], next_cursor: null });
  const explained = ["title", "description", "web_writes", "kept", "not_recorded", "delay"].map(
    (key) => `${AC}.${key}`
  );
  const said = [...host.querySelectorAll("h6, p")].map((line) => line.textContent ?? "");
  expect(said.filter((line) => explained.includes(line))).toEqual(explained);
});

it("names a token's calls by the token, which the page reads itself: opened directly, no other page has read it", async () => {
  await render();
  await answer(logReads, json(200, { data: [callOf(2, deploy.id), callOf(1)], next_cursor: null }));
  // until the tokens are in, a token's call says no more than that it was a token's
  expect(credentials()).toEqual([`${AC}.credential.token`, `${AC}.credential.session`]);
  expect(tokenReads().map((call) => call.query)).toEqual([{ limit: "100" }]);
  await answer(tokenReads, json(200, { data: [deploy], next_cursor: null }));
  expect(credentials()).toEqual([deploy.label, `${AC}.credential.session`]);
  const options = [...filter().options].map((option) => [option.value, option.textContent]);
  expect(options).toEqual([
    ["all", `${AC}.filter.all`],
    [deploy.id, deploy.label],
  ]);
});

it("says a revoked token's calls are a revoked token's: in all of them, its token no choice of the filter", async () => {
  await shown({ data: [callOf(2, REVOKED), callOf(1, deploy.id)], next_cursor: null });
  expect(credentials()).toEqual([`${AC}.credential.revoked`, deploy.label]);
  expect([...filter().options].map((option) => option.value)).toEqual(["all", deploy.id]);
});

it("filters by a token of the caller's: nerve is asked by api_token_id, its calls alone show; all of them by none", async () => {
  await shown({ data: [callOf(3), callOf(2, deploy.id), callOf(1)], next_cursor: null });
  await choose(deploy.id);
  expect(logReads().map((call) => call.query)).toEqual([{}, { api_token_id: deploy.id }]);
  await answer(logReads, json(200, { data: [callOf(2, deploy.id)], next_cursor: null }), 1);
  expect(credentials()).toEqual([deploy.label]);
  await choose("all");
  expect(credentials()).toEqual([`${AC}.credential.session`, deploy.label, `${AC}.credential.session`]);
});

it("reads the older records after the first page, by the cursor nerve answered last; once nerve gives none, none", async () => {
  await shown({ data: [callOf(3)], next_cursor: "c-1" });
  await press(button(`${AC}.older`)!);
  expect(logReads().map((call) => call.query)).toEqual([{}, { cursor: "c-1" }]);
  await answer(logReads, json(200, { data: [callOf(2), callOf(1)], next_cursor: null }), 1);
  expect(rows().map((cells) => cells[7])).toEqual(["req-3", "req-2", "req-1"]);
  expect(button(`${AC}.older`)).toBeUndefined();
});

it.each([
  ["all of them: no write yet", "all", `${AC}.empty.all`],
  ["a token's: none of its yet", deploy.id, `${AC}.empty.token`],
])("says there are none, of %s", async (_, chosen, line) => {
  await shown({ data: [], next_cursor: null });
  if (chosen !== "all") {
    await choose(chosen);
    await answer(logReads, json(200, { data: [], next_cursor: null }), 1);
  }
  expect([text().includes(line), host.querySelector("table"), button(`${AC}.older`)]).toEqual([true, null, undefined]);
});

it("says why nerve could not read the log, with a retry that reads it again", async () => {
  await shown({ data: [], next_cursor: null });
  await choose(deploy.id);
  await answer(logReads, problem(503, "server_busy"), 1);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("errors.");
  await press(button("common.retry")!);
  await answer(logReads, json(200, { data: [callOf(1, deploy.id)], next_cursor: null }), 2);
  expect([host.querySelector('[role="alert"]'), credentials()]).toEqual([null, [deploy.label]]);
});

it("lists each write under its column's name; a 499 is a client that went away; the request id copies", async () => {
  const agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0";
  await shown({
    data: [
      callOf(2, deploy.id, { method: "POST", status: 499, ip: null, user_agent: agent }),
      callOf(1, null, { route: "/api/v0/me", path: "/api/v0/me", user_agent: "" }),
    ],
    next_cursor: null,
  });
  const columns = ["time", "request", "status", "duration", "credential", "ip", "client", "request_id"];
  const headers = [...host.querySelectorAll("thead th")];
  expect(headers.map((th) => [th.getAttribute("scope"), th.textContent])).toEqual(
    columns.map((column) => ["col", `${AC}.columns.${column}`])
  );
  expect(rows()).toEqual([
    [
      "Nov 30, 2026 10:02",
      "POST /api/v0/issues/i-2/api/v0/issues/{issue_id}",
      `${AC}.client_gone`,
      `${AC}.duration 12`,
      deploy.label,
      "—",
      agent,
      "req-2",
    ],
    [
      "Nov 30, 2026 10:01",
      "PATCH /api/v0/me",
      "200",
      `${AC}.duration 11`,
      `${AC}.credential.session`,
      "127.0.0.1",
      "—",
      "req-1",
    ],
  ]);
  // the client cut to its column, the whole of it its tooltip
  expect(host.querySelector("tbody tr td:nth-child(7) [title]")?.getAttribute("title")).toBe(agent);
  await press(button("req-2")!);
  expect([copied, toasts.map((toast) => toast.message)]).toEqual([["req-2"], [`${AC}.request_id_copied`]]);
});

it.each([
  ["Asia/Shanghai", "2026-11-30T23:30:00Z", "Dec 01, 2026 07:30"],
  ["America/Los_Angeles", "2026-12-01T01:10:00Z", "Nov 30, 2026 17:10"],
])("says when a write was logged by the browser's clock, its date with its time: in %s", async (zone, at, said) => {
  vi.stubEnv("TZ", zone);
  await shown({ data: [callOf(1, null, { created_at: at })], next_cursor: null });
  expect(rows()[0]?.[0]).toBe(said);
});
