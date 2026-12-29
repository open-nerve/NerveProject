// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, type ComponentType } from "react";
import { createMemoryRouter, RouterProvider, useNavigate, useParams, type NavigateFunction } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ApiClient, Webhook } from "@nerve/api-client";
import { backOnline, dialog, draw, host, press, settle, takeDown, type } from "@/lib/fake-dom";
import Page from "@/app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/webhooks/[webhookId]/page";
import { FakeNerve, json, problem } from "@/lib/auth/fake-nerve";
import { until } from "@/lib/auth/fake-time";
import { membershipOf } from "@/store/member/workspace/fake-members";
import { WebhooksStore } from "@/store/workspace/webhooks.store";
import { workspaceOf } from "@/store/workspace/fake-workspaces";
import { sessionIs } from "@/lib/auth/fake-tab";

// A webhook's page (M8 P4 spec 2.5, R10) as its route gives it: its content keyed by the webhook's id; the webhook the
// route's workspace has alone (use-route-webhook.ts), so that one nerve finds not, will not show the caller, or shows
// of another workspace, is the same "not found" with the way back to the list, nothing of it and no action; a wait
// while nerve has not answered, and why it could not with a retry, neither with an action. What it says of the webhook:
// on, or off and why, failing since when, a secret it can no longer use. The real store and SWR, against a fake nerve;
// the router a data router in memory (its deletion's dialog reads the router's state, M8 P5 spec §2.11), disposed of
// after each test.

const held = vi.hoisted(() => ({
  store: undefined as unknown,
  navigate: undefined as unknown,
}));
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

/** The n-th webhook of acme's, as nerve answers it; fields say otherwise. */
function webhookOf(n: number, fields: Partial<Webhook> = {}): Webhook {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    workspace_id: "id-acme",
    url: `http://127.0.0.1:9/hook-${n}`,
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
    ...fields,
  };
}
const W = "workspace_settings.settings.webhooks";
/** Each test signs in anew: SWR's cache is the module's, and a session's key names its login. */
let logins = 0;
let nerve: FakeNerve;
let router: ReturnType<typeof createMemoryRouter> | undefined;
beforeEach(() => {
  vi.stubEnv("TZ", "America/Los_Angeles");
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

/** A route module's component, given its route's params as the router gives them; the test's way to move. */
type RouteProps = { params: Readonly<Record<string, string | undefined>> };
function RouteOf({ Component }: { Component: ComponentType<RouteProps> }) {
  held.navigate = useNavigate();
  return <Component params={useParams()} />;
}
async function render(webhookId: string) {
  const made = createMemoryRouter(
    [
      {
        path: ":workspaceSlug/settings/webhooks/:webhookId",
        element: <RouteOf Component={Page as unknown as ComponentType<RouteProps>} />,
      },
    ],
    { initialEntries: [`/acme/settings/webhooks/${webhookId}`] }
  );
  router = made;
  await draw(<RouterProvider router={made} />);
  await settle();
}
const reads = (webhookId: string) => nerve.calls.filter((call) => call.path === `/api/v0/webhooks/${webhookId}`);
/** nerve answers the k-th read of the webhook with response. */
async function answer(webhookId: string, response: Response, k = 0) {
  await act(async () => until(() => reads(webhookId).length > k, `read ${k}`));
  await act(async () => reads(webhookId)[k]?.answer(response));
  await settle();
}
/** The page shows the webhook webhook, read from nerve. */
async function shown(webhook: Webhook) {
  await render(webhook.id);
  await answer(webhook.id, json(200, webhook));
}
const buttons = () => [...document.querySelectorAll("button")].map((button) => button.textContent);
const actions = () => [buttons(), document.querySelectorAll('[role="switch"], form, [role="dialog"]').length];
const url = () => host.querySelector<HTMLInputElement>("input[inputmode='url']");
/** What the page says of a webhook it cannot show: the same for every reason, which it does not tell. */
const NOT_FOUND = { text: `${W}.detail.not_found${W}.detail.back`, back: "/acme/settings/webhooks" };
const notFound = () => ({ text: host.textContent, back: host.querySelector("a")?.getAttribute("href") });
/** The lines of the page's status section, which its heading names. */
const statusLines = () =>
  [
    ...([...host.querySelectorAll("section")]
      .find((one) => one.querySelector("h4")?.textContent === `${W}.detail.status`)
      ?.querySelectorAll("p") ?? []),
  ].map((line) => line.textContent);

it("keys its content by the webhook's id: A's delete dialog open, the route moves to B; the dialog goes, B's form is B's", async () => {
  const [a, b] = [webhookOf(1), webhookOf(2, { url: "http://127.0.0.1:9/b" })];
  await shown(a);
  await press(`${W}.delete.action`);
  expect(document.getElementById(dialog()!.getAttribute("aria-labelledby")!)?.textContent).toBe(`${W}.delete.title`);
  await act(async () => (held.navigate as NavigateFunction)(`/acme/settings/webhooks/${b.id}`));
  await answer(b.id, json(200, b));
  expect([dialog(), url()?.value]).toEqual([null, b.url]);
});

it("waits for nerve's answer: no 'not found' and no action until then", async () => {
  await render(webhookOf(1).id);
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(host.querySelector('[role="status"]')?.textContent).toBe("loading");
  expect([host.textContent, actions()]).toEqual(["loading", [[], 0]]);
});

it.each([
  ["nerve finds none by its id", problem(404, "webhook.not_found")],
  ["the caller is only a member of its workspace, nerve's 403", problem(403, "forbidden")],
  ["it is of another workspace than the route's", json(200, webhookOf(1, { workspace_id: "id-beta" }))],
])("says it cannot find it, with the way back to the list, nothing of it and no action: %s", async (_, response) => {
  const webhook = webhookOf(1);
  await render(webhook.id);
  await answer(webhook.id, response);
  await act(async () => vi.advanceTimersByTimeAsync(1_000));
  expect(notFound()).toEqual(NOT_FOUND);
  expect([actions(), host.querySelector('[role="alert"]'), nerve.calls.length]).toEqual([[[], 0], null, 1]);
});

it("says why nerve could not read it otherwise, with a retry, and no action until it is read", async () => {
  const webhook = webhookOf(1);
  await render(webhook.id);
  await answer(webhook.id, problem(503, "server_busy"));
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("errors.");
  expect(actions()).toEqual([["common.retry"], 0]);
  await press("common.retry");
  await answer(webhook.id, json(200, webhook), 1);
  expect([host.querySelector('[role="alert"]'), url()?.value]).toEqual([null, webhook.url]);
});

it("keeps the form, and a change begun in it, as nerve does not give the webhook again, and says so over it", async () => {
  const webhook = webhookOf(1);
  await shown(webhook);
  await type(url(), "https://example.com/half-way");
  await backOnline();
  await answer(webhook.id, problem(503, "server_busy"), 1);
  const said = () => host.querySelector('[role="alert"]')?.textContent;
  expect([url()?.value, said()]).toEqual([
    "https://example.com/half-way",
    "common.reread_failederrors.server_busycommon.retry",
  ]);
  await press("common.retry");
  await answer(webhook.id, json(200, webhook), 2);
  expect([url()?.value, said()]).toEqual(["https://example.com/half-way", undefined]);
});

it.each([
  ["deleted meanwhile", problem(404, "webhook.not_found")],
  ["no admin's of his any more", problem(403, "forbidden")],
])("takes the webhook away once nerve says that it is %s, and cannot find it", async (_, response) => {
  await shown(webhookOf(1));
  await backOnline();
  await answer(webhookOf(1).id, response, 1);
  expect([notFound(), actions()]).toEqual([NOT_FOUND, [[], 0]]);
});

// in UTC the 30th already; in the browser's Los Angeles the evening before
const failing = { consecutive_failures: 3, failing_since: "2026-11-30T04:00:00Z" };
const SINCE = "Nov 29, 2026 20:00";
it.each([
  ["on", {}, [`${W}.status.on`]],
  ["on, failing", failing, [`${W}.status.on`, `${W}.detail.failing ${SINCE} 3`]],
  [
    "off: failures",
    { is_active: false, disabled_reason: "failures", ...failing },
    [`${W}.detail.off.failures ${SINCE} 3`, `${W}.detail.off_queued`],
  ],
  [
    "off: owner_not_admin",
    { is_active: false, disabled_reason: "owner_not_admin" },
    [`${W}.detail.off.owner_not_admin`, `${W}.detail.off_queued`],
  ],
  [
    "off: secret_unavailable",
    { is_active: false, disabled_reason: "secret_unavailable" },
    [`${W}.detail.off.secret_unavailable`, `${W}.detail.off_queued`],
  ],
  [
    "off: backlog",
    { is_active: false, disabled_reason: "backlog" },
    [`${W}.detail.off.backlog`, `${W}.detail.off_queued`],
  ],
  ["off: an admin's", { is_active: false }, [`${W}.detail.off.admin`, `${W}.detail.off_queued`]],
] as const)("says whether it is on, and why it is off or failing: %s", async (_, fields, said) => {
  await shown(webhookOf(1, fields));
  expect(statusLines()).toEqual(said);
});

it("says a secret it can no longer use, with the way to give it a new one", async () => {
  await shown(webhookOf(1, { secret_available: false, is_active: false, disabled_reason: "secret_unavailable" }));
  expect(statusLines()).toEqual([
    `${W}.detail.off.secret_unavailable`,
    `${W}.detail.off_queued`,
    `${W}.detail.secret_unavailable`,
  ]);
  await press(`${W}.detail.secret_new`);
  expect(document.getElementById(dialog()!.getAttribute("aria-labelledby")!)?.textContent).toBe(
    `${W}.regenerate.title`
  );
});
