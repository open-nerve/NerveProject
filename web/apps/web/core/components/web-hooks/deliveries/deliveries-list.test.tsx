// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType } from "react";
import { createMemoryRouter, RouterProvider, useParams } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiClient, Webhook, WebhookDelivery } from "@nerve/api-client";
import { backOnline, button, draw, find, host, press, settle, takeDown } from "@/lib/fake-dom";
import DetailPage from "@/app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks/[webhookId]/page";
import Page from "@/app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks/[webhookId]/deliveries/page";
import { FakeNerve, json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { WebhooksStore } from "@/store/workspace/webhooks.store";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { sessionIs } from "@/lib/auth/fake-tab";

// A webhook's delivery log (M8 P4 spec 2.6, R7, R10; M8 design 3.7) as its route gives it: of the route's workspace's
// webhook alone (use-route-webhook.ts), whose log is not asked for until nerve has answered that it is, so that one of
// another workspace is "not found" and nothing of it is drawn or asked; the rows nerve answers, the newest first, and
// the older records after them by the cursor nerve answered last; to a caller who is not its owner, that the log is
// the owner's; a row opened by its button to its request and answer, the bodies as text. Reached from the webhook's
// page, and back. The real store and SWR, against a fake nerve; the router a data router in memory (the webhook's page
// draws its deletion dialog, which reads the router's state, M8 P5 spec §2.11), disposed of after each test.

const held = vi.hoisted(() => ({ store: undefined as unknown }));
vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n-values"));
vi.mock("@/hooks/store/use-webhooks", () => ({ useWebhooks: () => held.store }));
vi.mock("@/hooks/use-route-workspace", () => ({ useRouteWorkspace: () => workspaceOf("acme", { role: 20 }) }));
vi.mock("@/hooks/store/use-member", () => ({
  useMember: () => ({ workspace: { getMemberships: () => ({ "u-ann": membershipOf("ann") }) } }),
}));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "u-me" } }) }));
vi.mock("@/components/core/page-title", () => ({ PageHead: () => null }));
vi.mock("@/components/settings/content-wrapper", () => ({
  SettingsContentWrapper: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/components/common/logo-spinner", () => ({ LogoSpinner: () => <p role="status">loading</p> }));

const hook: Webhook = {
  id: "00000000-0000-4000-8000-000000000001",
  workspace_id: "id-acme",
  url: "http://127.0.0.1:9/hook",
  owner_id: "u-me",
  project: false,
  issue: true,
  cycle: false,
  module: false,
  issue_comment: false,
  is_active: true,
  disabled_reason: null,
  consecutive_failures: 0,
  failing_since: null,
  secret_available: true,
  created_at: "2026-11-30T09:00:00Z",
  updated_at: "2026-11-30T09:00:00Z",
};
/** The n-th request sent to the webhook, as its log lists it; fields say otherwise. */
const deliveryOf = (n: number, fields: Partial<WebhookDelivery> = {}): WebhookDelivery => ({
  id: `00000000-0000-4000-9000-00000000000${n}`,
  delivery_id: `00000000-0000-4000-a000-00000000000${n}`,
  event_id: `00000000-0000-4000-b000-00000000000${n}`,
  event_type: "issue.updated",
  attempt: n,
  request_url: hook.url,
  request_headers: {
    "Content-Type": "application/json",
    "User-Agent": "Nerve-Webhook/0.1.0",
    "X-Nerve-Event": "issue.updated",
    "X-Nerve-Delivery": `00000000-0000-4000-a000-00000000000${n}`,
    "X-Nerve-Signature": `t=1764561600,v1=0${n}`,
  },
  request_body: `{"n":${n}}`,
  request_truncated: false,
  response_status: 200,
  error_kind: null,
  given_up_after: null,
  response_body: "ok",
  duration_ms: 10 + n,
  created_at: `2026-11-30T10:0${n}:00Z`,
  ...fields,
});
const W = "workspace_settings.settings.webhooks";
const D = `${W}.deliveries`;
const LOG = `/api/v0/webhooks/${hook.id}/deliveries`;
/** Each test signs in anew: SWR's cache is the module's, and a session's key names its login. */
let logins = 0;
let nerve: FakeNerve;
let router: ReturnType<typeof createMemoryRouter> | undefined;
beforeEach(() => {
  vi.stubEnv("TZ", "UTC");
  vi.useFakeTimers({ now: new Date(2026, 11, 1, 12) });
  nerve = new FakeNerve();
  const api: ApiClient = nerve.client();
  const acme = workspaceOf("acme", { role: 20 });
  sessionIs({ status: "signed-in", loginId: `login-${++logins}` });
  held.store = new WebhooksStore({ workspaces: [acme], getWorkspaceBySlug: () => acme }, api);
});
afterEach(async () => {
  await takeDown();
  router?.dispose();
  router = undefined;
  vi.unstubAllEnvs();
});

type RouteProps = { params: Readonly<Record<string, string | undefined>> };
function RouteOf({ Component }: { Component: ComponentType<RouteProps> }) {
  return <Component params={useParams()} />;
}
/** The app at path, with the webhook's page and its delivery log's. */
async function render(path = `/acme/settings/webhooks/${hook.id}/deliveries`) {
  const made = createMemoryRouter(
    [
      {
        path: ":workspaceSlug/settings/webhooks/:webhookId",
        element: <RouteOf Component={DetailPage as unknown as ComponentType<RouteProps>} />,
      },
      {
        path: ":workspaceSlug/settings/webhooks/:webhookId/deliveries",
        element: <RouteOf Component={Page as unknown as ComponentType<RouteProps>} />,
      },
    ],
    { initialEntries: [path] }
  );
  router = made;
  await draw(<RouterProvider router={made} />);
  await settle();
}
const reads = () => nerve.calls.filter((call) => call.path === `/api/v0/webhooks/${hook.id}`);
const logReads = () => nerve.calls.filter((call) => call.path === LOG);
/** nerve answers the k-th request of those requests gives with response. */
async function answer(requests: () => typeof nerve.calls, response: Response, k = 0) {
  await act(async () => until(() => requests().length > k, `request ${k}`));
  await act(async () => requests()[k]?.answer(response));
  await settle();
}
/** The log's page of webhook, read from nerve: its first page is page. */
async function shown(page: { data: WebhookDelivery[]; next_cursor: string | null }, webhook = hook) {
  await render();
  await answer(reads, json(200, webhook));
  await answer(logReads, json(200, page));
}
const toggles = () => [...host.querySelectorAll<HTMLButtonElement>("li > button[aria-expanded]")];
/** What each row says before it is opened: when, the event, the attempt, how it ended, how long it took. */
const rows = () => toggles().map((toggle) => [...toggle.querySelectorAll("span")].map((span) => span.textContent));
/** When the n-th request was sent, as a row says it. */
const at = (n: number) => `Nov 30, 2026 10:0${n}`;
const said = () =>
  [...host.querySelectorAll("p")].map((line) => line.textContent).filter((text) => /\.(not_owner|empty)$/.test(text!));

it("asks nothing of the log until nerve answered the route's webhook is the route's; another workspace's is not found", async () => {
  await render();
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect([host.textContent, logReads()]).toEqual(["loading", []]);
  await answer(reads, json(200, { ...hook, workspace_id: "id-beta" }));
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect([host.textContent, host.querySelector("a")?.getAttribute("href")]).toEqual([
    `${W}.detail.not_found${W}.detail.back`,
    "/acme/settings/webhooks",
  ]);
  expect([host.querySelectorAll("button").length, logReads()]).toEqual([0, []]);
});

it("lists the first page, the newest first, and the older records after it; once nerve gives no cursor, none to ask", async () => {
  const ping = deliveryOf(2, { event_type: "webhook.ping" });
  await shown({ data: [ping, deliveryOf(1)], next_cursor: "c-1" });
  expect(logReads().map((call) => call.query)).toEqual([{}]);
  expect(rows()).toEqual([
    [at(2), `${D}.ping`, `${D}.attempt 2`, "200", `${D}.duration 12`],
    [at(1), "issue.updated", `${D}.attempt 1`, "200", `${D}.duration 11`],
  ]);
  await press(`${D}.older`);
  expect(logReads().map((call) => call.query)).toEqual([{}, { cursor: "c-1" }]);
  await answer(logReads, json(200, { data: [deliveryOf(0)], next_cursor: null }), 1);
  expect(rows().map((row) => row[2])).toEqual([`${D}.attempt 2`, `${D}.attempt 1`, `${D}.attempt 0`]);
  expect(find("button", `${D}.older`)).toBeUndefined();
  expect(document.activeElement, "the first that came").toBe(toggles()[2]);
});

it.each([
  ["Asia/Shanghai", "2026-11-30T23:30:00Z", "Dec 01, 2026 07:30"],
  ["America/Los_Angeles", "2026-12-01T01:10:00Z", "Nov 30, 2026 17:10"],
])("says when a request was sent by the browser's clock, its date with its time: in %s", async (zone, sent, text) => {
  vi.stubEnv("TZ", zone);
  await shown({ data: [deliveryOf(1, { created_at: sent })], next_cursor: null });
  expect(rows()[0]?.[0]).toBe(text);
});

it("never reads a page twice: pressed again while a page is out, it asks once that is in, with the cursor it brought", async () => {
  await shown({ data: [deliveryOf(3)], next_cursor: "c-1" });
  const older = button(`${D}.older`);
  await act(async () => {
    older.click();
    older.click();
  });
  await settle();
  expect([logReads().map((call) => call.query), older.ariaDisabled]).toEqual([[{}, { cursor: "c-1" }], "true"]);
  await answer(logReads, json(200, { data: [deliveryOf(2)], next_cursor: "c-2" }), 1);
  await answer(logReads, json(200, { data: [deliveryOf(1)], next_cursor: null }), 2);
  expect(logReads().map((call) => call.query)).toEqual([{}, { cursor: "c-1" }, { cursor: "c-2" }]);
  expect([rows().length, find("button", `${D}.older`)]).toEqual([3, undefined]);
});

it.each([
  ["its owner reads that there are none yet", "u-me", [`${D}.empty`]],
  ["a caller who is not its owner reads that the log is the owner's", "u-ann", [`${D}.not_owner`, `${D}.empty`]],
])("says what an empty log means: %s", async (_, owner_id, lines) => {
  await shown({ data: [], next_cursor: null }, { ...hook, owner_id });
  expect([said(), rows()]).toEqual([lines, []]);
});

it("says above the rows what the log keeps (deliveries.description): the requests sent to its URL, for 30 days", async () => {
  await shown({ data: [deliveryOf(1)], next_cursor: null });
  const lines = [...host.querySelectorAll("p")].map((line) => line.textContent);
  expect(lines.filter((text) => text!.startsWith(`${D}.description`))).toEqual([`${D}.description ${hook.url}`]);
});

it("says to a caller who is not its owner that the log is the owner's, above the rows nerve gives him", async () => {
  await shown({ data: [deliveryOf(1)], next_cursor: null }, { ...hook, owner_id: "u-ann" });
  expect([said(), rows().length]).toEqual([[`${D}.not_owner`], 1]);
});

it("opens a row by its button to the request and the answer: URL, five headers, the bodies as text, cut short said", async () => {
  const body = '{"type":"webhook.ping","note":"<b>bold</b>"}';
  await shown({
    data: [deliveryOf(1, { request_body: body, request_truncated: true, response_body: "<i>fine</i>" })],
    next_cursor: null,
  });
  const [toggle] = toggles();
  const region = () => document.getElementById(toggle!.getAttribute("aria-controls")!)!;
  expect([toggle!.type, toggle!.getAttribute("aria-expanded"), region().hidden]).toEqual(["button", "false", true]);
  await press(toggle);
  expect([toggle!.getAttribute("aria-expanded"), region().hidden]).toEqual(["true", false]);
  const headers = deliveryOf(1).request_headers!;
  for (const text of [hook.url, ...Object.entries(headers).flat(), body, `${D}.truncated`, "<i>fine</i>"])
    expect(region().textContent).toContain(text);
  expect(region().querySelector("b, i")).toBeNull();
  await press(toggle);
  expect([toggle!.getAttribute("aria-expanded"), region().hidden]).toEqual(["false", true]);
});

it.each([
  ["timeout", `${D}.failed.timeout`],
  ["unreachable", `${D}.failed.unreachable`],
  ["blocked", `${D}.failed.blocked`],
] as const)("says why no status came: %s", async (error_kind, text) => {
  await shown({
    data: [deliveryOf(1, { response_status: null, error_kind, response_body: null })],
    next_cursor: null,
  });
  expect(rows()[0]?.[3]).toBe(text);
  await press(toggles()[0]);
  expect(host.textContent).toContain(`${D}.no_response`);
});

it("says that nerve gave a delivery up, after how many tries, for good; opened, why, and no request that was not sent", async () => {
  const given = deliveryOf(3, {
    request_headers: null,
    request_body: "",
    response_status: null,
    error_kind: "internal",
    given_up_after: 10,
    response_body: null,
    duration_ms: 0,
  });
  await shown({ data: [given, deliveryOf(1)], next_cursor: null });
  expect(rows()[0]).toEqual([at(3), "issue.updated", `${D}.given_up 10`, `${D}.failed.internal`, ""]);
  const [toggle] = toggles();
  await press(toggle);
  const region = document.getElementById(toggle!.getAttribute("aria-controls")!)!;
  expect([...region.children].map((line) => [line.tagName, line.textContent])).toEqual([
    ["P", hook.url],
    ["P", `${D}.given_up_why ${given.delivery_id}`],
  ]);
});

it("reads the first page again on Refresh; the rows held stay, with why nerve could not, and a retry", async () => {
  await shown({ data: [deliveryOf(1)], next_cursor: "c-1" });
  await press(`${D}.refresh`);
  await answer(logReads, problem(503, "server_busy"), 1);
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("common.reread_failederrors.server_busycommon.retry");
  expect(rows()).toHaveLength(1);
  expect(logReads().map((call) => call.query)).toEqual([{}, {}]);
  await press("common.retry");
  await answer(logReads, json(200, { data: [deliveryOf(2), deliveryOf(1)], next_cursor: null }), 2);
  expect([host.querySelector('[role="alert"]'), rows().length]).toEqual([null, 2]);
});

it.each([
  ["though it gives the log", json(200, { data: [deliveryOf(1)], next_cursor: null })],
  ["nor the log", problem(503, "server_busy")],
])(
  "keeps the rows as nerve does not give the webhook itself again, %s, and says so once, over them",
  async (_, log) => {
    await shown({ data: [deliveryOf(1)], next_cursor: null });
    await backOnline();
    await answer(logReads, log, 1);
    await answer(reads, problem(503, "server_busy"), 1);
    expect([rows().length, [...host.querySelectorAll('[role="alert"]')].map((line) => line.textContent)]).toEqual([
      1,
      ["common.reread_failederrors.server_busycommon.retry"],
    ]);
  }
);

it("is reached from the webhook's page by a link, and leads back to it", async () => {
  await render(`/acme/settings/webhooks/${hook.id}`);
  await answer(reads, json(200, hook));
  const open = host.querySelector<HTMLAnchorElement>(`a[href="/acme/settings/webhooks/${hook.id}/deliveries"]`)!;
  expect(open.textContent).toBe(`${D}.open`);
  await press(open);
  await answer(logReads, json(200, { data: [deliveryOf(1)], next_cursor: null }));
  expect(rows()).toHaveLength(1);
  const back = host.querySelector<HTMLAnchorElement>(`a[href="/acme/settings/webhooks/${hook.id}"]`)!;
  expect(back.textContent).toBe(`${D}.back`);
  await press(back);
  expect(host.querySelector<HTMLInputElement>("input[inputmode='url']")?.value).toBe(hook.url);
});
